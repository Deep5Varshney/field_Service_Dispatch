import os
from typing import List, Optional
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload

from auth import create_access_token, get_current_user, require_role, verify_password
from database import Base, SessionLocal, engine, get_db
from models import Job, JobAssignment, JobEvent, JobStatus, User, UserRole
from schemas import AssignedTechOut, JobCreate, JobOut, JobUpdate, LoginRequest, LoginResponse, UserOut
from seed import seed_data

app = FastAPI(title="Field Service Dispatch API")

raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:3000")
origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_data(db)
    finally:
        db.close()


def serialize_job(job: Job) -> JobOut:
    techs = [
        AssignedTechOut(
            id=a.technician.id,
            name=a.technician.name,
            email=a.technician.email,
        )
        for a in job.assignments
        if a.technician is not None
    ]
    return JobOut(
        id=job.id,
        customer_name=job.customer_name,
        site_address=job.site_address,
        description=job.description,
        priority=job.priority,
        scheduled_date=job.scheduled_date,
        start_time=job.start_time,
        estimated_duration_minutes=job.estimated_duration_minutes,
        status=job.status,
        is_archived=job.is_archived,
        completion_note=job.completion_note,
        completed_at=job.completed_at,
        created_at=job.created_at,
        updated_at=job.updated_at,
        assigned_technicians=techs,
    )


@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


@app.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(user)
    return LoginResponse(
        access_token=token,
        user=UserOut.model_validate(user),
    )


@app.get("/auth/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@app.get("/jobs", response_model=List[JobOut])
def list_jobs(
    include_archived: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Job).options(
        joinedload(Job.assignments).joinedload(JobAssignment.technician)
    )

    if current_user.role == UserRole.dispatcher:
        if not include_archived:
            query = query.filter(Job.is_archived.is_(False))
    else:
        # Technicians only see jobs assigned to them
        query = query.join(JobAssignment, JobAssignment.job_id == Job.id).filter(
            JobAssignment.technician_id == current_user.id,
            Job.is_archived.is_(False),
        )

    jobs = query.order_by(Job.scheduled_date.asc(), Job.start_time.asc(), Job.id.asc()).all()
    return [serialize_job(j) for j in jobs]


@app.post("/jobs", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = Job(
        customer_name=payload.customer_name.strip(),
        site_address=payload.site_address.strip(),
        description=payload.description.strip(),
        priority=payload.priority,
        scheduled_date=payload.scheduled_date,
        start_time=payload.start_time,
        estimated_duration_minutes=payload.estimated_duration_minutes,
        status=JobStatus.unassigned,
        is_archived=False,
    )
    db.add(job)
    db.flush()

    db.add(
        JobEvent(
            job_id=job.id,
            actor_id=current_user.id,
            event_type="created",
            new_value=JobStatus.unassigned.value,
            note=f"Created job for {job.customer_name}",
        )
    )
    db.commit()
    db.refresh(job)
    return serialize_job(job)


@app.patch("/jobs/{job_id}", response_model=JobOut)
def update_job(
    job_id: int,
    payload: JobUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    updates = payload.model_dump(exclude_unset=True)
    changes = []

    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip()
        old_val = getattr(job, field)
        if old_val != value:
            setattr(job, field, value)
            changes.append(f"{field}: {old_val} -> {value}")

    if changes:
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="updated",
                old_value=None,
                new_value="; ".join(changes),
            )
        )

    db.commit()
    db.refresh(job)
    return serialize_job(job)


@app.post("/jobs/{job_id}/archive", response_model=JobOut)
def archive_job(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if not job.is_archived:
        job.is_archived = True
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="archived",
                old_value="active",
                new_value="archived",
            )
        )
        db.commit()
        db.refresh(job)

    return serialize_job(job)


@app.post("/jobs/{job_id}/restore", response_model=JobOut)
def restore_job(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if job.is_archived:
        job.is_archived = False
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="restored",
                old_value="archived",
                new_value="active",
            )
        )
        db.commit()
        db.refresh(job)

    return serialize_job(job)