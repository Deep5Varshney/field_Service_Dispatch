from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.orm import Session
from models import AlertDismissal, Job, JobStatus


def compute_scheduled_end(job: Job) -> datetime:
    start_dt = datetime.combine(job.scheduled_date, job.start_time)
    return start_dt + timedelta(minutes=job.estimated_duration_minutes)


def is_job_running_late(job: Job, now: Optional[datetime] = None) -> bool:
    if job.is_archived or job.status == JobStatus.completed:
        return False
    current_time = now if now is not None else datetime.now()
    return current_time > compute_scheduled_end(job)


def get_active_dismissal(db: Session, job: Job) -> Optional[AlertDismissal]:
    sched_end = compute_scheduled_end(job)
    return (
        db.query(AlertDismissal)
        .filter(
            AlertDismissal.job_id == job.id,
            AlertDismissal.scheduled_end_snapshot == sched_end,
        )
        .first()
    )