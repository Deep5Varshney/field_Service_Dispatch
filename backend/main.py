import os
import io
import csv
import math
from typing import List, Optional
from fastapi import Depends, FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import text, case, func, or_
from sqlalchemy.orm import Session, joinedload

from auth import create_access_token, get_current_user, require_role, verify_password
from database import Base, SessionLocal, engine, get_db
from models import Job, JobAssignment, JobEvent, JobStatus, User, UserRole, PartUsed, AlertDismissal, JobPriority
from schemas import AssignedTechOut, JobCreate, JobOut, JobUpdate, LoginRequest, LoginResponse, UserOut
from seed import seed_data
from alerts import compute_scheduled_end, get_active_dismissal, is_job_running_late

from datetime import datetime, timezone, date, timedelta
from scheduling import find_technician_conflict, job_window
from schemas import (
    AssignedTechOut,
    AssignTechnicianRequest,
    BulkAssignItemResult,
    BulkAssignRequest,
    BulkAssignResponse,
    DailyCompletionPoint,
    DashboardOut,
    JobCreate,
    JobEventOut,
    JobOut,
    JobUpdate,
    LoginRequest,
    LoginResponse,
    PaginatedJobsOut,
    PartUsedCreate,
    PartUsedOut,
    RunningLateAlertOut,
    StatusTransitionRequest,
    TechWorkloadOut,
    UserOut,
)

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

def is_technician_assigned(db: Session, job_id: int, user_id: int) -> bool:
    return (
        db.query(JobAssignment)
        .filter(JobAssignment.job_id == job_id, JobAssignment.technician_id == user_id)
        .first()
        is not None
    )
def serialize_job(job: Job) -> JobOut:
    sched_end = compute_scheduled_end(job)
    techs = [
        AssignedTechOut(
            id=a.technician.id,
            name=a.technician.name,
            email=a.technician.email,
        )
        for a in job.assignments
        if a.technician is not None
    ]
    parts = [
        PartUsedOut(
            id=p.id,
            job_id=p.job_id,
            part_name=p.part_name,
            quantity=p.quantity,
            recorded_by_id=p.recorded_by_id,
            recorded_by_name=p.recorded_by.name if p.recorded_by else f"User #{p.recorded_by_id}",
            recorded_at=p.recorded_at,
        )
        for p in job.parts_used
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
        scheduled_end=sched_end,
        is_running_late=is_job_running_late(job),
        status=job.status,
        is_archived=job.is_archived,
        completion_note=job.completion_note,
        completed_at=job.completed_at,
        created_at=job.created_at,
        updated_at=job.updated_at,
        assigned_technicians=techs,
        parts_used=parts,
    )

@app.get("/technicians", response_model=List[UserOut])
def list_technicians(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    techs = db.query(User).filter(User.role == UserRole.technician).order_by(User.name.asc()).all()
    return [UserOut.model_validate(t) for t in techs]

@app.post("/jobs/{job_id}/assignments", response_model=JobOut)
def assign_technician(
    job_id: int,
    payload: AssignTechnicianRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = (
        db.query(Job)
        .options(
            joinedload(Job.assignments).joinedload(JobAssignment.technician),
            joinedload(Job.parts_used).joinedload(PartUsed.recorded_by),
        )
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")
    if job.status == JobStatus.completed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot modify technician assignments on a completed job",
        )

    tech = db.query(User).filter(User.id == payload.technician_id, User.role == UserRole.technician).first()
    if not tech:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Technician not found")

    existing = (
        db.query(JobAssignment)
        .filter(JobAssignment.job_id == job.id, JobAssignment.technician_id == tech.id)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{tech.name} is already assigned to this job",
        )

    conflict = find_technician_conflict(db, tech.id, job)
    if conflict:
        c_start, c_end = job_window(conflict)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Schedule conflict for {tech.name}: overlaps with Job #{conflict.id} "
                f"({conflict.customer_name}) from {c_start.strftime('%H:%M')} to {c_end.strftime('%H:%M')} "
                f"on {conflict.scheduled_date}"
            ),
        )

    db.add(
        JobAssignment(
            job_id=job.id,
            technician_id=tech.id,
            assigned_by_id=current_user.id,
        )
    )

    old_status = job.status
    if job.status == JobStatus.unassigned:
        job.status = JobStatus.assigned
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="status_changed",
                old_value=old_status.value,
                new_value=JobStatus.assigned.value,
                note="Moved to Assigned upon technician assignment",
            )
        )

    db.add(
        JobEvent(
            job_id=job.id,
            actor_id=current_user.id,
            event_type="assigned",
            new_value=tech.name,
        )
    )

    db.commit()
    db.refresh(job)
    return serialize_job(job)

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

@app.get("/jobs", response_model=PaginatedJobsOut)
def list_jobs(
    q: Optional[str] = Query(None),
    status_filter: Optional[JobStatus] = Query(None, alias="status"),
    priority: Optional[JobPriority] = Query(None),
    technician_id: Optional[int] = Query(None),
    scheduled_date: Optional[date] = Query(None),
    late_only: bool = Query(False),
    include_archived: bool = Query(False),
    sort_by: str = Query("scheduled_time"),  # scheduled_time | priority | status | created_at
    sort_dir: str = Query("asc"),            # asc | desc
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Job).options(
        joinedload(Job.assignments).joinedload(JobAssignment.technician),
        joinedload(Job.parts_used).joinedload(PartUsed.recorded_by),
    )

    if current_user.role == UserRole.dispatcher:
        if not include_archived:
            query = query.filter(Job.is_archived.is_(False))
        if technician_id is not None:
            query = query.filter(
                Job.assignments.any(JobAssignment.technician_id == technician_id)
            )
    else:
        query = query.filter(
            Job.is_archived.is_(False),
            Job.assignments.any(JobAssignment.technician_id == current_user.id),
        )

    if status_filter is not None:
        query = query.filter(Job.status == status_filter)

    if priority is not None:
        query = query.filter(Job.priority == priority)

    if scheduled_date is not None:
        query = query.filter(Job.scheduled_date == scheduled_date)

    if q and q.strip():
        term = q.strip()
        like_pattern = f"%{term}%"
        filters = [
            Job.customer_name.ilike(like_pattern),
            Job.site_address.ilike(like_pattern),
            Job.description.ilike(like_pattern),
        ]
        if term.isdigit():
            filters.append(Job.id == int(term))
        query = query.filter(or_(*filters))

    priority_rank = case(
        (Job.priority == JobPriority.urgent, 4),
        (Job.priority == JobPriority.high, 3),
        (Job.priority == JobPriority.medium, 2),
        else_=1,
    )
    status_rank = case(
        (Job.status == JobStatus.unassigned, 1),
        (Job.status == JobStatus.assigned, 2),
        (Job.status == JobStatus.en_route, 3),
        (Job.status == JobStatus.on_site, 4),
        else_=5,
    )

    is_desc = sort_dir.lower() == "desc"
    if sort_by == "priority":
        order_cols = [priority_rank.desc() if is_desc else priority_rank.asc(), Job.scheduled_date.asc(), Job.start_time.asc()]
    elif sort_by == "status":
        order_cols = [status_rank.desc() if is_desc else status_rank.asc(), Job.scheduled_date.asc(), Job.start_time.asc()]
    elif sort_by == "created_at":
        order_cols = [Job.created_at.desc() if is_desc else Job.created_at.asc()]
    else:
        order_cols = (
            [Job.scheduled_date.desc(), Job.start_time.desc(), Job.id.desc()]
            if is_desc
            else [Job.scheduled_date.asc(), Job.start_time.asc(), Job.id.asc()]
        )

    all_matching = query.order_by(*order_cols).all()

    if late_only:
        now = datetime.now()
        all_matching = [j for j in all_matching if is_job_running_late(j, now=now)]

    total = len(all_matching)
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(page, total_pages)
    start_idx = (safe_page - 1) * page_size
    page_items = all_matching[start_idx : start_idx + page_size]

    return PaginatedJobsOut(
        items=[serialize_job(j) for j in page_items],
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
    )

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

@app.post("/jobs/bulk-assign", response_model=BulkAssignResponse)
def bulk_assign_jobs(
    payload: BulkAssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    tech = (
        db.query(User)
        .filter(User.id == payload.technician_id, User.role == UserRole.technician)
        .first()
    )
    if not tech:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Technician not found")

    unique_ids = list(dict.fromkeys(payload.job_ids))
    results: List[BulkAssignItemResult] = []
    assigned_count = 0
    failed_count = 0

    for jid in unique_ids:
        job = db.query(Job).filter(Job.id == jid).first()
        if not job:
            failed_count += 1
            results.append(BulkAssignItemResult(job_id=jid, status="not_found", detail="Job not found"))
            continue

        if job.is_archived or job.status == JobStatus.completed:
            failed_count += 1
            results.append(
                BulkAssignItemResult(
                    job_id=jid,
                    status="skipped",
                    detail="Cannot assign archived or completed job",
                )
            )
            continue

        already = (
            db.query(JobAssignment)
            .filter(JobAssignment.job_id == job.id, JobAssignment.technician_id == tech.id)
            .first()
        )
        if already:
            failed_count += 1
            results.append(
                BulkAssignItemResult(
                    job_id=jid,
                    status="skipped",
                    detail=f"{tech.name} is already assigned",
                )
            )
            continue

        conflict = find_technician_conflict(db, tech.id, job)
        if conflict:
            c_start, c_end = job_window(conflict)
            failed_count += 1
            results.append(
                BulkAssignItemResult(
                    job_id=jid,
                    status="conflict",
                    detail=(
                        f"Overlaps Job #{conflict.id} ({conflict.customer_name}) "
                        f"{c_start.strftime('%H:%M')}-{c_end.strftime('%H:%M')} on {conflict.scheduled_date}"
                    ),
                )
            )
            continue

        db.add(
            JobAssignment(
                job_id=job.id,
                technician_id=tech.id,
                assigned_by_id=current_user.id,
            )
        )
        if job.status == JobStatus.unassigned:
            job.status = JobStatus.assigned
            db.add(
                JobEvent(
                    job_id=job.id,
                    actor_id=current_user.id,
                    event_type="status_changed",
                    old_value=JobStatus.unassigned.value,
                    new_value=JobStatus.assigned.value,
                    note="Bulk assigned technician",
                )
            )
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="assigned",
                new_value=tech.name,
                note="Bulk assignment",
            )
        )
        db.flush()
        assigned_count += 1
        results.append(
            BulkAssignItemResult(
                job_id=jid,
                status="assigned",
                detail=f"Assigned to {tech.name}",
            )
        )

    db.commit()
    return BulkAssignResponse(
        technician_id=tech.id,
        technician_name=tech.name,
        assigned_count=assigned_count,
        failed_count=failed_count,
        results=results,
    )


@app.get("/jobs/export.csv")
def export_daily_schedule_csv(
    scheduled_date: date = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    jobs = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.scheduled_date == scheduled_date, Job.is_archived.is_(False))
        .order_by(Job.start_time.asc(), Job.id.asc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Job ID",
            "Scheduled Date",
            "Start Time",
            "End Time",
            "Duration (mins)",
            "Status",
            "Priority",
            "Customer Name",
            "Site Address",
            "Assigned Technicians",
            "Running Late",
            "Description",
        ]
    )

    now = datetime.now()
    for job in jobs:
        sched_end = compute_scheduled_end(job)
        tech_names = "; ".join(
            a.technician.name for a in job.assignments if a.technician is not None
        ) or "Unassigned"
        writer.writerow(
            [
                job.id,
                job.scheduled_date.isoformat(),
                job.start_time.strftime("%H:%M"),
                sched_end.strftime("%H:%M"),
                job.estimated_duration_minutes,
                job.status.value,
                job.priority.value,
                job.customer_name,
                job.site_address,
                tech_names,
                "Yes" if is_job_running_late(job, now=now) else "No",
                job.description,
            ]
        )

    csv_bytes = io.BytesIO(output.getvalue().encode("utf-8"))
    headers = {
        "Content-Disposition": f'attachment; filename="schedule-{scheduled_date.isoformat()}.csv"'
    }
    return StreamingResponse(csv_bytes, media_type="text/csv", headers=headers)


@app.get("/dashboard", response_model=DashboardOut)
def get_dashboard(
    target_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    day = target_date or date.today()
    active_jobs = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.is_archived.is_(False))
        .all()
    )

    status_counts = {s.value: 0 for s in JobStatus}
    running_late_count = 0
    now = datetime.now()

    for j in active_jobs:
        status_counts[j.status.value] = status_counts.get(j.status.value, 0) + 1
        if is_job_running_late(j, now=now):
            running_late_count += 1

    techs = db.query(User).filter(User.role == UserRole.technician).order_by(User.name.asc()).all()
    workload_map = {
        t.id: {"technician_id": t.id, "technician_name": t.name, "job_count": 0, "total_minutes": 0}
        for t in techs
    }
    for j in active_jobs:
        if j.scheduled_date != day:
            continue
        for a in j.assignments:
            if a.technician_id in workload_map:
                workload_map[a.technician_id]["job_count"] += 1
                workload_map[a.technician_id]["total_minutes"] += j.estimated_duration_minutes

    # 14-day completion trend (inclusive of `day` going back 13 days)
    start_day = day - timedelta(days=13)
    counts_by_day = {(start_day + timedelta(days=i)).isoformat(): 0 for i in range(14)}

    completed_jobs = (
        db.query(Job)
        .filter(Job.status == JobStatus.completed, Job.completed_at.isnot(None))
        .all()
    )
    for cj in completed_jobs:
        comp_date = cj.completed_at.date().isoformat()
        if comp_date in counts_by_day:
            counts_by_day[comp_date] += 1

    completions_14 = [
        DailyCompletionPoint(date=d_str, completed_count=cnt)
        for d_str, cnt in counts_by_day.items()
    ]

    return DashboardOut(
        target_date=day,
        status_counts=status_counts,
        running_late_count=running_late_count,
        technician_workload=[TechWorkloadOut(**v) for v in workload_map.values()],
        completions_last_14_days=completions_14,
    )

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

    # 1. Validate schedule changes against existing technician assignments first
    new_date = updates.get("scheduled_date", job.scheduled_date)
    new_start = updates.get("start_time", job.start_time)
    new_duration = updates.get("estimated_duration_minutes", job.estimated_duration_minutes)

    if (
        new_date != job.scheduled_date
        or new_start != job.start_time
        or new_duration != job.estimated_duration_minutes
    ):
        for assignment in job.assignments:
            conflict = find_technician_conflict(
                db,
                assignment.technician_id,
                job,
                override_date=new_date,
                override_start_time=new_start,
                override_duration_minutes=new_duration,
            )
            if conflict:
                tech_name = (
                    assignment.technician.name
                    if assignment.technician
                    else f"Technician #{assignment.technician_id}"
                )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Cannot reschedule: {tech_name} would overlap with Job #{conflict.id} "
                        f"({conflict.customer_name}) on {conflict.scheduled_date}"
                    ),
                )

    # 2. Apply updates and log timeline event only after validation succeeds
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

@app.delete("/jobs/{job_id}/assignments/{technician_id}", response_model=JobOut)
def unassign_technician(
    job_id: int,
    technician_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = (
        db.query(Job)
        .options(
            joinedload(Job.assignments).joinedload(JobAssignment.technician),
            joinedload(Job.parts_used).joinedload(PartUsed.recorded_by),
        )
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    assignment = (
        db.query(JobAssignment)
        .options(joinedload(JobAssignment.technician))
        .filter(JobAssignment.job_id == job.id, JobAssignment.technician_id == technician_id)
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found")

    tech_name = assignment.technician.name if assignment.technician else f"Technician #{technician_id}"
    db.delete(assignment)
    db.flush()

    remaining_count = db.query(JobAssignment).filter(JobAssignment.job_id == job.id).count()
    if remaining_count == 0 and job.status == JobStatus.assigned:
        job.status = JobStatus.unassigned
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="status_changed",
                old_value=JobStatus.assigned.value,
                new_value=JobStatus.unassigned.value,
                note="Reverted to Unassigned because no technicians remain assigned",
            )
        )

    db.add(
        JobEvent(
            job_id=job.id,
            actor_id=current_user.id,
            event_type="unassigned",
            old_value=tech_name,
        )
    )

    db.commit()
    db.refresh(job)
    return serialize_job(job)

@app.post("/jobs/{job_id}/parts", response_model=JobOut, status_code=status.HTTP_201_CREATED)
def add_part_used(
    job_id: int,
    payload: PartUsedCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = (
        db.query(Job)
        .options(
            joinedload(Job.assignments).joinedload(JobAssignment.technician),
            joinedload(Job.parts_used).joinedload(PartUsed.recorded_by),
        )
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if current_user.role == UserRole.technician and not is_technician_assigned(db, job.id, current_user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this job")

    if job.status == JobStatus.completed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Parts cannot be added after a job is Completed",
        )

    part = PartUsed(
        job_id=job.id,
        part_name=payload.part_name.strip(),
        quantity=payload.quantity,
        recorded_by_id=current_user.id,
    )
    db.add(part)
    db.add(
        JobEvent(
            job_id=job.id,
            actor_id=current_user.id,
            event_type="part_added",
            new_value=f"{part.quantity}x {part.part_name}",
            note=f"Recorded by {current_user.name}",
        )
    )

    db.commit()
    db.refresh(job)
    return serialize_job(job)


ALLOWED_TECH_TRANSITIONS = {
    JobStatus.assigned: JobStatus.en_route,
    JobStatus.en_route: JobStatus.on_site,
    JobStatus.on_site: JobStatus.completed,
}

@app.post("/jobs/{job_id}/status", response_model=JobOut)
def transition_job_status(
    job_id: int,
    payload: StatusTransitionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = (
        db.query(Job)
        .options(
            joinedload(Job.assignments).joinedload(JobAssignment.technician),
            joinedload(Job.parts_used).joinedload(PartUsed.recorded_by),
        )
        .filter(Job.id == job_id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if current_user.role == UserRole.technician:
        if not is_technician_assigned(db, job.id, current_user.id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this job")
        expected_next = ALLOWED_TECH_TRANSITIONS.get(job.status)
        if expected_next != payload.status:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Invalid transition from '{job.status.value}' to '{payload.status.value}'. "
                    f"Expected next status: '{expected_next.value if expected_next else 'none'}'."
                ),
            )
    else:
        # Dispatcher cannot bypass Unassigned -> Assigned without assigning a technician
        if job.status == JobStatus.unassigned and payload.status == JobStatus.assigned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assign at least one technician to move a job from Unassigned to Assigned",
            )
        expected_next = ALLOWED_TECH_TRANSITIONS.get(job.status)
        if expected_next != payload.status:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Invalid transition from '{job.status.value}' to '{payload.status.value}'."
                ),
            )

    if payload.status == JobStatus.completed:
        note_text = (payload.completion_note or "").strip()
        if not note_text:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="A completion note is required to mark a job as Completed",
            )
        if len(job.parts_used) < 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one part used must be recorded before completing a job",
            )
        job.completion_note = note_text
        job.completed_at = datetime.now(timezone.utc)

    old_status = job.status
    job.status = payload.status

    db.add(
        JobEvent(
            job_id=job.id,
            actor_id=current_user.id,
            event_type="status_changed",
            old_value=old_status.value,
            new_value=payload.status.value,
            note=job.completion_note if payload.status == JobStatus.completed else None,
        )
    )

    db.commit()
    db.refresh(job)
    return serialize_job(job)

@app.get("/jobs/{job_id}/events", response_model=List[JobEventOut])
def get_job_events(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if current_user.role == UserRole.technician and not is_technician_assigned(
        db, job.id, current_user.id
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not assigned to this job")

    events = (
        db.query(JobEvent)
        .options(joinedload(JobEvent.actor))
        .filter(JobEvent.job_id == job.id)
        .order_by(JobEvent.created_at.asc(), JobEvent.id.asc())
        .all()
    )

    return [
        JobEventOut(
            id=ev.id,
            job_id=ev.job_id,
            actor_id=ev.actor_id,
            actor_name=ev.actor.name if ev.actor else "System",
            event_type=ev.event_type,
            old_value=ev.old_value,
            new_value=ev.new_value,
            note=ev.note,
            created_at=ev.created_at,
        )
        for ev in events
    ]

@app.get("/alerts/late", response_model=List[RunningLateAlertOut])
def list_running_late_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        db.query(Job)
        .options(joinedload(Job.assignments).joinedload(JobAssignment.technician))
        .filter(Job.is_archived.is_(False), Job.status != JobStatus.completed)
    )

    if current_user.role == UserRole.technician:
        query = query.join(JobAssignment, JobAssignment.job_id == Job.id).filter(
            JobAssignment.technician_id == current_user.id
        )

    now = datetime.now()
    alerts: List[RunningLateAlertOut] = []

    for job in query.all():
        if not is_job_running_late(job, now=now):
            continue
        if get_active_dismissal(db, job) is not None:
            continue

        sched_end = compute_scheduled_end(job)
        minutes_overdue = max(1, int((now - sched_end).total_seconds() // 60))
        techs = [
            AssignedTechOut(
                id=a.technician.id,
                name=a.technician.name,
                email=a.technician.email,
            )
            for a in job.assignments
            if a.technician is not None
        ]
        alerts.append(
            RunningLateAlertOut(
                job_id=job.id,
                customer_name=job.customer_name,
                site_address=job.site_address,
                status=job.status,
                priority=job.priority,
                scheduled_end=sched_end,
                minutes_overdue=minutes_overdue,
                assigned_technicians=techs,
            )
        )

    alerts.sort(key=lambda a: a.minutes_overdue, reverse=True)
    return alerts


@app.post("/alerts/late/{job_id}/dismiss", status_code=status.HTTP_200_OK)
def dismiss_running_late_alert(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(UserRole.dispatcher)),
):
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found")

    if not is_job_running_late(job):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Job is not currently running late",
        )

    sched_end = compute_scheduled_end(job)
    existing = get_active_dismissal(db, job)
    if not existing:
        db.add(
            AlertDismissal(
                job_id=job.id,
                scheduled_end_snapshot=sched_end,
                dismissed_by_id=current_user.id,
            )
        )
        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=current_user.id,
                event_type="alert_dismissed",
                new_value=sched_end.strftime("%Y-%m-%d %H:%M"),
                note=f"Dismissed running-late alert for deadline {sched_end.strftime('%Y-%m-%d %H:%M')}",
            )
        )
        db.commit()

    return {"status": "dismissed", "job_id": job.id, "scheduled_end": sched_end.isoformat()}