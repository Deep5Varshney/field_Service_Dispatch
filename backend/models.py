import enum
from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Text, Date, Time, DateTime,
    Boolean, ForeignKey, Enum, UniqueConstraint, CheckConstraint
)
from sqlalchemy.orm import relationship
from database import Base

def utcnow():
    return datetime.now(timezone.utc)

class UserRole(str, enum.Enum):
    dispatcher = "dispatcher"
    technician = "technician"

class JobPriority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    urgent = "urgent"

class JobStatus(str, enum.Enum):
    unassigned = "Unassigned"
    assigned = "Assigned"
    en_route = "En Route"
    on_site = "On Site"
    completed = "Completed"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.technician)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    assigned_jobs = relationship(
        "JobAssignment",
        foreign_keys="[JobAssignment.technician_id]",
        back_populates="technician",
    )

class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    customer_name = Column(String(150), nullable=False, index=True)
    site_address = Column(Text, nullable=False)
    description = Column(Text, nullable=False)
    priority = Column(Enum(JobPriority), nullable=False, default=JobPriority.medium, index=True)
    scheduled_date = Column(Date, nullable=False, index=True)
    start_time = Column(Time, nullable=False)
    estimated_duration_minutes = Column(Integer, nullable=False)
    status = Column(Enum(JobStatus), nullable=False, default=JobStatus.unassigned, index=True)
    is_archived = Column(Boolean, nullable=False, default=False, index=True)
    completion_note = Column(Text, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("estimated_duration_minutes > 0", name="ck_job_duration_positive"),
    )

    assignments = relationship("JobAssignment", back_populates="job", cascade="all, delete-orphan")
    parts_used = relationship("PartUsed", back_populates="job", cascade="all, delete-orphan")
    events = relationship("JobEvent", back_populates="job", order_by="JobEvent.created_at.asc()")
    alert_dismissals = relationship("AlertDismissal", back_populates="job", cascade="all, delete-orphan")

class JobAssignment(Base):
    __tablename__ = "job_assignments"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    technician_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    assigned_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    assigned_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("job_id", "technician_id", name="uq_job_technician"),
    )

    job = relationship("Job", back_populates="assignments")
    technician = relationship("User", foreign_keys=[technician_id], back_populates="assigned_jobs")
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])

class PartUsed(Base):
    __tablename__ = "parts_used"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    part_name = Column(String(150), nullable=False)
    quantity = Column(Integer, nullable=False)
    recorded_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    recorded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_part_quantity_positive"),
    )

    job = relationship("Job", back_populates="parts_used")
    recorded_by = relationship("User")

class JobEvent(Base):
    """Append-only immutable audit log. Never expose UPDATE or DELETE on this table."""
    __tablename__ = "job_events"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    event_type = Column(String(50), nullable=False)  # created, status_changed, assigned, unassigned, part_added, note_added, completed, archived, restored, rescheduled
    old_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    job = relationship("Job", back_populates="events")
    actor = relationship("User")

class AlertDismissal(Base):
    """
    Stores the exact scheduled_end timestamp for which a late alert was dismissed.
    If the job's scheduled window later changes (new scheduled_end != dismissed_for_scheduled_end)
    and passes again, the alert automatically reappears.
    """
    __tablename__ = "alert_dismissals"
    __table_args__ = (
        UniqueConstraint("job_id", "scheduled_end_snapshot", name="uq_job_alert_window"),
    )

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False, index=True)
    scheduled_end_snapshot = Column(DateTime, nullable=False)
    dismissed_by_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    dismissed_for_scheduled_end = Column(DateTime(timezone=True), nullable=False)
    dismissed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    job = relationship("Job", back_populates="alert_dismissals")
    dismissed_by = relationship("User")