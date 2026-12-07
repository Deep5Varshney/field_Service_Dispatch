# Submission

Fill this in and commit it. This is the first file we open.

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
| 1 | Accounts and roles | Not done | Planned for Hour 2–4 |
| 2 | Jobs | Not done | Planned for Hour 2–4 |
| 3 | Parts used | Not done | Planned for Hour 4–7 |
| 4 | A job lifecycle with rules | Not done | Planned for Hour 4–7 |
| 5 | Assignment | Not done | Planned for Hour 4–7 |
| 6 | Finding jobs | Not done | Planned for Hour 9–11 |
| 7 | Acting on many jobs at once | Not done | Planned for Hour 9–11 |
| 8 | A dashboard | Not done | Planned for Hour 9–11 |
| 9 | History you cannot rewrite | Not done | Planned for Hour 7–9 |
| 10 | Running-late alerts | Not done | Planned for Hour 7–9 |

## How much time did you actually spend?

4 hours so far (Hour 0–1 setup/schema, Hour 1–2 skeleton deployment/connectivity, and Hour 2–4 auth, role middleware, seed data, and core job CRUD).

## What would you do next, with another 12 hours?

_Update once the core build is complete._

## What are you least happy with in this codebase, and why?

_Update as code and edge cases evolve._