# Field Service Dispatch — Assignment 15

A full-stack Field Service Dispatch web application built with **Next.js** (frontend), **FastAPI & SQLAlchemy** (backend), and **Neon PostgreSQL** (database), deployed with free-tier hosting.

## Real-World Business Scenario

A regional field-service company coordinates incoming customer service requests across dispatchers and field technicians:

- **Dispatchers** create and edit service jobs, archive/restore records, assign or unassign technicians while preventing schedule overlaps, run bulk assignments, monitor live operations and 14-day completion trends, export daily schedules to CSV, and manage running-late alerts.
- **Technicians** view their assigned active jobs, log parts used during service visits, advance job statuses step-by-step through the field lifecycle, and complete jobs once parts and a completion note are recorded.
- **Auditability & Accountability** are maintained through an append-only event log (`job_events`) and window-aware running-late alerts so operational changes remain traceable and accurate.

## Link

- **Live application:** https://field-service-dispatch-1-wl9s.onrender.com

## 10 Core Goals

1. **Accounts and roles:** Email/password authentication with JWT tokens and server-side enforcement of `dispatcher` vs. `technician` permissions and job-ownership rules.
2. **Jobs:** Create, view, edit, archive, and restore service jobs while preserving existing assignments across edits unless explicitly unassigned or conflicting on reschedule.
3. **Parts used:** Log parts (`part_name`, `quantity`, actor, and timestamp) on active jobs prior to completion, while blocking additions once a job is `Completed`.
4. **A job lifecycle with rules:** Enforce valid status progression (`Unassigned` via technician assignment → `Assigned` → `En Route` → `On Site` → `Completed`) and require both a non-empty `completion_note` and at least one recorded part before marking a job `Completed`.
5. **Assignment:** Assign and unassign technicians using half-open `[start, end)` time intervals (`[start_dt, start_dt + duration)`) so touching back-to-back slots do not falsely conflict while overlapping assignments or reschedules return a `409 Conflict`.
6. **Finding jobs:** Server-side search (`q`), filtering (`status`, `priority`, `technician_id`, `scheduled_date`, `late_only`, `include_archived`), sorting, and pagination with accurate total counts across the full result set.
7. **Acting on many jobs at once:** Bulk technician assignment (`POST /jobs/bulk-assign`) that assigns all eligible non-conflicting jobs in a batch while reporting per-job conflicts or skips without rolling back valid assignments.
8. **A dashboard & daily export:** Operations dashboard (`GET /dashboard`) showing status counts, running-late count, date-scoped technician workload, and a 14-day completed-jobs trend, alongside daily schedule CSV export (`GET /jobs/export.csv`).
9. **History you cannot rewrite:** Append-only `job_events` audit history exposed read-only via `GET /jobs/{job_id}/events` with no edit or delete endpoints and a chronological timeline view in the UI.
10. **Running-late alerts:** Server-calculated overdue detection for non-completed, non-archived jobs past `scheduled_end`, active alert surfacing, per-window dismissal (`alert_dismissals`), automatic re-triggering if `scheduled_end` changes and passes again, and clearance upon completion.

## Time Budget and Technology Guidelines

- **Target Time Budget:** 12 hours total across structured build phases:
  - **Hour 0–1:** Setup & Data Model (`models.py`, `docs/schema.md`, `docs/plan.md`)
  - **Hour 1–2:** Early Skeleton Deployment & Connectivity Check
  - **Hour 2–4:** Auth, Roles, Core Job CRUD & Idempotent Seeding
  - **Hour 4–7:** Half-Open Interval Overlap Engine, Lifecycle Rules & Parts Used
  - **Hour 7–9:** Immutable Timeline (`job_events`) & Running-Late Alerts
  - **Hour 9–11:** Search/Filter/Sort/Pagination, Bulk Assign, Dashboard & CSV Export
  - **Hour 11–12:** Edge-Case Testing, Final Docs (`docs/*.md`, `SUBMISSION.md`) & Submission
- **Technology Guidelines:**
  - **Frontend:** Next.js (App Router, TypeScript, Tailwind CSS)
  - **Backend:** FastAPI with SQLAlchemy ORM and Pydantic schemas
  - **Database:** PostgreSQL (Neon) with idempotent startup seeding (`seed_data(db)`)
  - **Security & Invariants:** Server-side role/ownership enforcement, parameterized ORM queries, and server-side business rule validation (never relying solely on frontend hiding).

## AI Usage Policy

- AI assistance may be used for brainstorming, scaffolding, debugging, code review, and drafting documentation.
- All generated code, database queries, business rules, and documentation must be reviewed, understood, tested end-to-end, and honestly documented.
- Never paste secrets, credentials, or production connection strings into prompts or commit them to version control.

## GitHub, Hosting, and Submission Requirements

- **Public GitHub Repository:** Commit all application code, documentation (`README.md`, `docs/plan.md`, `docs/decisions.md`, `docs/schema.md`, and any other `docs/*.md`), and `SUBMISSION.md` to the default branch of a public GitHub repository.
- **Live Hosted Application:** Deploy both frontend and backend so the live URL works against the database with seeded demo accounts and sample data (note that free-tier services such as Render may spin down when idle and take up to a minute on the first request).
- **Submission Deadline:** Complete and submit the assignment form with the GitHub repository URL, live application URL, and completed `SUBMISSION.md` before **December 10, 2026**.

## Local Development Setup

### Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### Frontend (Next.js)

```powershell
cd frontend
npm install
npm run dev

```

### Seeded Demo Credentials

| Role | Email | Password |
| --- | --- | --- |
| Dispatcher | `dispatcher@busy.local` | `Dispatch123!` |
| Technician (Tech 1) | `tech1@busy.local` | `Tech123!` |
| Technician (Tech 2) | `tech2@busy.local` | `Tech123!` |

```
