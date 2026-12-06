# Architecture

## Moving Pieces and How They Talk

- **Frontend (`frontend/`):** Next.js web application communicating over HTTPS REST calls with the backend API using `NEXT_PUBLIC_API_URL`.
- **Backend (`backend/`):** FastAPI service handling authentication, role checks, scheduling/overlap validation, timeline/alert logic, and SQLAlchemy queries against PostgreSQL, with `CORS_ORIGINS` configured for the browser origin.
- **Database:** Neon PostgreSQL storing users, jobs, assignments, parts used, append-only job events, and alert dismissals over SSL.

## Where Each Piece Runs

- **Frontend:** Deployed on Render as a Node web service (`https://field-service-dispatch-1-wl9s.onrender.com`).
- **Backend:** Deployed on Render as a Python/FastAPI web service (`https://field-service-dispatch-sxx2.onrender.com`).
- **Database:** Hosted on Neon PostgreSQL.

## Request Path for One Representative Action (Health & DB Check)

1. The browser loads the Next.js frontend on Render.
2. Client code reads the build-time `NEXT_PUBLIC_API_URL` and sends `GET /health` to the FastAPI backend on Render.
3. FastAPI checks `CORS_ORIGINS`, acquires a database session, runs `SELECT 1` against Neon PostgreSQL, and returns JSON status back to the frontend.

## What Was Not Built

- Optional stretch features (such as route optimization, inventory stock deduction, customer notifications, or photo/signature capture) are intentionally deferred until all 10 core requirements are complete and verified.