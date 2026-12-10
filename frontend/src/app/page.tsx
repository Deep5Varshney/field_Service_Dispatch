"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Role = "dispatcher" | "technician";
type Status = "Unassigned" | "Assigned" | "En Route" | "On Site" | "Completed";
type Priority = "low" | "medium" | "high" | "urgent";
interface Tech { id: number; name: string; email: string }
interface User extends Tech { role: Role }
interface Part { id: number; part_name: string; quantity: number; recorded_by_name: string; recorded_at: string }
interface Job {
  id: number; customer_name: string; site_address: string; description: string; priority: Priority;
  scheduled_date: string; start_time: string; estimated_duration_minutes: number; scheduled_end: string;
  is_running_late: boolean; status: Status; is_archived: boolean; completion_note?: string | null;
  assigned_technicians: Tech[]; parts_used: Part[];
}
interface JobEvent { id: number; actor_name: string; event_type: string; old_value?: string | null; new_value?: string | null; note?: string | null; created_at: string }
interface LateAlert { job_id: number; customer_name: string; status: string; scheduled_end: string; minutes_overdue: number }
interface Dashboard {
  target_date: string; status_counts: Record<string, number>; running_late_count: number;
  technician_workload: { technician_id: number; technician_name: string; job_count: number; total_minutes: number }[];
  completions_last_14_days: { date: string; completed_count: number }[];
}
interface BulkResult { job_id: number; status: string; detail: string }
type Api = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
type Mutate = (job: Job, path: string, method: string, body: unknown, patch: Partial<Job>, done: string) => Promise<boolean>;

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const STATUSES: Status[] = ["Unassigned", "Assigned", "En Route", "On Site", "Completed"];
const PRIORITIES: Priority[] = ["low", "medium", "high", "urgent"];
const NEXT: Partial<Record<Status, [Status, string]>> = {
  Assigned: ["En Route", "Start driving"],
  "En Route": ["On Site", "Arrived on site"],
  "On Site": ["Completed", "Complete job"],
};
const RAIL: Record<Priority, string> = { low: "border-l-slate-300", medium: "border-l-sky-500", high: "border-l-orange-500", urgent: "border-l-red-600" };
const NO_FILTERS = { q: "", status: "", priority: "", technician_id: "", scheduled_date: "", late_only: false, include_archived: false, sort_by: "scheduled_time", sort_dir: "asc" };

const input = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-200";
const btn = "rounded-lg px-3 py-2 text-sm font-semibold transition-colors active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${btn} bg-[#12263a] text-white hover:bg-[#1d3a57]`;
const ghost = `${btn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-100`;
const panel = "rounded-2xl border border-slate-200 bg-white p-4";

// Local date (toISOString() gives the UTC date, which is yesterday early in the morning in India)
const today = () => new Date().toLocaleDateString("en-CA");

async function request(path: string, token: string, method = "GET", body?: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const detail = typeof data.detail === "string" ? data.detail : data.detail?.[0]?.msg;
    throw Object.assign(new Error(detail || `Request failed (${res.status})`), { status: res.status });
  }
  return res;
}
const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export default function HomePage() {
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const token = localStorage.getItem("dispatch_token");
      const user = JSON.parse(localStorage.getItem("dispatch_user") || "null");
      if (token && user) setSession({ token, user });
    } catch {}
    setReady(true);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("dispatch_token");
    localStorage.removeItem("dispatch_user");
    setSession(null);
  }, []);

  if (!ready) return null;
  if (!session) return <Login onLogin={setSession} />;
  return <Board token={session.token} user={session.user} logout={logout} />;
}

function Login({ onLogin }: { onLogin: (s: { token: string; user: User }) => void }) {
  const [email, setEmail] = useState("dispatcher@busy.local");
  const [password, setPassword] = useState("Dispatch123!");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await (await request("/auth/login", "", "POST", { email, password })).json();
      localStorage.setItem("dispatch_token", data.access_token);
      localStorage.setItem("dispatch_user", JSON.stringify(data.user));
      onLogin({ token: data.access_token, user: data.user });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#12263a] p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border-t-8 border-[#ffc933] bg-white p-6 text-slate-900">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Field Service Dispatch</h1>
          <p className="text-sm text-slate-500">Sign in to see today’s jobs.</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={ghost} onClick={() => { setEmail("dispatcher@busy.local"); setPassword("Dispatch123!"); }}>Demo dispatcher</button>
          <button type="button" className={ghost} onClick={() => { setEmail("tech1@busy.local"); setPassword("Tech123!"); }}>Demo technician</button>
        </div>
        <label className="block text-sm font-medium">Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium">Password
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className={`${primary} w-full`}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}

function Board({ token, user, logout }: { token: string; user: User; logout: () => void }) {
  const isDispatcher = user.role === "dispatcher";
  const [filters, setFilters] = useState(NO_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [list, setList] = useState({ items: [] as Job[], total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [techs, setTechs] = useState<Tech[]>([]);
  const [alerts, setAlerts] = useState<LateAlert[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [day, setDay] = useState(today);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, setPending] = useState<number[]>([]);
  const [editing, setEditing] = useState<Job | "new" | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [bulkTech, setBulkTech] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResults, setBulkResults] = useState<BulkResult[]>([]);
  const [history, setHistory] = useState<{ id: number; events: JobEvent[] | null } | null>(null);
  const [version, setVersion] = useState(0); // bump to reload data in the background
  const latest = useRef(0);

  const api = useCallback(async <T,>(path: string, method = "GET", body?: unknown): Promise<T> => {
    try {
      return await (await request(path, token, method, body)).json().catch(() => ({}));
    } catch (e) {
      if ((e as { status?: number }).status === 401) logout();
      throw e;
    }
  }, [token, logout]);

  const fail = useCallback((e: unknown) => setToast({ text: errorText(e), bad: true }), []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  // Search waits until typing pauses
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() === filters.q) return;
      setFilters((f) => ({ ...f, q: search.trim() }));
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search, filters.q]);

  const query = useMemo(() => {
    const p = new URLSearchParams({ page: String(page), page_size: "6" });
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, String(v)));
    return p.toString();
  }, [filters, page]);

  useEffect(() => { setSelected([]); }, [query]);

  useEffect(() => {
    const id = ++latest.current;
    setLoading(true);
    api<typeof list>(`/jobs?${query}`)
      .then((d) => {
        if (id !== latest.current) return; // ignore out-of-date responses
        setList(d);
        if (d.total_pages > 0 && page > d.total_pages) setPage(d.total_pages);
      })
      .catch((e) => id === latest.current && fail(e))
      .finally(() => id === latest.current && setLoading(false));
  }, [api, query, page, version, fail]);

  useEffect(() => {
    let live = true;
    api<LateAlert[]>("/alerts/late").then((d) => live && setAlerts(d)).catch(() => {});
    if (isDispatcher) api<Dashboard>(`/dashboard${day ? `?target_date=${day}` : ""}`).then((d) => live && setDashboard(d)).catch(() => {});
    return () => { live = false; };
  }, [api, isDispatcher, day, version]);

  useEffect(() => {
    if (isDispatcher) api<Tech[]>("/technicians").then(setTechs).catch(fail);
  }, [api, isDispatcher, fail]);

  const historyId = history?.id;
  useEffect(() => {
    if (!historyId) return;
    api<JobEvent[]>(`/jobs/${historyId}/events`)
      .then((events) => setHistory((h) => (h?.id === historyId ? { id: historyId, events } : h)))
      .catch(fail);
  }, [api, historyId, version, fail]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.bad ? 7000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Optimistic update: change the screen first, then confirm with the server
  const mutate: Mutate = useCallback(async (job, path, method, body, patch, done) => {
    const swap = (next: Job) => setList((l) => ({ ...l, items: l.items.map((j) => (j.id === next.id ? next : j)) }));
    swap({ ...job, ...patch });
    setPending((p) => [...p, job.id]);
    try {
      await api(`/jobs/${job.id}${path}`, method, body);
      setToast({ text: done });
      return true;
    } catch (e) {
      swap(job);
      fail(e);
      return false;
    } finally {
      setPending((p) => p.filter((id) => id !== job.id));
      refresh();
    }
  }, [api, fail, refresh]);

  const toggleSelect = useCallback((id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])), []);
  const toggleHistory = useCallback((id: number) => setHistory((h) => (h?.id === id ? null : { id, events: null })), []);

  function update(patch: Partial<typeof NO_FILTERS>) {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  }

  async function bulkAssign() {
    setBulkBusy(true);
    setBulkResults([]);
    try {
      const d = await api<{ technician_name: string; assigned_count: number; failed_count: number; results?: BulkResult[] }>(
        "/jobs/bulk-assign", "POST", { job_ids: selected, technician_id: bulkTech || techs[0]?.id });
      setToast({ text: `${d.technician_name}: ${d.assigned_count} assigned, ${d.failed_count} skipped` });
      setBulkResults(d.results || []);
      setSelected([]);
      refresh();
    } catch (e) { fail(e); }
    setBulkBusy(false);
  }

  async function dismiss(id: number) {
    const before = alerts;
    setAlerts((a) => a.filter((x) => x.job_id !== id));
    try { await api(`/alerts/late/${id}/dismiss`, "POST"); refresh(); }
    catch (e) { setAlerts(before); fail(e); }
  }

  async function exportCsv() {
    const date = day || today();
    try {
      const blob = await (await request(`/jobs/export.csv?scheduled_date=${date}`, token)).blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `schedule-${date}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e) { fail(e); }
  }

  const maxDone = Math.max(1, ...(dashboard?.completions_last_14_days.map((d) => d.completed_count) ?? []));
  const select = (key: keyof typeof NO_FILTERS, label: string, options: [string, string][]) => (
    <select aria-label={label} className={input} value={String(filters[key])} onChange={(e) => update({ [key]: e.target.value })}>
      {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b-4 border-[#ffc933] bg-[#12263a] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Field Service Dispatch</h1>
            <p className="text-sm text-slate-300">{user.name}, {user.role}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {isDispatcher && (
              <>
                <input type="date" aria-label="Dashboard and export date" value={day} onChange={(e) => setDay(e.target.value)} className={`${input} !w-auto`} />
                <button className={ghost} onClick={exportCsv}>Export CSV</button>
                <button className={`${btn} bg-[#ffc933] text-[#12263a] hover:bg-[#ffd761]`} onClick={() => setEditing("new")}>New job</button>
              </>
            )}
            <button className={ghost} onClick={logout}>Sign out</button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 p-4">
        {alerts.length > 0 && (
          <section className="rounded-2xl border border-red-300 bg-red-50 p-4">
            <h2 className="font-bold text-red-900">{alerts.length} running late</h2>
            <ul className="mt-2 max-h-48 space-y-2 overflow-auto">
              {alerts.map((a) => (
                <li key={a.job_id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm">
                  <span><b>#{a.job_id} {a.customer_name}</b>: {a.minutes_overdue} min overdue ({a.status}, due {a.scheduled_end.replace("T", " ").slice(0, 16)})</span>
                  {isDispatcher && <button className={ghost} onClick={() => dismiss(a.job_id)}>Dismiss</button>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {isDispatcher && dashboard && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              {[...STATUSES, "Running late"].map((s) => {
                const late = s === "Running late";
                return (
                  <button key={s} onClick={() => update(late ? { late_only: true } : { status: s, scheduled_date: day })}
                    className={`rounded-xl border p-3 text-left hover:border-sky-600 ${late ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-white"}`}>
                    <span className="block text-2xl font-extrabold tabular-nums">{late ? dashboard.running_late_count : dashboard.status_counts[s] ?? 0}</span>
                    <span className="text-sm">{s}</span>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className={panel}>
                <h2 className="font-bold">Technician workload, {dashboard.target_date}</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {dashboard.technician_workload.map((t) => (
                    <li key={t.technician_id} className="flex justify-between border-b border-slate-100 py-1">
                      <span>{t.technician_name}</span><span className="tabular-nums text-slate-500">{t.job_count} jobs, {t.total_minutes} min</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className={panel}>
                <h2 className="font-bold">Completed in the last 14 days</h2>
                <div className="mt-3 flex h-32 gap-1">
                  {dashboard.completions_last_14_days.map((p) => (
                    <div key={p.date} title={`${p.date}: ${p.completed_count}`} className="flex flex-1 flex-col items-center justify-end text-[10px] text-slate-500">
                      {p.completed_count}
                      <div className="w-full rounded-t bg-[#12263a]" style={{ height: `${Math.max(3, (p.completed_count / maxDone) * 75)}%` }} />
                      {p.date.slice(8)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        <section className={`${panel} grid gap-2 sm:grid-cols-4`}>
          <input aria-label="Search" placeholder="Search customer, address or #ID" value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
          {select("status", "Status", [["", "All statuses"], ...STATUSES.map((s): [string, string] => [s, s])])}
          {select("priority", "Priority", [["", "All priorities"], ...PRIORITIES.map((p): [string, string] => [p, `${p} priority`])])}
          <input type="date" aria-label="Scheduled date" value={filters.scheduled_date} onChange={(e) => update({ scheduled_date: e.target.value })} className={input} />
          {isDispatcher && select("technician_id", "Technician", [["", "All technicians"], ...techs.map((t): [string, string] => [String(t.id), t.name])])}
          {select("sort_by", "Sort by", [["scheduled_time", "Sort by schedule"], ["priority", "Sort by priority"], ["status", "Sort by status"], ["created_at", "Sort by created date"]])}
          {select("sort_dir", "Sort direction", [["asc", "Ascending"], ["desc", "Descending"]])}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label><input type="checkbox" checked={filters.late_only} onChange={(e) => update({ late_only: e.target.checked })} /> Late only</label>
            {isDispatcher && <label><input type="checkbox" checked={filters.include_archived} onChange={(e) => update({ include_archived: e.target.checked })} /> Archived</label>}
            <button className="font-semibold text-sky-700 underline" onClick={() => { setSearch(""); update(NO_FILTERS); }}>Reset</button>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">{isDispatcher ? "Dispatch queue" : "My jobs"} ({list.total}) {loading && <span className="text-sm font-normal text-slate-500">Updating…</span>}</h2>
          <div className="flex items-center gap-2 text-sm">
            <button className={ghost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {Math.max(1, list.total_pages)}</span>
            <button className={ghost} disabled={page >= list.total_pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>

        {isDispatcher && (
          <section className={`${panel} flex flex-wrap items-center gap-2 text-sm`}>
            <button className={ghost} onClick={() => setSelected(selected.length === list.items.length ? [] : list.items.map((j) => j.id))}>
              {list.items.length > 0 && selected.length === list.items.length ? "Unselect all" : "Select all"}
            </button>
            <span>{selected.length} selected</span>
            <select aria-label="Technician for bulk assign" className={`${input} !w-auto`} value={bulkTech || techs[0]?.id || ""} onChange={(e) => setBulkTech(Number(e.target.value))}>
              {techs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button className={primary} disabled={!selected.length || !techs.length || bulkBusy} onClick={bulkAssign}>{bulkBusy ? "Assigning…" : "Assign selected"}</button>
            {bulkResults.length > 0 && (
              <ul className="w-full">
                {bulkResults.map((r) => <li key={r.job_id} className={r.status === "assigned" ? "text-green-700" : "text-red-700"}>Job #{r.job_id} {r.status}: {r.detail}</li>)}
              </ul>
            )}
          </section>
        )}

        <div className="grid items-start gap-3 lg:grid-cols-2">
          {list.items.map((job) => (
            <JobCard key={job.id} job={job} techs={techs} isDispatcher={isDispatcher} busy={pending.includes(job.id)}
              selected={selected.includes(job.id)} history={history?.id === job.id ? history : null}
              api={api} mutate={mutate} onSelect={toggleSelect} onHistory={toggleHistory} onEdit={setEditing} refresh={refresh} fail={fail} />
          ))}
        </div>
        {!loading && !list.items.length && <p className={`${panel} text-center text-slate-500`}>No jobs match. Reset the filters to see more.</p>}
      </main>

      {editing && (
        <JobForm job={editing === "new" ? null : editing} api={api} onClose={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); setToast({ text }); refresh(); }} />
      )}
      {toast && (
        <div role="status" className={`fixed bottom-4 left-4 right-4 z-30 mx-auto max-w-md rounded-xl p-3 text-sm font-medium text-white shadow-lg ${toast.bad ? "bg-red-700" : "bg-green-800"}`}>{toast.text}</div>
      )}
    </div>
  );
}

interface CardProps {
  job: Job; techs: Tech[]; isDispatcher: boolean; busy: boolean; selected: boolean;
  history: { events: JobEvent[] | null } | null; api: Api; mutate: Mutate;
  onSelect: (id: number) => void; onHistory: (id: number) => void; onEdit: (job: Job) => void;
  refresh: () => void; fail: (e: unknown) => void;
}

// Memoized, with its own input state, so typing in one card doesn't re-render the others
const JobCard = memo(function JobCard({ job, techs, isDispatcher, busy, selected, history, api, mutate, onSelect, onHistory, onEdit, refresh, fail }: CardProps) {
  const [techId, setTechId] = useState(0);
  const [part, setPart] = useState("");
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const step = STATUSES.indexOf(job.status);
  const next = NEXT[job.status];
  const open = job.status !== "Completed";

  async function addPart(e: React.FormEvent) {
    e.preventDefault();
    if (!part.trim()) return;
    setAdding(true);
    try {
      await api(`/jobs/${job.id}/parts`, "POST", { part_name: part.trim(), quantity: qty });
      setPart("");
      setQty(1);
      refresh();
    } catch (err) { fail(err); }
    setAdding(false);
  }

  function assign() {
    const tech = techs.find((t) => t.id === (techId || techs[0]?.id));
    if (!tech) return;
    const others = job.assigned_technicians.filter((t) => t.id !== tech.id);
    mutate(job, "/assignments", "POST", { technician_id: tech.id }, { assigned_technicians: [...others, tech] }, `Assigned ${tech.name} to #${job.id}`);
  }

  return (
    <article className={`${panel} space-y-3 border-l-8 ${RAIL[job.priority]} ${job.is_archived ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3">
        {isDispatcher && <input type="checkbox" aria-label={`Select job ${job.id}`} checked={selected} onChange={() => onSelect(job.id)} className="mt-1.5 h-4 w-4" />}
        <div className="min-w-0 flex-1">
          <h3 className="font-bold">{job.customer_name} <span className="font-normal text-slate-400">#{job.id}</span></h3>
          <p className="text-sm text-slate-500">{job.site_address}</p>
          <p className="text-sm font-medium">{job.scheduled_date}, {job.start_time.slice(0, 5)} ({job.estimated_duration_minutes} min), {job.priority} priority</p>
        </div>
        {job.is_running_late && <span className="rounded-full bg-red-100 px-2 py-1 text-xs font-bold text-red-700">Late</span>}
        {job.is_archived && <span className="rounded-full bg-slate-200 px-2 py-1 text-xs font-bold">Archived</span>}
      </div>

      <div>
        <div className="flex gap-1">
          {STATUSES.slice(1).map((s, i) => <div key={s} className={`h-1.5 flex-1 rounded-full ${i < step ? (open ? "bg-[#ffc933]" : "bg-green-600") : "bg-slate-200"}`} />)}
        </div>
        <p className="mt-1 text-xs font-semibold">{job.status}{busy && ", saving…"}</p>
      </div>

      <p className="text-sm">{job.description}</p>
      <p className="text-sm text-slate-600"><b>Parts:</b> {job.parts_used.map((p) => `${p.quantity}× ${p.part_name} (${p.recorded_by_name})`).join(", ") || "None recorded"}</p>
      {job.completion_note && <p className="rounded-lg bg-green-50 p-2 text-sm"><b>Completion note:</b> {job.completion_note}</p>}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <b>Technicians:</b>
        {!job.assigned_technicians.length && <span className="text-slate-500">None</span>}
        {job.assigned_technicians.map((t) => (
          <span key={t.id} className="rounded-full bg-slate-100 px-3 py-1">
            {t.name}
            {isDispatcher && open && (
              <button disabled={busy} aria-label={`Unassign ${t.name}`} className="ml-2 font-bold text-red-600"
                onClick={() => mutate(job, `/assignments/${t.id}`, "DELETE", undefined, { assigned_technicians: job.assigned_technicians.filter((x) => x.id !== t.id) }, `Removed ${t.name} from #${job.id}`)}>×</button>
            )}
          </span>
        ))}
      </div>

      {isDispatcher && open && (
        <div className="flex gap-2">
          <select aria-label="Technician" className={input} value={techId || techs[0]?.id || ""} onChange={(e) => setTechId(Number(e.target.value))}>
            {techs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className={`${primary} shrink-0`} disabled={busy || !techs.length} onClick={assign}>Assign</button>
        </div>
      )}

      {open && (
        <form onSubmit={addPart} className="flex gap-2">
          <input aria-label="Part name" placeholder="Part name" value={part} onChange={(e) => setPart(e.target.value)} className={input} />
          <input aria-label="Quantity" type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className={`${input} !w-20`} />
          <button className={`${ghost} shrink-0`} disabled={adding || !part.trim()}>{adding ? "Adding…" : "Add part"}</button>
        </form>
      )}

      {!isDispatcher && next && (
        <div className="space-y-2">
          {next[0] === "Completed" && <input aria-label="Completion note" placeholder="Completion note (required)" value={note} onChange={(e) => setNote(e.target.value)} className={input} />}
          <button className={`${primary} w-full`} disabled={busy || (next[0] === "Completed" && !note.trim())}
            onClick={() => {
              const extra = next[0] === "Completed" ? { completion_note: note.trim() } : {};
              mutate(job, "/status", "POST", { status: next[0], ...extra }, { status: next[0], ...extra }, `#${job.id} is now ${next[0]}`);
            }}>{next[1]}</button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {isDispatcher && (
          <>
            <button className={ghost} onClick={() => onEdit(job)}>Edit</button>
            <button className={ghost} disabled={busy}
              onClick={() => mutate(job, job.is_archived ? "/restore" : "/archive", "POST", undefined, { is_archived: !job.is_archived }, `#${job.id} ${job.is_archived ? "restored" : "archived"}`)}>
              {job.is_archived ? "Restore" : "Archive"}
            </button>
          </>
        )}
        <button className={ghost} onClick={() => onHistory(job.id)}>{history ? "Hide history" : "View history"}</button>
      </div>

      {history && (
        <div className="rounded-lg bg-slate-50 p-3 text-xs">
          <p className="font-semibold">Audit timeline (cannot be edited or deleted)</p>
          {!history.events && <p className="mt-2">Loading…</p>}
          <ul className="mt-2 space-y-2">
            {history.events?.map((ev) => (
              <li key={ev.id} className="border-l-2 border-slate-300 pl-2">
                <p className="font-medium">{ev.event_type} by {ev.actor_name}, {new Date(ev.created_at).toLocaleString()}</p>
                {(ev.old_value || ev.new_value) && <p>{ev.old_value ? `${ev.old_value} → ` : ""}{ev.new_value}</p>}
                {ev.note && <p className="text-slate-500">{ev.note}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
});

function JobForm({ job, api, onClose, onSaved }: { job: Job | null; api: Api; onClose: () => void; onSaved: (text: string) => void }) {
  const [form, setForm] = useState(() => ({
    customer_name: job?.customer_name ?? "",
    site_address: job?.site_address ?? "",
    description: job?.description ?? "",
    priority: job?.priority ?? "medium",
    scheduled_date: job?.scheduled_date ?? today(),
    start_time: job?.start_time.slice(0, 5) ?? "10:00",
    estimated_duration_minutes: job?.estimated_duration_minutes ?? 60,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(job ? `/jobs/${job.id}` : "/jobs", job ? "PATCH" : "POST", { ...form, start_time: `${form.start_time.slice(0, 5)}:00` });
      onSaved(job ? `Saved job #${job.id}` : "Created job");
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const field = (key: keyof typeof form, label: string, type = "text", extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-sm font-medium">{label}
      <input required type={type} value={form[key]} className={input} {...extra}
        onChange={(e) => setForm((f) => ({ ...f, [key]: type === "number" ? Number(e.target.value) : e.target.value }))} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/50" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <form onSubmit={save} role="dialog" aria-modal="true" className="h-full w-full max-w-md space-y-3 overflow-auto bg-white p-5">
        <h2 className="text-xl font-bold">{job ? `Edit job #${job.id}` : "New job"}</h2>
        {field("customer_name", "Customer name", "text", { autoFocus: true })}
        {field("site_address", "Site address")}
        <label className="block text-sm font-medium">Priority
          <select className={input} value={form.priority} onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as Priority }))}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        {field("scheduled_date", "Date", "date")}
        {field("start_time", "Start time", "time")}
        {field("estimated_duration_minutes", "Duration (minutes)", "number", { min: 15, step: 15 })}
        <label className="block text-sm font-medium">Work description
          <textarea required rows={4} className={input} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button className={primary} disabled={busy}>{busy ? "Saving…" : job ? "Save changes" : "Create job"}</button>
          <button type="button" className={ghost} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}