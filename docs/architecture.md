# Architecture

## Moving Pieces and How They Talk

- **Frontend (`frontend/`):** Next.js (App Router, TypeScript, Tailwind CSS) web application communicating over HTTPS REST calls with the backend API using `NEXT_PUBLIC_API_URL`, providing login/demo sign-in, job creation/editing/archiving, search/filter/sort/pagination, bulk assignment, running-late alerts, read-only audit history, dashboard metrics + 14-day completion chart, and CSV download.
- **Backend (`backend/`):** FastAPI service handling JWT authentication, role and job-ownership checks, half-open `[start, end)` interval overlap validation, state-machine/completion guards, partial-success bulk assignment, dashboard aggregation, CSV export, append-only timeline recording, and window-scoped alert dismissals via SQLAlchemy against PostgreSQL, with `CORS_ORIGINS` configured for the browser origin.
- **Database:** Neon PostgreSQL storing `users`, `jobs`, `job_assignments`, `parts_used`, append-only `job_events`, and `alert_dismissals` over SSL (`sslmode=require`), seeded idempotently on startup (`seed_data(db)`).

## Where Each Piece Runs

- **Frontend:** Deployed on Render as a Node web service (`https://field-service-dispatch-1-wl9s.onrender.com`).
- **Backend:** Deployed on Render as a Python/FastAPI web service (`https://field-service-dispatch-sxx2.onrender.com`).
- **Database:** Hosted on Neon PostgreSQL.

## Request Path for One Representative Action (Health & DB Check)

1. The browser loads the Next.js frontend on Render.
2. Client code reads the build-time `NEXT_PUBLIC_API_URL` and sends `GET /health` to the FastAPI backend on Render.
3. FastAPI checks `CORS_ORIGINS`, acquires a database session, runs `SELECT 1` against Neon PostgreSQL, and returns JSON status back to the frontend.

## What Was Not Built

- Optional stretch features (such as route optimization, inventory stock deduction, customer notifications, photo/signature capture, or a multi-page frontend split) were intentionally deferred to keep focus on all 10 core goals and shipping before the December 10, 2026 deadline.