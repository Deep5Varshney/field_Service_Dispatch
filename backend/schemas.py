from datetime import date, datetime, time
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field
from models import JobPriority, JobStatus, UserRole


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    role: UserRole


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class JobCreate(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=150)
    site_address: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    priority: JobPriority = JobPriority.medium
    scheduled_date: date
    start_time: time
    estimated_duration_minutes: int = Field(..., gt=0)


class JobUpdate(BaseModel):
    customer_name: Optional[str] = Field(None, min_length=1, max_length=150)
    site_address: Optional[str] = Field(None, min_length=1)
    description: Optional[str] = Field(None, min_length=1)
    priority: Optional[JobPriority] = None
    scheduled_date: Optional[date] = None
    start_time: Optional[time] = None
    estimated_duration_minutes: Optional[int] = Field(None, gt=0)


class AssignedTechOut(BaseModel):
    id: int
    name: str
    email: str


class PartUsedOut(BaseModel):
    id: int
    job_id: int
    part_name: str
    quantity: int
    recorded_by_id: int
    recorded_by_name: str
    recorded_at: datetime


class PartUsedCreate(BaseModel):
    part_name: str = Field(..., min_length=1, max_length=150)
    quantity: int = Field(..., gt=0)


class AssignTechnicianRequest(BaseModel):
    technician_id: int


class StatusTransitionRequest(BaseModel):
    status: JobStatus
    completion_note: Optional[str] = None

class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_name: str
    site_address: str
    description: str
    priority: JobPriority
    scheduled_date: date
    start_time: time
    estimated_duration_minutes: int
    scheduled_end: datetime
    is_running_late: bool
    status: JobStatus
    is_archived: bool
    completion_note: Optional[str] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    assigned_technicians: List[AssignedTechOut] = []
    parts_used: List[PartUsedOut] = []

class JobEventOut(BaseModel):
    id: int
    job_id: int
    actor_id: Optional[int] = None
    actor_name: str
    event_type: str
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime

class RunningLateAlertOut(BaseModel):
    job_id: int
    customer_name: str
    site_address: str
    status: JobStatus
    priority: JobPriority
    scheduled_end: datetime
    minutes_overdue: int
    assigned_technicians: List[AssignedTechOut] = []

class PaginatedJobsOut(BaseModel):
    items: List[JobOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class BulkAssignRequest(BaseModel):
    job_ids: List[int] = Field(..., min_length=1)
    technician_id: int


class BulkAssignItemResult(BaseModel):
    job_id: int
    status: str  # "assigned" | "conflict" | "skipped" | "not_found"
    detail: str


class BulkAssignResponse(BaseModel):
    technician_id: int
    technician_name: str
    assigned_count: int
    failed_count: int
    results: List[BulkAssignItemResult]


class TechWorkloadOut(BaseModel):
    technician_id: int
    technician_name: str
    job_count: int
    total_minutes: int


class DailyCompletionPoint(BaseModel):
    date: str
    completed_count: int


class DashboardOut(BaseModel):
    target_date: date
    status_counts: dict[str, int]
    running_late_count: int
    technician_workload: List[TechWorkloadOut]
    completions_last_14_days: List[DailyCompletionPoint]