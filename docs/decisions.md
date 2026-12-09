# Decisions

## Decision 1

- **Chose:** Deploy both the Next.js frontend and FastAPI backend as separate Render services backed by Neon PostgreSQL.
- **Rejected:** Deploying the frontend to Vercel or running a single monolithic server.
- **Why:** Keeping frontend and backend isolated in one Render workspace simplifies environment management and free-tier hosting while keeping database state managed in Neon.

## Decision 2

- **Chose:** Configure `NEXT_PUBLIC_API_URL` in Render's frontend environment and rebuild the bundle whenever the backend URL changes.
- **Rejected:** Falling back to `http://localhost:8000` in production builds or relying on runtime env updates without a rebuild.
- **Why:** Next.js inlines `NEXT_PUBLIC_*` variables at build time, so leaving it unset or pointing to `localhost` causes browser requests in production to target `localhost` or hit unmatched routes (`HTTP 404`).
- **Later reversed:** No—kept build-time `NEXT_PUBLIC_API_URL` configuration and ensured clean URL joining (`${apiUrl}/health`) before redeploying.

## Decision 3

- **Chose:** Restrict cross-origin browser access via an explicit `CORS_ORIGINS` environment variable on FastAPI.
- **Rejected:** Allowing wildcard origins (`*`) with credentials in production.
- **Why:** Explicit origin allowlisting protects API endpoints while still allowing the deployed frontend origin to call the backend.

## Decision 4

- **Chose:** Use SQLAlchemy ORM with explicit enum/check constraints and PostgreSQL (`sslmode=require`).
- **Rejected:** Raw SQL string assembly or an embedded file database like SQLite.
- **Why:** SQLAlchemy provides clear relational modeling and parameterized queries, while Neon PostgreSQL persists data across ephemeral container restarts.

## Decision 5

- **Chose:** Build server-side validation and incremental commits before UI polish.
- **Rejected:** Building UI-only checks first or saving all code and docs for a single commit at the end.
- **Why:** Business rules must be enforced on the server, and incremental commits preserve a clear record of how the system evolved.

## Decision 6

- **Chose:** Store both `technician_id` and `assigned_by_id` on `job_assignments` and explicitly set `foreign_keys="[JobAssignment.technician_id]"` on `User.assigned_jobs`.
- **Rejected:** Omitting who assigned a job, or leaving `User.assigned_jobs` without explicit `foreign_keys` binding.
- **Why:** Recording both the assigned technician and the actor who made the assignment supports auditability and role checks, while explicitly binding `foreign_keys` resolves SQLAlchemy's `AmbiguousForeignKeysError` when multiple foreign keys on one table target `users.id`.

## Decision 7

- **Chose:** Model scheduled job windows as half-open intervals `[start_dt, end_dt)` where `end_dt = start_dt + estimated_duration_minutes`, checking overlaps via `start_a < end_b and start_b < end_a` across non-archived jobs on both technician assignment and job rescheduling (`PATCH /jobs/{job_id}`).
- **Rejected:** Closed intervals (`<=`) that block back-to-back jobs touching at the exact end/start minute, or client-side-only overlap warnings.
- **Why:** Half-open intervals allow a technician to finish a job at 09:30 and start the next at 09:30 without false conflicts, while validating on the server guarantees neither direct API calls nor reschedules can double-book a technician.

## Decision 8

- **Chose:** Enforce strict step-by-step lifecycle transitions (`Unassigned` via assignment → `Assigned` → `En Route` → `On Site` → `Completed`) and require both a non-empty `completion_note` and `parts_used >= 1` before transitioning to `Completed`, while locking `parts_used` additions once `Completed`.
- **Rejected:** Allowing arbitrary status jumps or letting users mark jobs completed without parts or notes.
- **Why:** Enforcing state machine invariants and completion prerequisites in FastAPI guarantees consistent job records and audit events regardless of client input.

## Decision 9

- **Chose:** Expose `job_events` solely through a read-only chronological endpoint (`GET /jobs/{job_id}/events`) with no `PATCH`, `PUT`, or `DELETE` routes, and scope alert dismissals to `scheduled_end_snapshot` (`(job_id, scheduled_end_snapshot)`).
- **Rejected:** Allowing event edits/deletes or storing a single boolean `is_dismissed` flag on `jobs` without tying dismissal to the scheduled end window.
- **Why:** An append-only event log preserves a tamper-evident audit trail, while keying dismissals by `scheduled_end_snapshot` ensures an alert re-triggers automatically if a job's scheduled end changes and passes again without completion.

## Decision 10

- **Chose:** Perform search (`q`), status/priority/technician/date/late filtering, sorting, and pagination on the server (`GET /jobs`) and implement `POST /jobs/bulk-assign` with per-job result reporting (`assigned`, `conflict`, `skipped`, `not_found`).
- **Rejected:** Client-side-only filtering/pagination or all-or-nothing bulk assignment that rolls back valid assignments when one job conflicts.
- **Why:** Server-side filtering and pagination keep result counts accurate across the full dataset, while per-job partial success lets dispatchers assign all valid jobs in a batch while seeing exact conflict reasons for the rest.

## Decision 11

- **Chose:** Compute dashboard status counts, running-late counts, date-scoped technician workload, 14-day completion trends (`GET /dashboard`), and daily CSV exports (`GET /jobs/export.csv`) from active non-archived database records.
- **Rejected:** Hardcoding chart values or computing metrics solely from the currently paginated UI list.
- **Why:** Querying the backend guarantees dashboard metrics, 14-day completion trends, and exported CSV schedules reflect live database state rather than a single page slice.

## Decision 12

- **Chose:** Enforce role and job-assignment ownership checks on every protected FastAPI route and make `seed_data(db)` idempotent so restarts or redeployments on Render do not duplicate demo accounts or sample data.
- **Rejected:** Relying on frontend UI hiding alone or running destructive/duplicate seed inserts on startup.
- **Why:** Server-side enforcement protects API endpoints directly, and idempotent seeding keeps hosted deployments reliable across restarts.