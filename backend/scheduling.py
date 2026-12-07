from datetime import datetime, time, timedelta
from typing import List, Optional, Tuple
from sqlalchemy.orm import Session, joinedload
from models import Job, JobAssignment


def job_window(job: Job) -> Tuple[datetime, datetime]:
    start_dt = datetime.combine(job.scheduled_date, job.start_time)
    end_dt = start_dt + timedelta(minutes=job.estimated_duration_minutes)
    return start_dt, end_dt


def windows_overlap(
    start_a: datetime, end_a: datetime, start_b: datetime, end_b: datetime
) -> bool:
    return start_a < end_b and start_b < end_a


def find_technician_conflict(
    db: Session,
    technician_id: int,
    target_job: Job,
    override_date=None,
    override_start_time: Optional[time] = None,
    override_duration_minutes: Optional[int] = None,
) -> Optional[Job]:
    """
    Returns another non-archived job assigned to `technician_id` whose scheduled
    window overlaps `target_job` (using optional overridden date/start/duration),
    or None if no conflict exists.
    """
    eff_date = override_date if override_date is not None else target_job.scheduled_date
    eff_start_time = override_start_time if override_start_time is not None else target_job.start_time
    eff_duration = (
        override_duration_minutes
        if override_duration_minutes is not None
        else target_job.estimated_duration_minutes
    )

    target_start = datetime.combine(eff_date, eff_start_time)
    target_end = target_start + timedelta(minutes=eff_duration)

    assignments: List[JobAssignment] = (
        db.query(JobAssignment)
        .options(joinedload(JobAssignment.job))
        .filter(
            JobAssignment.technician_id == technician_id,
            JobAssignment.job_id != target_job.id,
        )
        .all()
    )

    for assignment in assignments:
        other_job = assignment.job
        if other_job is None or other_job.is_archived:
            continue
        other_start, other_end = job_window(other_job)
        if windows_overlap(target_start, target_end, other_start, other_end):
            return other_job

    return None