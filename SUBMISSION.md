# Submission

## Links

- **GitHub repository:** <https://github.com/Deep5Varshney/field_Service_Dispatch>
- **Live application:** https://field-service-dispatch-1-wl9s.onrender.com

## Notes for the reviewer

Both the frontend and backend run on Render free tiers with Neon PostgreSQL. Free-tier services can spin down when idle, so the first request after a period of inactivity may take up to a minute to wake up.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Dispatcher | dispatcher@busy.local | Dispatch123! |
| Technician (Tech 1) | tech1@busy.local | Tech123! |
| Technician (Tech 2) | tech2@busy.local | Tech123! |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | Next.js (TypeScript, Tailwind CSS) | Fast React setup with clear routing and form/table UI |
| Backend | FastAPI (Python, SQLAlchemy) | Rapid REST API development with strong request/response typing |
| Database | Neon PostgreSQL | Managed free Postgres with SSL for relational and audit data |
| Hosting | Render | Free-tier web services for both frontend and backend |

## Goal checklist

Mark each honestly. Partial is fine — say what is partial.

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email/password JWT auth with server-side `dispatcher` vs. `technician` enforcement |
| 2 | Jobs | Done | Create, edit, archive, and restore jobs without mutating assignments during edit |
| 3 | Parts used | Done | Dispatchers and assigned technicians can log parts (`part_name`, `quantity`, actor, timestamp) before `Completed` |
| 4 | A job lifecycle with rules | Done | Enforced `Unassigned -> Assigned -> En Route -> On Site -> Completed` with required `completion_note` and `>= 1` part |
| 5 | Assignment | Done | Assign/unassign technicians with half-open `[start, end)` interval overlap checks on assignment and rescheduling |
| 6 | Finding jobs | Done | Server-side search, status/priority/technician/date/late filters, sorting, and pagination with accurate totals |
| 7 | Acting on many jobs at once | Done | `POST /jobs/bulk-assign` with partial-success execution and per-job conflict/skip reporting |
| 8 | A dashboard | Done | `GET /dashboard` (status counts, late count, technician workload, 14-day completion trend) and `GET /jobs/export.csv` |
| 9 | History you cannot rewrite | Done | Append-only `job_events` with no edit/delete endpoints and chronological timeline viewer |
| 10 | Running-late alerts | Done | Overdue calculation, active alert banner, per-window dismissal, automatic re-trigger on `scheduled_end` change, and clearance on completion |

## How much time did you actually spend?

11 hours so far (Hour 0–1 setup/schema, Hour 1–2 skeleton deployment, Hour 2–4 auth/roles/CRUD, Hour 4–7 overlap/lifecycle/parts, Hour 7–9 immutable timeline & alerts, and Hour 9–11 search/filter/sort/pagination, bulk assign, dashboard & CSV export).

## What would you do next, with another 12 hours?

_Update once the core build is complete._

## What are you least happy with in this codebase, and why?

_Update as code and edge cases evolve._