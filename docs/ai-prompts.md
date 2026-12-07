## Auth, Roles, Seed Data & Core Job CRUD (Hour 2–4)

### Prompt
Generated `backend/auth.py`, `backend/schemas.py`, `backend/seed.py`, and updated `backend/main.py` for JWT email/password login, role middleware (`dispatcher` vs. `technician`), job CRUD/archive/restore routes, and initial seed data.

### What you got
A full set of auth, schema, seed, and job CRUD files wired to SQLAlchemy and FastAPI.

### What you corrected
Starting `uvicorn` failed with `sqlalchemy.exc.AmbiguousForeignKeysError` on `User.assigned_jobs` because `JobAssignment` has two foreign keys pointing to `users.id` (`technician_id` and `assigned_by_id`). Updated `User.assigned_jobs` in `backend/models.py` to specify `foreign_keys="[JobAssignment.technician_id]"` so SQLAlchemy joins along the assigned technician column rather than ambiguity between both foreign keys.