# Plan

## Sessions and Build Order

1. **Hour 0–1 — Setup & Data Model:** Repo setup, `.gitignore`, PostgreSQL schema (`models.py`), and initial `docs/schema.md` + `docs/plan.md`.
2. **Hour 1–2 — Deploy Skeleton Early:** Provision managed Postgres, deploy backend and frontend skeletons, configure env vars, and verify end-to-end health/connectivity early.
3. **Hour 2–4 — Auth, Roles & Core Job CRUD:** Email/password auth, server-side role checks, job create/edit/archive/restore, and seed script with demo accounts and sample data.
4. **Hour 4–7 — Overlap Engine, Lifecycle & Parts:** Interval overlap validation, status transition rules, pre-completion `parts_used` logging, and completion requirements (`completion_note` + `>= 1` part).
5. **Hour 7–9 — Immutable Timeline, Late Logic & Alerts:** Append-only `job_events` with no edit/delete paths, running-late calculation, and alert dismissal + re-trigger when `scheduled_end` changes and passes again.
6. **Hour 9–11 — Search/Filter/Sort/Pagination, Bulk Assign, CSV & Dashboard:** Server-side query filtering/sorting/pagination, partial-success bulk assignment, daily CSV export, and dashboard metrics + 14-day completion chart.
7. **Hour 11–12 — Testing, Polish & Docs/Submission:** Edge-case testing, remaining `docs/*.md` and `SUBMISSION.md`, live deployment check, and submission before Dec 10, 2026.

## Why This Order

Deploying the skeleton early catches environment variable, CORS, and hosting issues before heavy feature work begins. Building server-side role checks, overlap rules, and lifecycle invariants before polishing the UI ensures business rules aren't faked in the browser.

## Estimated vs. Actual Time

- Hour 0–1 (Setup & Data Model): Estimated 1h | Actual: 1h
- Hour 1–2 (Deploy Skeleton Early): Estimated 1h | Actual: 1h
- Hour 2–4 (Auth, Roles & Core Job CRUD): Estimated 2h | Actual: 2h
- Hour 4–7 (Overlap Engine, Lifecycle & Parts): Estimated 3h | Actual: 3h
- Hour 7–9 (Immutable Timeline, Late Logic & Alerts): Estimated 2h | Actual: 2h
- Hour 9–11 (Search/Filter/Sort/Pagination, Bulk Assign, CSV & Dashboard): Estimated 2h | Actual: 2h
- Hour 11–12 (Testing, Polish & Docs/Submission): Estimated 1h | Actual: 1h

## What Was Cut

- Non-essential polish and stretch features (such as automated test suites, Alembic migration scripts, route optimization, and splitting `page.tsx` into separate sub-components) were deferred beyond the 12-hour budget so all 10 core goals and submission docs could be completed and verified on time.