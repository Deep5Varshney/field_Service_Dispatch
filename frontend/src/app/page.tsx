"use client";

import React, { useCallback, useEffect, useState } from "react";

type Role = "dispatcher" | "technician";

interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

interface AssignedTech {
  id: number;
  name: string;
  email: string;
}

interface Job {
  id: number;
  customer_name: string;
  site_address: string;
  description: string;
  priority: "low" | "medium" | "high" | "urgent";
  scheduled_date: string;
  start_time: string;
  estimated_duration_minutes: number;
  status: string;
  is_archived: boolean;
  assigned_technicians: AssignedTech[];
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export default function HomePage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("dispatcher@busy.local");
  const [password, setPassword] = useState("Dispatch123!");
  const [authError, setAuthError] = useState("");

  const [jobs, setJobs] = useState<Job[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Create / Edit Job form state
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [siteAddress, setSiteAddress] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Job["priority"]>("medium");
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("10:00");
  const [durationMinutes, setDurationMinutes] = useState(60);

  const loadJobs = useCallback(
    async (authToken: string, showArchived: boolean) => {
      setError("");
      const query = showArchived ? "?include_archived=true" : "";
      const res = await fetch(`${API_BASE}/jobs${query}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Failed to load jobs (${res.status})`);
      }
      const data: Job[] = await res.json();
      setJobs(data);
    },
    []
  );

  useEffect(() => {
    const savedToken = window.localStorage.getItem("dispatch_token");
    const savedUser = window.localStorage.getItem("dispatch_user");
    if (savedToken && savedUser) {
      const parsedUser: User = JSON.parse(savedUser);
      setToken(savedToken);
      setUser(parsedUser);
      loadJobs(savedToken, includeArchived).catch((e) => setError(e.message));
    }
  }, [includeArchived, loadJobs]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Login failed");
      }
      window.localStorage.setItem("dispatch_token", data.access_token);
      window.localStorage.setItem("dispatch_user", JSON.stringify(data.user));
      setToken(data.access_token);
      setUser(data.user);
      await loadJobs(data.access_token, includeArchived);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : "Login failed");
    }
  }

  function fillDemo(role: Role) {
    if (role === "dispatcher") {
      setEmail("dispatcher@busy.local");
      setPassword("Dispatch123!");
    } else {
      setEmail("tech1@busy.local");
      setPassword("Tech123!");
    }
  }

  function handleLogout() {
    window.localStorage.removeItem("dispatch_token");
    window.localStorage.removeItem("dispatch_user");
    setToken("");
    setUser(null);
    setJobs([]);
    setMessage("");
    setError("");
  }

  function resetForm() {
    setEditingJobId(null);
    setCustomerName("");
    setSiteAddress("");
    setDescription("");
    setPriority("medium");
    setScheduledDate(new Date().toISOString().slice(0, 10));
    setStartTime("10:00");
    setDurationMinutes(60);
  }

  function startEdit(job: Job) {
    setEditingJobId(job.id);
    setCustomerName(job.customer_name);
    setSiteAddress(job.site_address);
    setDescription(job.description);
    setPriority(job.priority);
    setScheduledDate(job.scheduled_date);
    setStartTime(job.start_time.slice(0, 5));
    setDurationMinutes(job.estimated_duration_minutes);
  }

  async function handleSaveJob(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    const normalizedTime = startTime.length === 5 ? `${startTime}:00` : startTime;
    const payload = {
      customer_name: customerName,
      site_address: siteAddress,
      description,
      priority,
      scheduled_date: scheduledDate,
      start_time: normalizedTime,
      estimated_duration_minutes: Number(durationMinutes),
    };

    const url = editingJobId ? `${API_BASE}/jobs/${editingJobId}` : `${API_BASE}/jobs`;
    const method = editingJobId ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Could not save job");
      return;
    }

    setMessage(editingJobId ? `Updated job #${editingJobId}` : "Created new job");
    resetForm();
    await loadJobs(token, includeArchived);
  }

  async function handleArchiveToggle(job: Job) {
    setMessage("");
    setError("");
    const action = job.is_archived ? "restore" : "archive";
    const res = await fetch(`${API_BASE}/jobs/${job.id}/${action}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || `Failed to ${action} job`);
      return;
    }
    setMessage(`Job #${job.id} ${action}d`);
    await loadJobs(token, includeArchived);
  }

  if (!user || !token) {
    return (
      <main className="mx-auto max-w-md p-8 font-sans">
        <h1 className="text-2xl font-bold">Field Service Dispatch</h1>
        <p className="mt-1 text-sm text-gray-600">Sign in to manage or view dispatch jobs.</p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => fillDemo("dispatcher")}
            className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-gray-50"
          >
            Demo Dispatcher
          </button>
          <button
            type="button"
            onClick={() => fillDemo("technician")}
            className="rounded border px-3 py-1.5 text-xs font-medium hover:bg-gray-50"
          >
            Demo Technician (Tech 1)
          </button>
        </div>

        <form onSubmit={handleLogin} className="mt-4 space-y-3 rounded border p-4">
          <div>
            <label className="block text-xs font-medium">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="mt-1 w-full rounded border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="mt-1 w-full rounded border px-3 py-2 text-sm"
            />
          </div>
          {authError && <p className="text-sm text-red-600">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
          >
            Sign In
          </button>
        </form>
      </main>
    );
  }

  const isDispatcher = user.role === "dispatcher";

  return (
    <main className="mx-auto max-w-5xl p-6 font-sans">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">Field Service Dispatch</h1>
          <p className="text-sm text-gray-600">
            Signed in as <strong>{user.name}</strong> ({user.role})
          </p>
        </div>
        <div className="flex items-center gap-3">
          {isDispatcher && (
            <label className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Show archived
            </label>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="rounded border px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            Sign Out
          </button>
        </div>
      </header>

      {message && (
        <div className="mt-4 rounded border border-green-300 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {isDispatcher && (
        <section className="mt-6 rounded border p-4">
          <h2 className="text-lg font-semibold">
            {editingJobId ? `Edit Job #${editingJobId}` : "Create New Job"}
          </h2>
          <form onSubmit={handleSaveJob} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Customer Name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              required
              className="rounded border px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Site Address"
              value={siteAddress}
              onChange={(e) => setSiteAddress(e.target.value)}
              required
              className="rounded border px-3 py-2 text-sm"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Job["priority"])}
              className="rounded border px-3 py-2 text-sm"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent Priority</option>
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                required
                className="rounded border px-2 py-2 text-sm"
              />
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                required
                className="rounded border px-2 py-2 text-sm"
              />
              <input
                type="number"
                min={15}
                step={15}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                required
                className="rounded border px-2 py-2 text-sm"
                title="Estimated duration (minutes)"
              />
            </div>
            <textarea
              placeholder="Work description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={2}
              className="rounded border px-3 py-2 text-sm sm:col-span-2"
            />
            <div className="flex gap-2 sm:col-span-2">
              <button
                type="submit"
                className="rounded bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
              >
                {editingJobId ? "Save Changes" : "Create Job"}
              </button>
              {editingJobId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded border px-4 py-2 text-sm hover:bg-gray-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold">
          {isDispatcher ? "Dispatch Queue" : "My Assigned Jobs"} ({jobs.length})
        </h2>
        <div className="mt-3 space-y-3">
          {jobs.map((job) => (
            <div key={job.id} className="rounded border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase text-gray-500">
                    #{job.id} • {job.status} • {job.priority}
                    {job.is_archived ? " • ARCHIVED" : ""}
                  </span>
                  <h3 className="text-base font-semibold">{job.customer_name}</h3>
                  <p className="text-sm text-gray-600">{job.site_address}</p>
                </div>
                <div className="text-right text-xs text-gray-600">
                  <div>{job.scheduled_date} at {job.start_time.slice(0, 5)}</div>
                  <div>Est. {job.estimated_duration_minutes} mins</div>
                </div>
              </div>

              <p className="mt-2 text-sm text-gray-800">{job.description}</p>
              <p className="mt-2 text-xs text-gray-600">
                Assigned technicians:{" "}
                {job.assigned_technicians.length > 0
                  ? job.assigned_technicians.map((t) => t.name).join(", ")
                  : "None"}
              </p>

              {isDispatcher && (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(job)}
                    className="rounded border px-3 py-1 text-xs font-medium hover:bg-gray-50"
                  >
                    Edit Details
                  </button>
                  <button
                    type="button"
                    onClick={() => handleArchiveToggle(job)}
                    className="rounded border px-3 py-1 text-xs font-medium hover:bg-gray-50"
                  >
                    {job.is_archived ? "Restore Job" : "Archive Job"}
                  </button>
                </div>
              )}
            </div>
          ))}
          {jobs.length === 0 && (
            <p className="rounded border p-4 text-sm text-gray-500">No jobs found.</p>
          )}
        </div>
      </section>
    </main>
  );
}