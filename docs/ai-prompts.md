# AI Prompts Log

## Auth, Roles, Seed Data & Core Job CRUD (Hour 2–4)

### Prompt
Generated `backend/auth.py`, `backend/schemas.py`, `backend/seed.py`, and updated `backend/main.py` for JWT email/password login, role middleware (`dispatcher` vs. `technician`), job CRUD/archive/restore routes, and initial seed data.

### What you got
A full set of auth, schema, seed, and job CRUD files wired to SQLAlchemy and FastAPI.

### What you corrected
Starting `uvicorn` failed with `sqlalchemy.exc.AmbiguousForeignKeysError` on `User.assigned_jobs` because `JobAssignment` has two foreign keys pointing to `users.id` (`technician_id` and `assigned_by_id`). Updated `User.assigned_jobs` in `backend/models.py` to specify `foreign_keys="[JobAssignment.technician_id]"` so SQLAlchemy joins along the assigned technician column rather than ambiguity between both foreign keys.

## Overlap Engine, Lifecycle Rules & Parts Used (Hour 4–7)

### Prompt
Implemented half-open `[start, end)` interval overlap checks on technician assignment and job rescheduling (`PATCH /jobs/{job_id}`), step-by-step status transitions (`Unassigned` → `Assigned` → `En Route` → `On Site` → `Completed`), pre-completion `parts_used` logging, and completion validation (`completion_note` + `>= 1` part).

### What you got
Backend scheduling conflict helpers, lifecycle/completion guards, parts logging, and corresponding UI controls in `frontend/src/app/page.tsx`.

### What you corrected
Validated schedule overlap checks on `PATCH /jobs/{job_id}` before mutating job fields or writing timeline events, and prevented adding parts once a job reaches `Completed`.

## Immutable Timeline & Running-Late Alerts (Hour 7–9)

### Prompt
Built append-only `job_events` audit history (`GET /jobs/{job_id}/events` with no edit/delete endpoints), running-late calculation, alert dismissal (`POST /alerts/late/{job_id}/dismiss`) scoped to `scheduled_end_snapshot`, automatic re-triggering when `scheduled_end` changes and passes again, and Running-Late Alerts + Audit Timeline UI sections.

### What you got
Backend alert/event endpoints, `AlertDismissal` model/logic, and UI controls for running-late alerts and expandable job history.

### What you corrected
Aligned `alert_dismissals` in PostgreSQL with `scheduled_end_snapshot` (removing the leftover `dismissed_for_scheduled_end` column/constraint mismatch that caused `500` errors on `GET /alerts/late` and `POST /alerts/late/{job_id}/dismiss`) and refreshed `loadLateAlerts` after job/assignment/status mutations.

## Search, Filter, Sort, Pagination, Bulk Assign, Dashboard & CSV Export (Hour 9–11)

### Prompt
Added server-side search (`q`), filtering, sorting, and pagination on `GET /jobs`, partial-success bulk assignment (`POST /jobs/bulk-assign`), operations dashboard metrics + 14-day completion trend (`GET /dashboard`), daily CSV export (`GET /jobs/export.csv`), and matching frontend controls.

### What you got
Paginated job queries, per-job bulk assignment results, dashboard workload/trend panels, CSV export endpoint/download handler, and filter/sort/pagination controls.

### What you corrected
Added the missing `import csv` and `import io` imports in `backend/main.py` that caused a `NameError` (`500` error) on initial `GET /jobs/export.csv` testing.

## Edge-Case Verification & Final Documentation (Hour 11–12)

### Prompt
Reviewed role/ownership restrictions, half-open overlap boundaries, completion invariants, bulk partial failures, alert dismissal re-triggers, and final updates across `README.md`, `SUBMISSION.md`, and `docs/*.md`.

### What you got
Completed documentation across `README.md`, `SUBMISSION.md`, and all five `docs/*.md` files ready for final commit and submission before December 10, 2026.

### What you corrected
Checked all fields and constraints across `README.md`, `SUBMISSION.md`, and `docs/*.md` to ensure accurate status reporting, honest limitations, and consistent live/repo links.