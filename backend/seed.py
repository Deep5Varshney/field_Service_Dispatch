from datetime import date, time, timedelta, datetime, timezone
from sqlalchemy.orm import Session
from database import Base, SessionLocal, engine
from auth import hash_password
from models import (
    User, UserRole, Job, JobAssignment, JobPriority, JobStatus, JobEvent
)


def seed_data(db: Session):
    Base.metadata.create_all(bind=engine)

    dispatcher = db.query(User).filter(User.email == "dispatcher@busy.local").first()
    if not dispatcher:
        dispatcher = User(
            name="Maya Patel (Dispatcher)",
            email="dispatcher@busy.local",
            password_hash=hash_password("Dispatch123!"),
            role=UserRole.dispatcher,
        )
        db.add(dispatcher)

    tech1 = db.query(User).filter(User.email == "tech1@busy.local").first()
    if not tech1:
        tech1 = User(
            name="Liam Carter (HVAC Tech)",
            email="tech1@busy.local",
            password_hash=hash_password("Tech123!"),
            role=UserRole.technician,
        )
        db.add(tech1)

    tech2 = db.query(User).filter(User.email == "tech2@busy.local").first()
    if not tech2:
        tech2 = User(
            name="Sofia Alvarez (Plumber)",
            email="tech2@busy.local",
            password_hash=hash_password("Tech123!"),
            role=UserRole.technician,
        )
        db.add(tech2)

    db.flush()

    if db.query(Job).count() > 0:
        db.commit()
        return

    today = date.today()
    yesterday = today - timedelta(days=1)
    two_days_ago = today - timedelta(days=2)

    sample_jobs = [
        {
            "customer_name": "Oakridge Bakery",
            "site_address": "142 Maple Ave, Suite B",
            "description": "Commercial oven igniter inspection and gas valve check",
            "priority": JobPriority.high,
            "scheduled_date": today,
            "start_time": time(8, 0),
            "estimated_duration_minutes": 90,
            "status": JobStatus.en_route,
            "is_archived": False,
            "assignee": tech1,
        },
        {
            "customer_name": "Harbor Dental Clinic",
            "site_address": "88 Waterfront Blvd",
            "description": "Rooftop AC unit refrigerant leak check and filter swap",
            "priority": JobPriority.urgent,
            "scheduled_date": today,
            "start_time": time(10, 30),
            "estimated_duration_minutes": 120,
            "status": JobStatus.on_site,
            "is_archived": False,
            "assignee": tech1,
        },
        {
            "customer_name": "Greenwood Apartments",
            "site_address": "509 Cedar St, Bldg 4",
            "description": "Burst supply pipe repair in utility closet",
            "priority": JobPriority.urgent,
            "scheduled_date": today,
            "start_time": time(9, 0),
            "estimated_duration_minutes": 120,
            "status": JobStatus.assigned,
            "is_archived": False,
            "assignee": tech2,
        },
        {
            "customer_name": "Sunset Laundromat",
            "site_address": "310 Pine Rd",
            "description": "Drain line snaking and water heater thermostat test",
            "priority": JobPriority.medium,
            "scheduled_date": today,
            "start_time": time(14, 0),
            "estimated_duration_minutes": 90,
            "status": JobStatus.unassigned,
            "is_archived": False,
            "assignee": None,
        },
        {
            "customer_name": "Metro Gym & Spa",
            "site_address": "770 Grand Concourse",
            "description": "Boiler pressure relief valve replacement",
            "priority": JobPriority.high,
            "scheduled_date": yesterday,
            "start_time": time(11, 0),
            "estimated_duration_minutes": 90,
            "status": JobStatus.completed,
            "is_archived": False,
            "completion_note": "Replaced pressure relief valve and verified steady 18 PSI.",
            "completed_at": datetime.now(timezone.utc) - timedelta(days=1),
            "assignee": tech2,
        },
        {
            "customer_name": "Riverbend Cafe",
            "site_address": "24 River Rd",
            "description": "Walk-in cooler condenser fan motor swap",
            "priority": JobPriority.medium,
            "scheduled_date": two_days_ago,
            "start_time": time(13, 0),
            "estimated_duration_minutes": 120,
            "status": JobStatus.completed,
            "is_archived": True,
            "completion_note": "Installed new fan motor; cooler holding 36F.",
            "completed_at": datetime.now(timezone.utc) - timedelta(days=2),
            "assignee": tech1,
        },
    ]

    for item in sample_jobs:
        assignee = item.pop("assignee")
        job = Job(**item)
        db.add(job)
        db.flush()

        db.add(
            JobEvent(
                job_id=job.id,
                actor_id=dispatcher.id,
                event_type="created",
                new_value=job.status.value,
                note=f"Seeded job for {job.customer_name}",
            )
        )

        if assignee:
            db.add(
                JobAssignment(
                    job_id=job.id,
                    technician_id=assignee.id,
                    assigned_by_id=dispatcher.id,
                )
            )
            db.add(
                JobEvent(
                    job_id=job.id,
                    actor_id=dispatcher.id,
                    event_type="assigned",
                    new_value=assignee.name,
                )
            )

    db.commit()


if __name__ == "__main__":
    session = SessionLocal()
    try:
        seed_data(session)
        print("Database seeded successfully.")
    finally:
        session.close()