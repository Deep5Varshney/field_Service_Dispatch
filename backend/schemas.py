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
    status: JobStatus
    is_archived: bool
    completion_note: Optional[str] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    assigned_technicians: List[AssignedTechOut] = []