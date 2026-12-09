# Schema

## Tables, Columns, and Types

- **`users`**: `id` (PK, int), `name` (varchar), `email` (unique varchar), `password_hash` (varchar), `role` (`dispatcher` | `technician`), `created_at` (timestamp)
- **`jobs`**: `id` (PK, int), `customer_name` (varchar), `site_address` (text), `description` (text), `priority` (`low` | `medium` | `high` | `urgent`), `scheduled_date` (date), `start_time` (time), `estimated_duration_minutes` (int), `status` (`Unassigned` | `Assigned` | `En Route` | `On Site` | `Completed`), `is_archived` (bool), `completion_note` (text, nullable), `completed_at` (timestamp, nullable), `created_at` (timestamp), `updated_at` (timestamp)
- **`job_assignments`**: `id` (PK, int), `job_id` (FK -> `jobs.id`), `technician_id` (FK -> `users.id`), `assigned_by_id` (FK -> `users.id`), `assigned_at` (timestamp); unique on `(job_id, technician_id)`
- **`parts_used`**: `id` (PK, int), `job_id` (FK -> `jobs.id`), `part_name` (varchar), `quantity` (int), `recorded_by_id` (FK -> `users.id`), `recorded_at` (timestamp)
- **`job_events`** (append-only): `id` (PK, int), `job_id` (FK -> `jobs.id`), `actor_id` (FK -> `users.id`), `event_type` (varchar), `old_value` (text, nullable), `new_value` (text, nullable), `note` (text, nullable), `created_at` (timestamp)
- **`alert_dismissals`**: `id` (PK, int), `job_id` (FK -> `jobs.id`, ondelete CASCADE), `scheduled_end_snapshot` (timestamp, not null), `dismissed_by_id` (FK -> `users.id`), `dismissed_at` (timestamp); unique on `(job_id, scheduled_end_snapshot)`

## Relationships

- **Many-to-many:** `users` (technicians) and `jobs` via `job_assignments` (a job can have multiple assigned technicians, and a technician can have multiple non-overlapping jobs).
- **One-to-many:** `jobs` -> `parts_used`, `jobs` -> `job_events`, and `jobs` -> `alert_dismissals`. Also `users` -> `job_events` / `parts_used` / `alert_dismissals` for audit attribution.

## Database vs. Application Constraints

- **In PostgreSQL:** Primary keys, foreign keys with cascade/referential integrity, `UNIQUE (job_id, technician_id)`, `UNIQUE (job_id, scheduled_end_snapshot)`, `NOT NULL` columns, and `CHECK` constraints (`estimated_duration_minutes > 0`, `quantity > 0`) guarantee baseline data integrity regardless of caller.
- **In application code:** Half-open interval overlap detection (`[start, start + duration)`), state-machine transition rules (`Unassigned -> Assigned -> En Route -> On Site -> Completed`), role and job-ownership checks (`dispatcher` vs. assigned `technician`), completion guards (`completion_note` non-empty and `>= 1` part), pre-completion part locking, and `scheduled_end_snapshot` alert dismissal/re-triggering are enforced in FastAPI services so the API returns clear, contextual rejection reasons.

## Deliberate Denormalisation

- `status` on `jobs` is stored explicitly rather than derived solely from the latest `job_events` row so filtering, sorting, and dashboard status counts remain fast and straightforward.
- `scheduled_end_snapshot` on `alert_dismissals` captures the scheduled end timestamp for which an alert was dismissed so changing a job's schedule automatically invalidates prior dismissals for earlier windows.

## What Breaks First at 100x Data

- Unindexed substring searches (`ILIKE '%term%'`) across `customer_name`, `site_address`, and `description` would degrade first—mitigated with PostgreSQL `pg_trgm` GIN indexes.
- Repeatedly scanning active jobs for running-late status and overlap checks would slow down next—mitigated with composite indexes on `(is_archived, status, scheduled_date, start_time)` and `job_assignments (technician_id, job_id)`.