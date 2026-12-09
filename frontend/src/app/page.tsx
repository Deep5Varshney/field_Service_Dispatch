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

interface PartUsed {
  id: number;
  part_name: string;
  quantity: number;
  recorded_by_name: string;
  recorded_at: string;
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
  scheduled_end: string;
  is_running_late: boolean;
  status: "Unassigned" | "Assigned" | "En Route" | "On Site" | "Completed";
  is_archived: boolean;
  completion_note?: string | null;
  assigned_technicians: AssignedTech[];
  parts_used: PartUsed[];
}

interface PaginatedJobs {
  items: Job[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

interface JobEvent {
  id: number;
  job_id: number;
  actor_name: string;
  event_type: string;
  old_value?: string | null;
  new_value?: string | null;
  note?: string | null;
  created_at: string;
}

interface LateAlert {
  job_id: number;
  customer_name: string;
  site_address: string;
  status: string;
  priority: string;
  scheduled_end: string;
  minutes_overdue: number;
  assigned_technicians: AssignedTech[];
}

interface DashboardData {
  target_date: string;
  status_counts: Record<string, number>;
  running_late_count: number;
  technician_workload: {
    technician_id: number;
    technician_name: string;
    job_count: number;
    total_minutes: number;
  }[];
  completions_last_14_days: {
    date: string;
    completed_count: number;
  }[];
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

export default function HomePage() {
  const [token, setToken] = useState<string>("");
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("dispatcher@busy.local");
  const [password, setPassword] = useState("Dispatch123!");
  const [authError, setAuthError] = useState("");

  // Jobs & Pagination state
  const [jobs, setJobs] = useState<Job[]>([]);
  const [totalJobs, setTotalJobs] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 6;

  // Search / Filter / Sort state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [techFilter, setTechFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [lateOnly, setLateOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [sortBy, setSortBy] = useState("scheduled_time");
  const [sortDir, setSortDir] = useState("asc");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Create / Edit Job form state
  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [siteAddress, setSiteAddress] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<Job["priority"]>("medium");
  const [scheduledDate, setScheduledDate] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [durationMinutes, setDurationMinutes] = useState(60);

  // Assignments, Parts & Lifecycle state
  const [technicians, setTechnicians] = useState<User[]>([]);
  const [selectedTechByJob, setSelectedTechByJob] = useState<Record<number, number>>({});
  const [partNameByJob, setPartNameByJob] = useState<Record<number, string>>({});
  const [partQtyByJob, setPartQtyByJob] = useState<Record<number, number>>({});
  const [completionNoteByJob, setCompletionNoteByJob] = useState<Record<number, string>>({});

  // Bulk Assign state
  const [selectedJobIds, setSelectedJobIds] = useState<number[]>([]);
  const [bulkTechId, setBulkTechId] = useState<number | "">("");
  const [bulkResults, setBulkResults] = useState<{ job_id: number; status: string; detail: string }[]>([]);

  // Alerts, Timeline & Dashboard state
  const [lateAlerts, setLateAlerts] = useState<LateAlert[]>([]);
  const [eventsByJob, setEventsByJob] = useState<Record<number, JobEvent[]>>({});
  const [openHistoryJobId, setOpenHistoryJobId] = useState<number | null>(null);
  const [dashboardDate, setDashboardDate] = useState("");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);

  const loadJobs = useCallback(
    async (authToken: string, targetPage = page) => {
      setError("");
      const params = new URLSearchParams();
      params.set("page", String(targetPage));
      params.set("page_size", String(pageSize));
      params.set("sort_by", sortBy);
      params.set("sort_dir", sortDir);
      if (includeArchived) params.set("include_archived", "true");
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (techFilter) params.set("technician_id", techFilter);
      if (dateFilter) params.set("scheduled_date", dateFilter);
      if (lateOnly) params.set("late_only", "true");

      const res = await fetch(`${API_BASE}/jobs?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Failed to load jobs (${res.status})`);
      }
      const data: PaginatedJobs = await res.json();
      setJobs(data.items);
      setTotalJobs(data.total);
      setPage(data.page);
      setTotalPages(data.total_pages);
    },
    [
      dateFilter,
      includeArchived,
      lateOnly,
      page,
      priorityFilter,
      searchQuery,
      sortBy,
      sortDir,
      statusFilter,
      techFilter,
    ]
  );

  const loadTechnicians = useCallback(async (authToken: string) => {
    const res = await fetch(`${API_BASE}/technicians`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const list: User[] = await res.json();
      setTechnicians(list);
      if (list.length > 0) {
        setBulkTechId((prev) => prev || list[0].id);
      }
    }
  }, []);

  const loadLateAlerts = useCallback(async (authToken: string) => {
    const res = await fetch(`${API_BASE}/alerts/late`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const data: LateAlert[] = await res.json();
      setLateAlerts(data);
    }
  }, []);

  const loadDashboard = useCallback(async (authToken: string, targetDay?: string) => {
    const q = targetDay ? `?target_date=${targetDay}` : "";
    const res = await fetch(`${API_BASE}/dashboard${q}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (res.ok) {
      const data: DashboardData = await res.json();
      setDashboard(data);
    }
  }, []);

  useEffect(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    setScheduledDate((prev) => prev || todayStr);
    setDashboardDate((prev) => prev || todayStr);
  }, []);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("dispatch_token");
    const savedUser = window.localStorage.getItem("dispatch_user");
    if (savedToken && savedUser) {
      const parsedUser: User = JSON.parse(savedUser);
      setToken(savedToken);
      setUser(parsedUser);
      loadJobs(savedToken, page).catch((e) => setError(e.message));
      loadLateAlerts(savedToken).catch(() => {});
      if (parsedUser.role === "dispatcher") {
        loadTechnicians(savedToken).catch(() => {});
        loadDashboard(savedToken, dashboardDate || undefined).catch(() => {});
      }
    }
  }, [dashboardDate, loadDashboard, loadJobs, loadLateAlerts, loadTechnicians, page]);

  async function refreshAll(authToken: string, role: Role, targetPage = page) {
    await loadJobs(authToken, targetPage);
    await loadLateAlerts(authToken);
    if (role === "dispatcher") {
      await loadDashboard(authToken, dashboardDate || undefined);
    }
  }

  async function handleAssign(jobId: number) {
    setMessage("");
    setError("");
    const technicianId = selectedTechByJob[jobId] || technicians[0]?.id;
    if (!technicianId) return;

    const res = await fetch(`${API_BASE}/jobs/${jobId}/assignments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ technician_id: technicianId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Assignment failed");
      return;
    }
    setMessage(`Assigned technician to Job #${jobId}`);
    if (user) await refreshAll(token, user.role);
  }

  async function handleUnassign(jobId: number, technicianId: number) {
    setMessage("");
    setError("");
    const res = await fetch(`${API_BASE}/jobs/${jobId}/assignments/${technicianId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Unassignment failed");
      return;
    }
    setMessage(`Removed technician from Job #${jobId}`);
    if (user) await refreshAll(token, user.role);
  }

  async function handleBulkAssign() {
    setMessage("");
    setError("");
    setBulkResults([]);
    if (selectedJobIds.length === 0) {
      setError("Select at least one job first");
      return;
    }
    const techId = Number(bulkTechId || technicians[0]?.id);
    if (!techId) return;

    const res = await fetch(`${API_BASE}/jobs/bulk-assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ job_ids: selectedJobIds, technician_id: techId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Bulk assignment failed");
      return;
    }
    setMessage(
      `Bulk assign finished for ${data.technician_name}: ${data.assigned_count} assigned, ${data.failed_count} skipped/conflicted.`
    );
    setBulkResults(data.results || []);
    setSelectedJobIds([]);
    if (user) await refreshAll(token, user.role);
  }

  async function handleExportCsv() {
    setError("");
    const day = dashboardDate || new Date().toISOString().slice(0, 10);
    const res = await fetch(`${API_BASE}/jobs/export.csv?scheduled_date=${day}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setError("Failed to export CSV");
      return;
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `schedule-${day}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  }

  async function handleAddPart(jobId: number) {
    setMessage("");
    setError("");
    const name = (partNameByJob[jobId] || "").trim();
    const qty = Number(partQtyByJob[jobId] || 1);
    if (!name) {
      setError("Enter a part name first");
      return;
    }

    const res = await fetch(`${API_BASE}/jobs/${jobId}/parts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ part_name: name, quantity: qty }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Could not record part");
      return;
    }
    setPartNameByJob((prev) => ({ ...prev, [jobId]: "" }));
    setPartQtyByJob((prev) => ({ ...prev, [jobId]: 1 }));
    setMessage(`Recorded part on Job #${jobId}`);
    await loadJobs(token, page);
  }

  async function handleAdvanceStatus(job: Job, nextStatus: Job["status"]) {
    setMessage("");
    setError("");
    const body: { status: Job["status"]; completion_note?: string } = { status: nextStatus };
    if (nextStatus === "Completed") {
      body.completion_note = completionNoteByJob[job.id] || "";
    }

    const res = await fetch(`${API_BASE}/jobs/${job.id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Status update rejected");
      return;
    }
    setMessage(`Job #${job.id} moved to ${nextStatus}`);
    if (user) await refreshAll(token, user.role);
  }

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
      setPage(1);
      await loadJobs(data.access_token, 1);
      await loadLateAlerts(data.access_token);
      if (data.user.role === "dispatcher") {
        await loadTechnicians(data.access_token);
        await loadDashboard(data.access_token, dashboardDate || undefined);
      }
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
    setTechnicians([]);
    setLateAlerts([]);
    setDashboard(null);
    setEventsByJob({});
    setOpenHistoryJobId(null);
    setSelectedJobIds([]);
    setBulkResults([]);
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
    if (user) await refreshAll(token, user.role);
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
    if (user) await refreshAll(token, user.role);
  }

  async function handleDismissAlert(jobId: number) {
    setMessage("");
    setError("");
    const res = await fetch(`${API_BASE}/alerts/late/${jobId}/dismiss`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.detail || "Could not dismiss alert");
      return;
    }
    setMessage(`Dismissed late alert for Job #${jobId}`);
    await loadLateAlerts(token);
    if (openHistoryJobId === jobId) {
      await fetchJobEvents(jobId);
    }
  }

  async function fetchJobEvents(jobId: number) {
    const res = await fetch(`${API_BASE}/jobs/${jobId}/events`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data: JobEvent[] = await res.json();
      setEventsByJob((prev) => ({ ...prev, [jobId]: data }));
    }
  }

  async function handleToggleHistory(jobId: number) {
    if (openHistoryJobId === jobId) {
      setOpenHistoryJobId(null);
      return;
    }
    setOpenHistoryJobId(jobId);
    await fetchJobEvents(jobId);
  }

  function toggleJobSelection(jobId: number) {
    setSelectedJobIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]
    );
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
  const maxTrend = dashboard
    ? Math.max(1, ...dashboard.completions_last_14_days.map((d) => d.completed_count))
    : 1;

  return (
    <main className="mx-auto max-w-6xl p-6 font-sans">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold">Field Service Dispatch</h1>
          <p className="text-sm text-gray-600">
            Signed in as <strong>{user.name}</strong> ({user.role})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isDispatcher && (
            <>
              <input
                type="date"
                value={dashboardDate}
                onChange={(e) => setDashboardDate(e.target.value)}
                className="rounded border px-2 py-1 text-sm"
                title="Dashboard & Export Date"
              />
              <button
                type="button"
                onClick={handleExportCsv}
                className="rounded border px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
              >
                Export Day CSV
              </button>
            </>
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

      {lateAlerts.length > 0 && (
        <section className="mt-4 rounded border border-red-400 bg-red-50 p-4">
          <h2 className="text-sm font-bold text-red-900">
            Running-Late Alerts ({lateAlerts.length})
          </h2>
          <ul className="mt-2 space-y-2">
            {lateAlerts.map((alert) => (
              <li
                key={alert.job_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-red-200 bg-white px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-red-700">
                    Job #{alert.job_id} — {alert.customer_name}
                  </span>{" "}
                  <span className="text-gray-600">
                    ({alert.status} • {alert.minutes_overdue} mins overdue • due{" "}
                    {alert.scheduled_end.replace("T", " ").slice(0, 16)})
                  </span>
                </div>
                {isDispatcher && (
                  <button
                    type="button"
                    onClick={() => handleDismissAlert(alert.job_id)}
                    className="rounded border border-red-300 px-2.5 py-1 font-medium text-red-700 hover:bg-red-50"
                  >
                    Dismiss Alert
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isDispatcher && dashboard && (
        <section className="mt-6 rounded border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Operations Dashboard ({dashboard.target_date})</h2>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-6">
            {["Unassigned", "Assigned", "En Route", "On Site", "Completed"].map((st) => (
              <div key={st} className="rounded border bg-gray-50 p-3">
                <div className="text-xs text-gray-500">{st}</div>
                <div className="mt-1 text-xl font-bold">{dashboard.status_counts[st] ?? 0}</div>
              </div>
            ))}
            <div className="rounded border border-red-200 bg-red-50 p-3">
              <div className="text-xs text-red-700">Running Late</div>
              <div className="mt-1 text-xl font-bold text-red-800">
                {dashboard.running_late_count}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded border p-3">
              <h3 className="text-xs font-semibold uppercase text-gray-600">
                Technician Workload ({dashboard.target_date})
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs">
                {dashboard.technician_workload.map((tw) => (
                  <li key={tw.technician_id} className="flex justify-between border-b pb-1">
                    <span className="font-medium">{tw.technician_name}</span>
                    <span>
                      {tw.job_count} job(s) • {tw.total_minutes} mins
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded border p-3">
              <h3 className="text-xs font-semibold uppercase text-gray-600">
                Completed Jobs (Last 14 Days)
              </h3>
              <div className="mt-3 flex h-24 items-end gap-1.5">
                {dashboard.completions_last_14_days.map((pt) => {
                  const pct = Math.round((pt.completed_count / maxTrend) * 100);
                  return (
                    <div
                      key={pt.date}
                      className="flex flex-1 flex-col items-center"
                      title={`${pt.date}: ${pt.completed_count} completed`}
                    >
                      <span className="mb-1 text-[10px] text-gray-600">{pt.completed_count}</span>
                      <div
                        className="w-full rounded-t bg-black"
                        style={{ height: `${Math.max(6, pct)}%` }}
                      />
                      <span className="mt-1 text-[9px] text-gray-500">{pt.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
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

      {/* Search, Filter & Sort Toolbar */}
      <section className="mt-6 rounded border bg-gray-50 p-4">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            placeholder="Search customer, address, #ID..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-3 py-1.5 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-2 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="Unassigned">Unassigned</option>
            <option value="Assigned">Assigned</option>
            <option value="En Route">En Route</option>
            <option value="On Site">On Site</option>
            <option value="Completed">Completed</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-2 py-1.5 text-sm"
          >
            <option value="">All Priorities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-2 py-1.5 text-sm"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
          {isDispatcher && (
            <select
              value={techFilter}
              onChange={(e) => {
                setTechFilter(e.target.value);
                setPage(1);
              }}
              className="rounded border bg-white px-2 py-1"
            >
              <option value="">All Technicians</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-2 py-1"
          >
            <option value="scheduled_time">Sort: Scheduled Time</option>
            <option value="priority">Sort: Priority</option>
            <option value="status">Sort: Status</option>
            <option value="created_at">Sort: Created Date</option>
          </select>
          <select
            value={sortDir}
            onChange={(e) => {
              setSortDir(e.target.value);
              setPage(1);
            }}
            className="rounded border bg-white px-2 py-1"
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={lateOnly}
              onChange={(e) => {
                setLateOnly(e.target.checked);
                setPage(1);
              }}
            />
            Running late only
          </label>
          {isDispatcher && (
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => {
                  setIncludeArchived(e.target.checked);
                  setPage(1);
                }}
              />
              Show archived
            </label>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("");
              setPriorityFilter("");
              setTechFilter("");
              setDateFilter("");
              setLateOnly(false);
              setIncludeArchived(false);
              setSortBy("scheduled_time");
              setSortDir("asc");
              setPage(1);
            }}
            className="rounded border bg-white px-2.5 py-1 hover:bg-gray-100"
          >
            Reset Filters
          </button>
        </div>
      </section>

      {/* Bulk Assign Toolbar for Dispatchers */}
      {isDispatcher && (
        <section className="mt-4 rounded border p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedJobIds(
                  selectedJobIds.length === jobs.length ? [] : jobs.map((j) => j.id)
                )
              }
              className="rounded border px-2.5 py-1 font-medium hover:bg-gray-50"
            >
              {selectedJobIds.length === jobs.length && jobs.length > 0
                ? "Unselect All on Page"
                : "Select All on Page"}
            </button>
            <span className="text-gray-600">{selectedJobIds.length} selected</span>
            <select
              value={bulkTechId}
              onChange={(e) => setBulkTechId(Number(e.target.value))}
              className="rounded border px-2 py-1"
            >
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleBulkAssign}
              className="rounded bg-black px-3 py-1 font-medium text-white hover:bg-gray-800"
            >
              Bulk Assign Selected
            </button>
          </div>

          {bulkResults.length > 0 && (
            <ul className="mt-2 space-y-1 border-t pt-2">
              {bulkResults.map((r) => (
                <li
                  key={r.job_id}
                  className={r.status === "assigned" ? "text-green-700" : "text-red-700"}
                >
                  Job #{r.job_id}: [{r.status.toUpperCase()}] {r.detail}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Job List + Pagination */}
      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">
            {isDispatcher ? "Dispatch Queue" : "My Assigned Jobs"} ({totalJobs} total)
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border px-2.5 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border px-2.5 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {jobs.map((job) => (
            <div key={job.id} className="rounded border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {isDispatcher && (
                    <input
                      type="checkbox"
                      checked={selectedJobIds.includes(job.id)}
                      onChange={() => toggleJobSelection(job.id)}
                      className="mt-1"
                    />
                  )}
                  <div>
                    <span className="text-xs font-semibold uppercase text-gray-500">
                      #{job.id} • {job.status} • {job.priority}
                      {job.is_archived ? " • ARCHIVED" : ""}
                      {job.is_running_late ? " • RUNNING LATE" : ""}
                    </span>
                    <h3 className="text-base font-semibold">{job.customer_name}</h3>
                    <p className="text-sm text-gray-600">{job.site_address}</p>
                  </div>
                </div>
                <div className="text-right text-xs text-gray-600">
                  <div>
                    {job.scheduled_date} at {job.start_time.slice(0, 5)}
                  </div>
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

              <div className="mt-2 text-xs text-gray-700">
                <strong>Parts used:</strong>{" "}
                {job.parts_used.length > 0
                  ? job.parts_used
                      .map((p) => `${p.quantity}x ${p.part_name} (${p.recorded_by_name})`)
                      .join(", ")
                  : "None recorded"}
              </div>
              {job.completion_note && (
                <p className="mt-1 text-xs text-gray-700">
                  <strong>Completion note:</strong> {job.completion_note}
                </p>
              )}

              {job.status !== "Completed" && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                  <input
                    type="text"
                    placeholder="Part name"
                    value={partNameByJob[job.id] || ""}
                    onChange={(e) =>
                      setPartNameByJob((prev) => ({ ...prev, [job.id]: e.target.value }))
                    }
                    className="rounded border px-2 py-1 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    value={partQtyByJob[job.id] || 1}
                    onChange={(e) =>
                      setPartQtyByJob((prev) => ({ ...prev, [job.id]: Number(e.target.value) }))
                    }
                    className="w-16 rounded border px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddPart(job.id)}
                    className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-gray-50"
                  >
                    + Add Part
                  </button>

                  {!isDispatcher && job.status === "Assigned" && (
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(job, "En Route")}
                      className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Mark En Route
                    </button>
                  )}
                  {!isDispatcher && job.status === "En Route" && (
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(job, "On Site")}
                      className="rounded bg-amber-600 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      Mark On Site
                    </button>
                  )}
                  {!isDispatcher && job.status === "On Site" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Completion note (required)"
                        value={completionNoteByJob[job.id] || ""}
                        onChange={(e) =>
                          setCompletionNoteByJob((prev) => ({
                            ...prev,
                            [job.id]: e.target.value,
                          }))
                        }
                        className="rounded border px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleAdvanceStatus(job, "Completed")}
                        className="rounded bg-green-700 px-2.5 py-1 text-xs font-medium text-white"
                      >
                        Complete Job
                      </button>
                    </div>
                  )}
                </div>
              )}

              {isDispatcher && job.status !== "Completed" && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={selectedTechByJob[job.id] || technicians[0]?.id || ""}
                    onChange={(e) =>
                      setSelectedTechByJob((prev) => ({
                        ...prev,
                        [job.id]: Number(e.target.value),
                      }))
                    }
                    className="rounded border px-2 py-1 text-xs"
                  >
                    {technicians.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleAssign(job.id)}
                    className="rounded border px-2.5 py-1 text-xs font-medium hover:bg-gray-50"
                  >
                    Assign Tech
                  </button>
                  {job.assigned_technicians.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleUnassign(job.id, t.id)}
                      className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                    >
                      Unassign {t.name.split(" ")[0]}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                {isDispatcher && (
                  <>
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
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleHistory(job.id)}
                  className="rounded border px-3 py-1 text-xs font-medium hover:bg-gray-50"
                >
                  {openHistoryJobId === job.id ? "Hide History" : "View History"}
                </button>
              </div>

              {openHistoryJobId === job.id && (
                <div className="mt-3 rounded border bg-gray-50 p-3 text-xs">
                  <div className="font-semibold text-gray-700">
                    Audit Timeline (Append-Only • Cannot Be Edited or Deleted)
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {(eventsByJob[job.id] || []).map((ev) => (
                      <li key={ev.id} className="border-l-2 border-gray-400 pl-2">
                        <div className="font-medium text-gray-800">
                          [{new Date(ev.created_at).toLocaleString()}] {ev.event_type} — by{" "}
                          {ev.actor_name}
                        </div>
                        {(ev.old_value || ev.new_value) && (
                          <div className="text-gray-600">
                            {ev.old_value ? `${ev.old_value} -> ` : ""}
                            {ev.new_value || ""}
                          </div>
                        )}
                        {ev.note && <div className="text-gray-500">{ev.note}</div>}
                      </li>
                    ))}
                  </ul>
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