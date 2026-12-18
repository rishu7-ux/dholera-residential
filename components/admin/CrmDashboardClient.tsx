"use client";

import BrokerManagement from "../brokers/BrokerManagement";
import RecycleBin from "../brokers/RecycleBin";
import RecycleBinNav from "./RecycleBinNav";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  LuActivity,
  LuArrowRight,
  LuBuilding2,
  LuCalendarDays,
  LuChartColumn,
  LuChartPie,
  LuChevronLeft,
  LuChevronRight,
  LuDownload,
  LuFilter,
  LuLayoutDashboard,
  LuLogOut,
  LuMail,
  LuMenu,
  LuPencil,
  LuPlus,
  LuSearch,
  LuTarget,
  LuTrash2,
  LuUsers,
  LuUserRound,
  LuX,
} from "react-icons/lu";
import type { IconType } from "react-icons";
import type { ReportPeriod } from "../../lib/crm/report-core";
import { crmKpiCollectionURL, leadRowsForKpi, type LeadKpiView } from "../../lib/crm/dashboard-kpi";
import { endCrmSession, isCurrentCrmSession } from "../../lib/crm/dashboard-session";
import { CrmReportRequestError, readCrmDashboardReport, subscribeCrmDashboardRefresh } from "../../lib/crm/dashboard-refresh";
import ManualLeadForm from "./ManualLeadForm";
import { LeadHistoryDrawer, RecentLeadUpdates, ist } from "./CrmActivityViews";
import "./crm-dashboard.css";

type Role = "super-admin" | "team-leader" | "salesperson";
type Person = { id: string; name: string; active: boolean };
type Count = { label: string; count: number };
type Summary = {
  total: number;
  converted: number;
  conversionRate: number;
  statuses: Count[];
  priorities: Count[];
  sources: Count[];
  salespeople: Count[];
  dailyTrend: { date: string; count: number }[];
  followUps: {
    upcoming: number;
    overdue: number;
    unscheduled: number;
    closed: number;
  };
};
type Report = {
  period: ReportPeriod;
  window: { label: string };
  summary: Summary;
  table: { headers: string[]; rows: string[][] };
};
type Filters = {
  period: ReportPeriod;
  from: string;
  to: string;
  status: string;
  source: string;
  salesperson: string;
  priority: string;
};
type Props = {
  brokerManagementEnabled?: boolean;
  brokerLeadCreationEnabled?: boolean;
  officeId: string;
  teamId: string;
  userId: string;
  officeCode: string;
  officeName: string;
  role: Role;
  name: string;
  roster: Person[];
  contactCount: number;
};
type Performance = { person: Person; report: Report };

const nav: { label: string; href: string; icon: IconType; roles: Role[] }[] = [
  {
    label: "Dashboard",
    href: "/admin/crm-dashboard",
    icon: LuLayoutDashboard,
    roles: ["super-admin", "team-leader", "salesperson"],
  },
  {
    label: "CRM Overview",
    href: "#crm-overview",
    icon: LuChartPie,
    roles: ["super-admin", "team-leader", "salesperson"],
  },
  {
    label: "Enquiries",
    href: "/admin/collections/central-leads?where%5BleadType%5D%5Bequals%5D=enquiry",
    icon: LuMail,
    roles: ["super-admin", "team-leader", "salesperson"],
  },
  {
    label: "Contact Messages",
    href: "/admin/collections/central-leads?where%5BleadType%5D%5Bequals%5D=contact",
    icon: LuActivity,
    roles: ["super-admin", "team-leader", "salesperson"],
  },
  {
    label: "Leads",
    href: "/admin/collections/central-leads",
    icon: LuTarget,
    roles: ["super-admin", "team-leader", "salesperson"],
  },
  {
    label: "Salespeople",
    href: "/admin/collections/users",
    icon: LuUsers,
    roles: ["super-admin", "team-leader"],
  },
  {
    label: "Teams",
    href: "/admin/collections/crm-teams",
    icon: LuUsers,
    roles: ["super-admin", "team-leader"],
  },
  {
    label: "CRM Offices",
    href: "/admin/collections/crm-offices",
    icon: LuBuilding2,
    roles: ["super-admin", "team-leader"],
  },
  {
    label: "Reports",
    href: "#crm-reports",
    icon: LuChartColumn,
    roles: ["super-admin", "team-leader"],
  },
];
const statusLabels: Record<string, string> = {
  new: "New",
  contacted: "Contacted",
  "follow-up": "Follow-up",
  qualified: "Qualified",
  converted: "Converted",
  lost: "Lost",
};
const kpiViewLabels: Record<LeadKpiView, string> = {
  total: "Total leads",
  today: "Today's leads",
  new: "New leads",
  converted: "Converted leads",
  pending: "Pending follow-ups",
  overdue: "Overdue follow-ups",
  conversion: "Converted leads behind the conversion rate",
  hot: "Hot leads", warm: "Warm leads", cold: "Cold leads", junk: "Junk Leads",
  "eoi-done": "EOI Done", "booking-done": "Booking Done", unclassified: "Unclassified leads",
};
const chartColors = [
  "#ff6b00",
  "#ff9a4d",
  "#ffbd82",
  "#2563eb",
  "#14b8a6",
  "#94a3b8",
];
const initialFilters: Filters = {
  period: "monthly",
  from: "",
  to: "",
  status: "",
  source: "",
  salesperson: "",
  priority: "",
};

function reportURL(
  filters: Filters,
  officeCode: string,
  format: "json" | "csv" | "xlsx" | "pdf" = "json",
) {
  const query = new URLSearchParams({
    office: officeCode,
    period: filters.period,
    report: "overview",
    format,
  });
  if (filters.period === "custom") {
    query.set("from", filters.from);
    query.set("to", filters.to);
  }
  if (filters.status) query.set("status", filters.status);
  if (filters.source) query.set("source", filters.source);
  if (filters.salesperson) query.set("salesperson", filters.salesperson);
  if (filters.priority) query.set("priority", filters.priority);
  return `/api/crm/reports?${query.toString()}`;
}

async function getReport(
  filters: Filters,
  officeCode: string,
  signal: AbortSignal,
): Promise<Report> {
  return readCrmDashboardReport<Report>(reportURL(filters, officeCode), signal);
}

function formatDate(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(date)
    : "—";
}
function todayIST() {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
}
function pct(value: number) {
  return `${value.toFixed(1).replace(/\.0$/, "")}%`;
}
function statusCount(summary: Summary, status: string) {
  return summary.statuses.find((row) => row.label === status)?.count || 0;
}

export default function CrmDashboardClient({
  brokerManagementEnabled = false,
  brokerLeadCreationEnabled = false,
  officeId,
  teamId,
  userId,
  officeCode,
  officeName,
  role,
  name,
  roster,
}: Props) {
  const [draft, setDraft] = useState<Filters>(()=>officeCode==="individual"?{...initialFilters,salesperson:userId}:initialFilters);
  const [filters, setFilters] = useState<Filters>(()=>officeCode==="individual"?{...initialFilters,salesperson:userId}:initialFilters);
  const [report, setReport] = useState<Report | null>(null);
  const [todayReport, setTodayReport] = useState<Report | null>(null);
  const [reportAsOf, setReportAsOf] = useState(0);
  const [performance, setPerformance] = useState<Performance[]>([]);
  const [performanceError, setPerformanceError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [backlogMessage, setBacklogMessage] = useState("");
  const [assigningBacklog, setAssigningBacklog] = useState(false);
  const [staffUserId, setStaffUserId] = useState("");
  const [manualSetupURL, setManualSetupURL] = useState("");
  const [brokerView, setBrokerView] = useState<string | null>(null);
  const [brokerTarget, setBrokerTarget] = useState<HTMLElement | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [page, setPage] = useState(1);
  const [kpiView, setKpiView] = useState<LeadKpiView | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [priorityError, setPriorityError] = useState("");
  const [savingPriority, setSavingPriority] = useState("");
  const [historyLeadId, setHistoryLeadId] = useState<string | null>(null);
  const [historyResult, setHistoryResult] = useState<{ key: string; counts: Record<string, { count: number; lastAt: string | null }> } | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshError, setRefreshError] = useState("");
  const reportRequestPending = useRef(false);
  const successfulReportScope = useRef("");
  function refreshLeadRows() {
    setLoading(true);
    setFilters((current) => ({ ...current }));
  }

  async function changePriority(leadId: string, priority: string) {
    setSavingPriority(leadId);
    setPriorityError("");
    try {
      const response = await fetch(`/api/central-leads/${encodeURIComponent(leadId)}`, {
        method: "PATCH", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ priority }),
      });
      if (!response.ok) throw new Error("Lead Priority could not be updated for this lead.");
      refreshLeadRows();
    } catch (cause) {
      setPriorityError(cause instanceof Error ? cause.message : "Lead Priority could not be updated.");
    } finally { setSavingPriority(""); }
  }

  useEffect(() => {
    const controller = new AbortController();
    reportRequestPending.current = true;
    const requestScope = JSON.stringify([filters, role, officeCode, userId]);
    const dailyFilters: Filters = { ...initialFilters, period: "daily",...(officeCode==="individual"?{salesperson:userId}:{}) };
    Promise.all([
      getReport(filters, officeCode, controller.signal),
      getReport(dailyFilters, officeCode, controller.signal),
      role === "team-leader"
        ? Promise.allSettled(
            roster.map(async (person) => ({
              person,
              report: await getReport(
                { ...filters, salesperson: person.id },
                officeCode,
                controller.signal,
              ),
            })),
          )
        : Promise.resolve([]),
    ])
      .then(([main, daily, rows]) => {
        if (controller.signal.aborted) return;
        // A note may have opened while the read was in flight. Defer applying
        // this snapshot so a changed filter result cannot remove its draft row.
        if (successfulReportScope.current === requestScope && document.querySelector('.crm-note--editing')) return;
        setReport(main);
        setTodayReport(daily);
        setReportAsOf(Date.now());
        successfulReportScope.current = requestScope;
        setError("");
        setRefreshError("");
        if (role === "team-leader") {
          const results = rows as PromiseSettledResult<Performance>[];
          setPerformance(
            results
              .filter(
                (row): row is PromiseFulfilledResult<Performance> =>
                  row.status === "fulfilled",
              )
              .map((row) => row.value),
          );
          setPerformanceError(results.some((row) => row.status === "rejected"));
        }
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          if (cause instanceof CrmReportRequestError && [401, 403].includes(cause.status)) {
            successfulReportScope.current = "";
            setReport(null);
            setTodayReport(null);
            setRefreshError("");
            setError(cause.message);
          } else if (successfulReportScope.current === requestScope) {
            setRefreshError("Lead data could not refresh. Showing the last loaded values; refresh will retry automatically.");
          } else {
            setError(cause instanceof Error ? cause.message : "The CRM report could not load.");
          }
          setLoading(false);
        }
      })
      .finally(() => { if (!controller.signal.aborted) reportRequestPending.current = false; });
    return () => { controller.abort(); reportRequestPending.current = false; };
  }, [filters, role, roster, officeCode, userId, refreshVersion]);

  useEffect(() => subscribeCrmDashboardRefresh(window, document,
    () => setRefreshVersion((current) => current + 1),
    () => !reportRequestPending.current && !savingPriority && !loggingOut && brokerView === null && !addLeadOpen &&
      !document.querySelector('.crm-note--editing, .crm-shell--session-hidden'),
  ), [savingPriority, loggingOut, brokerView, addLeadOpen]);

  // A history restoration must recheck Payload auth before exposing cached CRM data.
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".crm-shell");
    const onPageHide = () => shell?.classList.add("crm-shell--session-hidden");
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      void fetch("/api/users/me", { credentials: "same-origin", cache: "no-store" })
        .then(async (response) => {
          const result = response.ok ? await response.json() as { user?: { id?: string | number } | null } : null;
          if (!isCurrentCrmSession(result, userId)) {
            window.location.replace("/admin/login");
            return;
          }
          shell?.classList.remove("crm-shell--session-hidden");
        })
        .catch(() => window.location.replace("/admin/login"));
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [userId]);

  const rows = useMemo(() => {
    const source = leadRowsForKpi(
      (kpiView === "today" ? todayReport : report)?.table.rows || [],
      kpiView,
      reportAsOf,
    );
    const term = search.trim().toLocaleLowerCase();
    const matched = term
      ? source.filter((row) =>
          row.some((cell) => cell.toLocaleLowerCase().includes(term)),
        )
      : [...source];
    if (sort === "oldest") matched.reverse();
    if (sort === "name")
      matched.sort((a, b) => (a[1] || "").localeCompare(b[1] || ""));
    return matched;
  }, [report, todayReport, reportAsOf, kpiView, search, sort]);
  const pageCount = Math.max(1, Math.ceil(rows.length / 8));
  const visibleRows = rows.slice((page - 1) * 8, page * 8);
  const visibleIds = visibleRows.map((row) => row[0]).join(",");
  const historyKey = `${visibleIds}:${reportAsOf}`;
  const historyCountsReady = !visibleIds || historyResult?.key === historyKey;
  const historyCounts = historyCountsReady ? historyResult?.counts || {} : {};
  useEffect(() => {
    if (!visibleIds) return;
    const controller = new AbortController();
    void fetch(`/api/crm/activity-history?mode=counts&ids=${encodeURIComponent(visibleIds)}`, {
      credentials: "same-origin", cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("History counts unavailable");
      return response.json() as Promise<{ counts: Record<string, { count: number; lastAt: string | null }> }>;
    }).then((result) => { if (!controller.signal.aborted) setHistoryResult({ key: historyKey, counts: result.counts }); }).catch(() => {});
    return () => controller.abort();
  }, [historyKey, visibleIds]);
  const title = "Sales Performance Overview";
  const subtitle = "Track leads, monitor team performance, and drive business growth.";
  const scope = { role, officeId, teamId, userId };
  const salespeopleURL = crmKpiCollectionURL("salespeople", scope);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      draft.period === "custom" &&
      (!draft.from || !draft.to || draft.from > draft.to)
    )
      return;
    setPage(1);
    setKpiView(null);
    setLoading(true);
    setError("");
    setPerformanceError(false);
    setFilters({ ...draft, ...(officeCode === "individual" ? { salesperson: userId } : {}) });
  }

  function openLeadKpi(view: LeadKpiView) {
    if (["hot", "warm", "cold", "junk", "eoi-done", "booking-done", "unclassified"].includes(view) && filters.priority) {
      setDraft((current) => ({ ...current, priority: "" }));
      setFilters((current) => ({ ...current, priority: "" }));
    }
    setKpiView(view);
    setSearch("");
    setPage(1);
  }

  async function logOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await endCrmSession(fetch);
      window.location.replace("/admin/login");
    } catch {
      setLogoutError("Logout could not be completed. Please try again.");
      setLoggingOut(false);
    }
  }

  async function assignBacklog() {
    if (!window.confirm(`Assign up to 20 oldest unassigned ${officeName} leads to active salespeople?`)) return;
    setAssigningBacklog(true);
    setBacklogMessage("");
    try {
      const response = await fetch("/api/crm/assign-backlog", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ limit: 20, office: officeCode }),
      });
      if (!response.ok) throw new Error("Assignment was not completed. Check staff eligibility and try again.");
      const result = await response.json() as { assigned: number; remaining: number };
      setBacklogMessage(`Assigned ${result.assigned} leads. ${result.remaining} remain unassigned.`);
      setFilters({ ...filters });
    } catch (cause) {
      setBacklogMessage(cause instanceof Error ? cause.message : "Assignment failed.");
    } finally {
      setAssigningBacklog(false);
    }
  }

  async function createManualSetupLink() {
    const id = staffUserId.trim();
    if (!id || !window.confirm("Identity verified in person? Generate a one-use staff setup link for this existing user ID?")) return;
    setManualSetupURL("");
    setBacklogMessage("");
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(id)}/invite-manual`, {
        method: "POST", credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Staff setup link could not be generated.");
      const result = await response.json() as { resetURL: string };
      setManualSetupURL(result.resetURL);
      setTimeout(() => setManualSetupURL(""), 120_000);
    } catch (cause) {
      setBacklogMessage(cause instanceof Error ? cause.message : "Staff setup failed.");
    }
  }

  return (
    <div className={`crm-shell${brokerView !== null ? " crm-shell--broker" : ""}${collapsed ? " crm-shell--collapsed" : ""}`}>
      {drawer && (
        <button
          className="crm-backdrop"
          aria-label="Close navigation"
          onClick={() => { setDrawer(false); setBrokerView(null); }}
        />
      )}
      <aside
        className={`crm-sidebar${drawer ? " crm-sidebar--open" : ""}`}
        aria-label="CRM navigation"
      >
        <div className="crm-brand">
          <Image
            className="crm-brand__logo"
            src="/images/omana-projects-crm-logo.jpeg"
            alt="Omana Projects logo"
            width={54}
            height={56}
          />
          <div className="crm-brand__text">
            <strong>OMANA PROJECTS</strong>
            <small>SALES CRM</small>
          </div>
          <button
            className="crm-icon-button crm-sidebar__close"
            type="button"
            aria-label="Close navigation"
            onClick={() => { setDrawer(false); setBrokerView(null); }}
          >
            <LuX />
          </button>
        </div>
        <div className="crm-sidebar__caption">WORKSPACE</div>
        <nav className="crm-nav">
          {nav
            .filter((item) => item.roles.includes(role))
            .map((item) => (
              <Fragment key={item.label}>
              <Link
                href={item.label === "Dashboard" ? officeCode==="individual"?`/admin/crm-dashboard?scope=individual${role==="super-admin"?`&person=${encodeURIComponent(userId)}`:""}`:`/admin/crm-dashboard?office=${officeCode}`
                  : item.href.startsWith("/admin/collections/central-leads")
                    ? officeCode==="individual"?`${item.href}${item.href.includes("?") ? "&" : "?"}where%5BassignedSalesperson%5D%5Bequals%5D=${encodeURIComponent(userId)}`:`${item.href}${item.href.includes("?") ? "&" : "?"}where%5Boffice%5D%5Bequals%5D=${encodeURIComponent(officeId)}`
                    : item.href}
                className={`crm-nav__link${item.label === "Dashboard" && brokerView === null ? " crm-nav__link--active" : ""}`}
                title={collapsed ? item.label : undefined}
                onClick={() => { setDrawer(false); setBrokerView(null); }}
              >
                <item.icon aria-hidden="true" />
                <span>{item.label}</span>
                {item.label === "Dashboard" && brokerView === null && (
                  <span className="crm-nav__active-dot" />
                )}
              </Link>
              {item.label === "Leads" && (
                <button type="button" className="crm-nav__link" title={collapsed ? "Add Lead" : undefined}
                  aria-label="Add Lead"
                  onClick={() => { setDrawer(false); setAddLeadOpen(true); }}>
                  <LuPlus aria-hidden="true" /><span>Add Lead</span>
                </button>
              )}
              {item.label === "Reports" && <RecycleBinNav role={role} active={brokerView === 'recycle-bin'} collapsed={collapsed} onClick={() => {setBrokerView('recycle-bin');setDrawer(false);}} />}
              </Fragment>
            ))}
          {brokerManagementEnabled && <BrokerManagement role={role} currentOffice={officeId} officeName={officeName} target={brokerTarget} activeView={brokerView} onNavigate={(view) => { setBrokerView(view); setDrawer(false); }} />}
        </nav>
        <div className="crm-sidebar__bottom">
          <div className="crm-sidebar__scope">
            <LuBuilding2 aria-hidden="true" />
            <div>
              <strong>{officeName}{officeCode === "individual" ? " CRM" : " office"}</strong>
              <span>Role-scoped access</span>
            </div>
          </div>
          <button
            type="button"
            className="crm-sidebar__collapse"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <LuChevronLeft aria-hidden="true" />
            <span>Collapse menu</span>
          </button>
        </div>
      </aside>
      {addLeadOpen && <ManualLeadForm brokerEnabled={brokerLeadCreationEnabled} onClose={() => setAddLeadOpen(false)} role={role} currentOfficeId={officeCode === "individual" ? "individual" : officeId} />}
      <div className="crm-main">
        <header className="crm-topbar">
          <div className="crm-topbar__left">
            <button
              type="button"
              className="crm-icon-button crm-mobile-menu"
              aria-label="Open navigation"
              onClick={() => setDrawer(true)}
            >
              <LuMenu />
            </button>
            <div className="crm-topbar__breadcrumb">
              Workspace <LuChevronRight aria-hidden="true" />{" "}
              <strong>{brokerView === null ? "Dashboard" : brokerView === "recycle-bin" ? "Recycle Bin" : "Broker Management"}</strong>
            </div>
          </div>
          <div className="crm-topbar__actions">
            <div className="crm-topbar__user">
              <div className="crm-topbar__avatar">
                <LuUserRound aria-hidden="true" />
              </div>
              <div>
                <strong>{name}</strong>
                <span>
                  {role === "super-admin"
                    ? "Master Admin"
                    : role === "team-leader"
                      ? "Team Leader"
                      : "Salesperson"}
                </span>
              </div>
            </div>
            {role !== "super-admin" && (
              <button className="crm-topbar__logout" type="button" onClick={logOut} disabled={loggingOut}>
                <LuLogOut aria-hidden="true" /> {loggingOut ? "Logging out…" : "Logout"}
              </button>
            )}
          </div>
        </header>
        {logoutError && <p className="crm-logout-error" role="alert">{logoutError}</p>}
        <main ref={setBrokerTarget} className="crm-content broker-workspace" id="crm-broker-workspace" hidden={brokerView === null}>
          {brokerView === 'recycle-bin' && role === 'super-admin' && <><div className="crm-page-heading"><div><div className="crm-eyebrow"><span />SUPER ADMIN</div><h1>Recycle Bin</h1><p>Review and restore deleted brokers and leads.</p></div></div><RecycleBin /></>}
        </main>
        <main className="crm-content" id="crm-overview" hidden={brokerView !== null}>
          <div className="crm-page-heading">
            <div>
              <div className="crm-eyebrow">
                <span /> {officeName.toUpperCase()} • OMANA PROJECTS
              </div>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
            <div className="crm-page-heading__badge">
              <LuCalendarDays aria-hidden="true" />{" "}
              {report?.window.label || "Selected period"}
            </div>
          </div>

          {role === "super-admin" && (
            <div>
              <button type="button" className="crm-button crm-button--secondary"
                disabled={assigningBacklog} onClick={assignBacklog}>
                {assigningBacklog ? "Assigning…" : "Assign unassigned leads (up to 20)"}
              </button>
              {backlogMessage && <p role="status">{backlogMessage}</p>}
              <div>
                <label htmlFor="crm-staff-user-id">Existing staff user ID</label>
                <input id="crm-staff-user-id" value={staffUserId} autoComplete="off"
                  onChange={(event) => setStaffUserId(event.target.value)} />
                <button type="button" className="crm-button crm-button--secondary"
                  onClick={createManualSetupLink}>Generate private setup link</button>
                {manualSetupURL && (
                  <p role="status">Hand this one-use link directly to the verified staff member within 30 minutes. Do not send it in chat or ordinary email.
                    <input aria-label="Private one-use setup link" readOnly autoComplete="off" value={manualSetupURL} />
                  </p>
                )}
              </div>
            </div>
          )}

          <form
            className="crm-filters"
            onSubmit={applyFilters}
            aria-label="Dashboard filters"
          >
            <div className="crm-filters__title">
              <LuFilter aria-hidden="true" />
              <span>Filters</span>
            </div>
            <label>
              Period
              <select
                value={draft.period}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    period: event.target.value as ReportPeriod,
                  })
                }
              >
                <option value="daily">Today</option>
                <option value="weekly">This week</option>
                <option value="monthly">This month</option>
                <option value="custom">Custom dates</option>
                <option value="all">All dates</option>
              </select>
            </label>
            {draft.period === "custom" && (
              <>
                <label>
                  From
                  <input
                    type="date"
                    required
                    value={draft.from}
                    onChange={(event) =>
                      setDraft({ ...draft, from: event.target.value })
                    }
                  />
                </label>
                <label>
                  To
                  <input
                    type="date"
                    required
                    min={draft.from || undefined}
                    value={draft.to}
                    onChange={(event) =>
                      setDraft({ ...draft, to: event.target.value })
                    }
                  />
                </label>
              </>
            )}
            <label>
              Status
              <select
                value={draft.status}
                onChange={(event) =>
                  setDraft({ ...draft, status: event.target.value })
                }
              >
                <option value="">All statuses</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Lead Priority
              <select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value })}>
                <option value="">All priorities</option>
                <option value="hot">Hot</option><option value="warm">Warm</option>
                <option value="cold">Cold</option><option value="junk">Junk</option>
                <option value="eoi-done">EOI Done</option><option value="booking-done">Booking Done</option>
              </select>
            </label>
            <label>
              Source
              <input
                value={draft.source}
                list="crm-source-suggestions"
                maxLength={100}
                placeholder="All sources"
                onChange={(event) =>
                  setDraft({ ...draft, source: event.target.value })
                }
              />
            </label>
            <datalist id="crm-source-suggestions">
              {report?.summary.sources.map((source) => (
                <option value={source.label} key={source.label} />
              ))}
            </datalist>
            {role !== "salesperson" && officeCode !== "individual" && (
              <label>
                Salesperson
                <select
                  value={draft.salesperson}
                  onChange={(event) =>
                    setDraft({ ...draft, salesperson: event.target.value })
                  }
                >
                  <option value="">All salespeople</option>
                  {roster.map((person) => (
                    <option value={person.id} key={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button type="submit" className="crm-button crm-button--primary">
              Apply filters <LuArrowRight aria-hidden="true" />
            </button>
          </form>

          {refreshError && <p className="crm-manual-error" role="status">{refreshError}</p>}
          {loading ? (
            <DashboardSkeleton />
          ) : error ? (
            <div className="crm-state crm-state--error" role="alert">
              <strong>Dashboard unavailable</strong>
              <p>{error}</p>
              <button
                type="button"
                className="crm-button crm-button--secondary"
                onClick={() => {
                  setLoading(true);
                  setError("");
                  setFilters({ ...filters });
                }}
              >
                Try again
              </button>
            </div>
          ) : report ? (
            <>
              <div className="crm-section-title">
                <div>
                  <span className="crm-section-title__eyebrow">
                    AT A GLANCE
                  </span>
                  <h2>
                    {role === "team-leader"
                      ? "Your team pipeline"
                      : role === "salesperson"
                        ? "Your pipeline"
                        : "Business overview"}
                  </h2>
                </div>
                <span>
                  Selected period: {report.window.label}. Exceptions are
                  labeled.
                </span>
              </div>
              <div className="crm-kpi-grid">
                <Kpi
                  icon={LuTarget}
                  label={
                    role === "salesperson"
                      ? "My assigned leads"
                      : role === "team-leader"
                        ? "Team leads"
                        : "Total leads"
                  }
                  value={report.summary.total}
                  note="Selected period"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("total")}
                />
                <Kpi
                  icon={LuCalendarDays}
                  label="Today's leads"
                  value={todayReport?.summary.total ?? "—"}
                  note={todayIST()}
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("today")}
                />
                <Kpi
                  icon={LuActivity}
                  label="New leads"
                  value={statusCount(report.summary, "new")}
                  note="Awaiting first contact"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("new")}
                />
                {(["hot", "warm", "cold", "junk", "eoi-done", "booking-done"] as const).map((priority) => (
                  <Kpi key={priority} icon={priority === "junk" ? LuTrash2 : LuTarget}
                    label={priority === "junk" ? "Junk Leads" : priority === "eoi-done" ? "EOI Done" : priority === "booking-done" ? "Booking Done" : `${priority[0].toUpperCase()}${priority.slice(1)} leads`}
                    value={report.summary.priorities.find((item) => item.label === priority)?.count || 0}
                    note="Lead Priority" tone={priority}
                    href="#crm-leads-section" onClick={() => openLeadKpi(priority)} />
                ))}
                <Kpi
                  icon={LuTarget}
                  label="Converted leads"
                  value={report.summary.converted}
                  note="Status: converted"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("converted")}
                />
                <Kpi
                  icon={LuCalendarDays}
                  label="Pending follow-ups"
                  value={report.summary.followUps.upcoming}
                  note="Scheduled, not overdue"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("pending")}
                />
                <Kpi
                  icon={LuCalendarDays}
                  label="Overdue follow-ups"
                  value={report.summary.followUps.overdue}
                  note="Requires attention"
                  tone="urgent"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("overdue")}
                />
                {salespeopleURL && (
                  <Kpi
                    icon={LuUsers}
                    label="Active salespeople"
                    value={roster.filter((person) => person.active).length}
                    note={`${officeName} office roster`}
                    href={salespeopleURL}
                  />
                )}
                <Kpi
                  icon={LuChartPie}
                  label="Conversion rate"
                  value={pct(report.summary.conversionRate)}
                  note="Converted ÷ total leads"
                  href="#crm-leads-section"
                  onClick={() => openLeadKpi("conversion")}
                />
              </div>

              <div className="crm-section-title">
                <div>
                  <span className="crm-section-title__eyebrow">
                    PERFORMANCE
                  </span>
                  <h2>Pipeline analytics</h2>
                </div>
                <span>Based on authorized CRM records</span>
              </div>
              <div className="crm-chart-grid">
                <Donut
                  title="Lead status distribution"
                  subtitle="How leads move through the pipeline"
                  data={report.summary.statuses.map((item) => ({
                    ...item,
                    label: statusLabels[item.label] || item.label,
                  }))}
                />
                {role !== "salesperson" && (
                  <BarChart
                    title={
                      role === "team-leader"
                        ? "Salesperson assignments"
                        : "Leads by salesperson"
                    }
                    subtitle="Assigned leads in selected period"
                    data={report.summary.salespeople.slice(0, 10)}
                  />
                )}
                <Donut
                  title="Lead sources"
                  subtitle="Where enquiries originate"
                  data={report.summary.sources.slice(0, 6)}
                />
                <TrendChart
                  title={
                    role === "salesperson"
                      ? "My monthly lead trend"
                      : "Monthly lead trend"
                  }
                  subtitle="Lead creation by calendar month (IST)"
                  data={report.summary.dailyTrend}
                />
                <Donut
                  title="Follow-up progress"
                  subtitle="Open, overdue and closed"
                  data={[
                    {
                      label: "Upcoming",
                      count: report.summary.followUps.upcoming,
                    },
                    {
                      label: "Overdue",
                      count: report.summary.followUps.overdue,
                    },
                    {
                      label: "Unscheduled",
                      count: report.summary.followUps.unscheduled,
                    },
                    { label: "Closed", count: report.summary.followUps.closed },
                  ]}
                />
                <div className="crm-chart-card crm-conversion">
                  <ChartHeading
                    title="Conversion performance"
                    subtitle="Converted leads as a share of all leads"
                  />
                  <div className="crm-conversion__rate">
                    {pct(report.summary.conversionRate)}
                  </div>
                  <div className="crm-conversion__track">
                    <span
                      style={{
                        width: `${Math.min(100, Math.max(0, report.summary.conversionRate))}%`,
                      }}
                    />
                  </div>
                  <p>
                    {report.summary.converted.toLocaleString("en-IN")} converted
                    from {report.summary.total.toLocaleString("en-IN")} leads
                  </p>
                </div>
              </div>

              {role === "team-leader" && (
                <section
                  className="crm-team-section"
                  aria-labelledby="crm-team-heading"
                >
                  <div className="crm-section-title">
                    <div>
                      <span className="crm-section-title__eyebrow">
                        TEAM INSIGHTS
                      </span>
                      <h2 id="crm-team-heading">Salesperson performance</h2>
                    </div>
                    <span>{officeName} office roster</span>
                  </div>
                  <BarChart
                    title="Assigned and converted"
                    subtitle="Individual performance in selected period"
                    data={performance.map(
                      ({ person, report: personReport }) => ({
                        id: person.id,
                        label: person.name,
                        count: personReport.summary.total,
                        secondary: personReport.summary.converted,
                      }),
                    )}
                    secondaryLabel="Converted"
                  />
                  {performanceError && (
                    <p className="crm-inline-warning" role="status">
                      Some salesperson reports could not load. Incomplete rows
                      are omitted.
                    </p>
                  )}
                  <div className="crm-table-card">
                    <div className="crm-table-card__head">
                      <div>
                        <h3>Team performance report</h3>
                        <p>
                          New, converted and follow-up figures use the same
                          report period.
                        </p>
                      </div>
                    </div>
                    <div className="crm-table-scroll">
                      <table className="crm-table">
                        <thead>
                          <tr>
                            <th>Salesperson</th>
                            <th>Assigned</th>
                            <th>New</th>
                            <th>Hot</th>
                            <th>Warm</th>
                            <th>Cold</th>
                            <th>Converted</th>
                            <th>Pending</th>
                            <th>Overdue</th>
                            <th>Conversion</th>
                          </tr>
                        </thead>
                        <tbody>
                          {performance.map(
                            ({ person, report: personReport }) => (
                              <tr key={person.id}>
                                <td>
                                  <strong>{person.name}</strong>
                                </td>
                                <td>{personReport.summary.total}</td>
                                <td>
                                  {statusCount(personReport.summary, "new")}
                                </td>
                                <td title="No hot classification in the CRM schema">
                                  —
                                </td>
                                <td title="No warm classification in the CRM schema">
                                  —
                                </td>
                                <td title="No cold classification in the CRM schema">
                                  —
                                </td>
                                <td>{personReport.summary.converted}</td>
                                <td>
                                  {personReport.summary.followUps.upcoming}
                                </td>
                                <td>
                                  {personReport.summary.followUps.overdue}
                                </td>
                                <td>
                                  {pct(personReport.summary.conversionRate)}
                                </td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    </div>
                    <p className="crm-table-card__footnote">
                      Hot, warm and cold are unavailable because the current
                      lead schema does not classify leads that way. Pending
                      means scheduled and not overdue.
                    </p>
                  </div>
                </section>
              )}

              <section
                className="crm-leads-section"
                id="crm-leads-section"
                aria-labelledby="crm-leads-heading"
              >
                <div className="crm-section-title">
                  <div>
                    <span className="crm-section-title__eyebrow">
                      LATEST ACTIVITY
                    </span>
                    <h2 id="crm-leads-heading">
                      {role === "salesperson" ? "My leads" : "Recent leads"}
                    </h2>
                  </div>
                  <Link
                    href={officeCode === "individual" ? `/admin/collections/central-leads?where%5BassignedSalesperson%5D%5Bequals%5D=${encodeURIComponent(userId)}` : `/admin/collections/central-leads?where%5Boffice%5D%5Bequals%5D=${encodeURIComponent(officeId)}`}
                    className="crm-text-link"
                  >
                    Open lead workspace <LuArrowRight aria-hidden="true" />
                  </Link>
                </div>
                {kpiView && (
                  <div className="crm-kpi-selection" role="status">
                    <span>Showing {kpiViewLabels[kpiView]} · {kpiView === "today" ? todayReport?.window.label : report.window.label}</span>
                    <button type="button" onClick={() => { setKpiView(null); setPage(1); }}>Clear KPI filter</button>
                  </div>
                )}
                <div className="crm-table-card">
                  {priorityError && <p className="crm-manual-error" role="alert">{priorityError}</p>}
                  <div className="crm-table-card__head">
                    <label className="crm-search">
                      <LuSearch aria-hidden="true" />
                      <span className="crm-visually-hidden">
                        Search visible leads
                      </span>
                      <input
                        value={search}
                        onChange={(event) => {
                          setSearch(event.target.value);
                          setPage(1);
                        }}
                        placeholder="Search visible leads"
                      />
                    </label>
                    <label className="crm-sort">
                      Sort{" "}
                      <select
                        value={sort}
                        onChange={(event) => {
                          setSort(event.target.value as typeof sort);
                          setPage(1);
                        }}
                      >
                        <option value="newest">Newest first</option>
                        <option value="oldest">Oldest first</option>
                        <option value="name">Name A–Z</option>
                      </select>
                    </label>
                  </div>
                  <div className="crm-table-scroll">
                    <table className="crm-table">
                      <thead>
                        <tr>
                          <th>Created</th>
                          <th>Customer</th>
                          <th>Contact</th>
                          <th>Project</th>
                          <th>Source</th>
                          <th>Status</th>
                          <th>Notes</th>
                          <th>Assigned to</th>
                          <th>Last Updated</th>
                          <th>History</th>
                          <th>Follow-up</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map((row) => (
                          <tr key={row[0]}>
                            <td>{formatDate(row[9])}</td>
                            <td>
                              <strong>{row[1] || "—"}</strong>
                            </td>
                            <td>
                              <span>{row[2] || "—"}</span>
                              <small>{row[3] || ""}</small>
                            </td>
                            <td>{row[5] || row[4] || "—"}</td>
                            <td>{row[6] || "—"}</td>
                            <td><select className={`crm-priority crm-priority--${row[13] || "unclassified"}`}
                              aria-label={`Lead Priority for ${row[1] || "lead"}`} value={row[13] || "unclassified"}
                              disabled={savingPriority === row[0]}
                              onChange={(event) => void changePriority(row[0], event.target.value)}>
                              <option value="hot">Hot</option><option value="warm">Warm</option>
                              <option value="cold">Cold</option><option value="junk">Junk</option>
                              <option value="eoi-done">EOI Done</option><option value="booking-done">Booking Done</option>
                              <option value="unclassified" disabled>Select Status</option>
                            </select></td>
                            <td><NoteCell leadId={row[0]} note={row[11] || ""} onSaved={refreshLeadRows} /></td>
                            <td>{row[8] || "Unassigned"}</td>
                            <td>{historyCountsReady ? ist(historyCounts[row[0]]?.lastAt) : "—"}</td>
                            <td><button type="button" className="crm-history-link crm-history-link--count" onClick={() => setHistoryLeadId(row[0])}>
                              <LuActivity aria-hidden="true" /> {historyCountsReady ? `${historyCounts[row[0]]?.count ?? 0} ${(historyCounts[row[0]]?.count ?? 0) === 1 ? "update" : "updates"}` : "History"}
                            </button></td>
                            <td>{formatDate(row[10])}</td>
                            <td>
                              <Link
                                className="crm-table__action"
                                href={`/admin/collections/central-leads/${encodeURIComponent(row[0])}`}
                              >
                                View <LuArrowRight aria-hidden="true" />
                              </Link>
                              {role === "super-admin" && <button type="button" className="crm-table__action" onClick={async () => {
                                const reason=window.prompt('Reason for moving this lead to Recycle Bin (at least 10 characters)');
                                if(!reason)return;
                                try{const response=await fetch('/api/crm/recycle-bin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tab:'leads',action:'delete',id:row[0],reason})});const data=await response.json();if(!response.ok)throw Error(data.error||'Recycle failed');await refreshLeadRows();}catch(error){setPriorityError(error instanceof Error?error.message:'Recycle failed');}
                              }}>Move to Recycle Bin</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {visibleRows.length === 0 && (
                      <div className="crm-empty">
                        <LuSearch aria-hidden="true" />
                        <strong>No leads match these filters</strong>
                        <p>Try another date range, status or search.</p>
                      </div>
                    )}
                  </div>
                  <div className="crm-table-card__footer">
                    <span>
                      {rows.length
                        ? `${(page - 1) * 8 + 1}–${Math.min(page * 8, rows.length)}`
                        : "0"}{" "}
                      of {rows.length}
                    </span>
                    <div>
                      <button
                        type="button"
                        aria-label="Previous page"
                        disabled={page <= 1}
                        onClick={() => setPage(page - 1)}
                      >
                        <LuChevronLeft />
                      </button>
                      <span>
                        Page {page} of {pageCount}
                      </span>
                      <button
                        type="button"
                        aria-label="Next page"
                        disabled={page >= pageCount}
                        onClick={() => setPage(page + 1)}
                      >
                        <LuChevronRight />
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {(role !== "salesperson" || officeCode === "individual") && <RecentLeadUpdates key={`${officeCode}:${userId}`} officeCode={officeCode} role={role} personId={officeCode === "individual" ? userId : undefined} refreshVersion={reportAsOf} onViewHistory={setHistoryLeadId} />}

              {role !== "salesperson" && <section
                className="crm-reports"
                id="crm-reports"
                aria-labelledby="crm-reports-heading"
              >
                <div className="crm-section-title">
                  <div>
                    <span className="crm-section-title__eyebrow">EXPORTS</span>
                    <h2 id="crm-reports-heading">Reports</h2>
                  </div>
                  <span>Daily, weekly, monthly and custom dates</span>
                </div>
                <div className="crm-reports__card">
                  <div>
                    <h3>Download the current report</h3>
                    <p>
                      Exports use the applied date, status, source and
                      salesperson filters. Search and table sort apply to this
                      page only.
                    </p>
                  </div>
                  <div className="crm-reports__actions">
                    <a
                      className="crm-button crm-button--secondary"
                      href={reportURL(filters, officeCode, "csv")}
                    >
                      <LuDownload aria-hidden="true" /> CSV
                    </a>
                    <a
                      className="crm-button crm-button--secondary"
                      href={reportURL(filters, officeCode, "xlsx")}
                    >
                      <LuDownload aria-hidden="true" /> Excel
                    </a>
                    <a
                      className="crm-button crm-button--secondary"
                      href={reportURL(filters, officeCode, "pdf")}
                    >
                      <LuDownload aria-hidden="true" /> PDF
                    </a>
                  </div>
                </div>
              </section>}
            </>
          ) : null}
        </main>
      </div>
      {historyLeadId && <LeadHistoryDrawer key={historyLeadId} leadId={historyLeadId} refreshVersion={reportAsOf} onClose={() => setHistoryLeadId(null)} />}
    </div>
  );
}

function NoteCell({ leadId, note, onSaved }: { leadId: string; note: string; onSaved: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(note);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    if (draft === note) { setEditing(false); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/central-leads/${encodeURIComponent(leadId)}`, {
        method: "PATCH", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes: draft }),
      });
      if (!response.ok) throw new Error("Notes could not be saved for this lead.");
      setEditing(false);
      setExpanded(false);
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Notes could not be saved.");
    } finally { setSaving(false); }
  }

  if (editing) return <div className="crm-note crm-note--editing">
    <label className="crm-visually-hidden" htmlFor={`crm-note-${leadId}`}>Edit notes</label>
    <textarea id={`crm-note-${leadId}`} value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} disabled={saving} />
    {error && <span className="crm-note__error" role="alert">{error}</span>}
    <div className="crm-note__actions">
      <button type="button" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
      <button type="button" onClick={() => { setDraft(note); setError(""); setEditing(false); }} disabled={saving}>Cancel</button>
    </div>
  </div>;

  const preview = note.slice(0, 100).replace(/\s+\S*$/, "") || note.slice(0, 100);
  return <div className="crm-note crm-note--display">
    <div className="crm-note__content">
      {note ? <span>{note.length <= 100 || expanded ? note : `${preview}…`}</span> : <span className="crm-note__empty">No notes</span>}
      <button type="button" className="crm-note__edit" aria-label={note ? "Edit notes" : "Add notes"}
        title={note ? "Edit notes" : "Add notes"} onClick={() => { setDraft(note); setError(""); setEditing(true); }}><LuPencil aria-hidden="true" /></button>
    </div>
    {note.length > 100 && <button type="button" className="crm-note__toggle" onClick={() => setExpanded(!expanded)}
      aria-expanded={expanded}>{expanded ? "Read less" : "Read more"}</button>}
  </div>;
}

function Kpi({
  icon: Icon,
  label,
  value,
  note,
  tone,
  href,
  onClick,
}: {
  icon: IconType;
  label: string;
  value: string | number;
  note: string;
  tone?: "urgent" | "hot" | "warm" | "cold" | "junk" | "eoi-done" | "booking-done";
  href: string;
  onClick?: () => void;
}) {
  return (
    <Link href={href} onClick={onClick} className={`crm-kpi${tone ? ` crm-kpi--${tone}` : ""}`} aria-label={`Open ${label}`}>
      <div className="crm-kpi__top">
        <span>{label}</span>
        <div className="crm-kpi__icon">
          <Icon aria-hidden="true" />
        </div>
      </div>
      <strong>
        {typeof value === "number" ? value.toLocaleString("en-IN") : value}
      </strong>
      <small>{note}</small>
    </Link>
  );
}
function ChartHeading({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="crm-chart-card__head">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
      <LuChartColumn aria-hidden="true" />
    </div>
  );
}
function Donut({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle: string;
  data: Count[];
}) {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  const nonzero = data.filter((item) => item.count > 0);
  const stops = nonzero.map((item, index) => {
    const start =
      (nonzero
        .slice(0, index)
        .reduce((sum, previous) => sum + previous.count, 0) /
        total) *
      100;
    const end = start + (item.count / total) * 100;
    return `${chartColors[index % chartColors.length]} ${start}% ${end}%`;
  });
  return (
    <div className="crm-chart-card">
      <ChartHeading title={title} subtitle={subtitle} />
      {total ? (
        <div className="crm-donut-layout">
          <div
            className="crm-donut"
            style={{ background: `conic-gradient(${stops.join(", ")})` }}
            role="img"
            aria-label={data
              .map((item) => `${item.label}: ${item.count}`)
              .join(", ")}
          >
            <div>
              <strong>{total.toLocaleString("en-IN")}</strong>
              <span>Total</span>
            </div>
          </div>
          <ul className="crm-legend">
            {data
              .filter((item) => item.count > 0)
              .map((item, index) => (
                <li key={item.label}>
                  <span
                    className="crm-legend__dot"
                    style={{
                      background: chartColors[index % chartColors.length],
                    }}
                  />
                  <span>{item.label}</span>
                  <strong>{item.count}</strong>
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <EmptyChart />
      )}
    </div>
  );
}
function BarChart({
  title,
  subtitle,
  data,
  secondaryLabel,
}: {
  title: string;
  subtitle: string;
  data: (Count & { id?: string; secondary?: number })[];
  secondaryLabel?: string;
}) {
  const max = Math.max(1, ...data.map((item) => item.count));
  return (
    <div className="crm-chart-card">
      <ChartHeading title={title} subtitle={subtitle} />
      {data.length ? (
        <div
          className="crm-bars"
          role="img"
          aria-label={data
            .map(
              (item) =>
                `${item.label}: ${item.count}${item.secondary == null ? "" : `, converted: ${item.secondary}`}`,
            )
            .join("; ")}
        >
          {data.map((item) => (
            <div className="crm-bars__row" key={item.id || item.label}>
              <span title={item.label}>{item.label}</span>
              <div
                className={`crm-bars__track${item.secondary != null ? " crm-bars__track--grouped" : ""}`}
              >
                <span style={{ width: `${(item.count / max) * 100}%` }} />
                {item.secondary != null && (
                  <span
                    className="crm-bars__secondary"
                    style={{ width: `${(item.secondary / max) * 100}%` }}
                  />
                )}
              </div>
              <strong>
                {item.count}
                {item.secondary != null ? ` / ${item.secondary}` : ""}
              </strong>
            </div>
          ))}
          {secondaryLabel && (
            <p className="crm-chart-note">
              Orange: assigned · Blue: {secondaryLabel.toLowerCase()}
            </p>
          )}
        </div>
      ) : (
        <EmptyChart />
      )}
    </div>
  );
}
function TrendChart({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle: string;
  data: { date: string; count: number }[];
}) {
  if (!data.length)
    return (
      <div className="crm-chart-card">
        <ChartHeading title={title} subtitle={subtitle} />
        <EmptyChart />
      </div>
    );
  const months = [...new Set(data.map((item) => item.date.slice(0, 7)))].map(
    (month) => ({
      month,
      count: data
        .filter((item) => item.date.startsWith(month))
        .reduce((sum, item) => sum + item.count, 0),
    }),
  );
  if (months.length === 1) {
    const monthLabel = new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }).format(new Date(`${months[0].month}-01T00:00:00.000Z`));
    return (
      <div className="crm-chart-card">
        <ChartHeading title={title} subtitle={subtitle} />
        <div
          className="crm-trend-single"
          role="img"
          aria-label={`${monthLabel}: ${months[0].count} leads`}
        >
          <strong>{months[0].count.toLocaleString("en-IN")}</strong>
          <span>leads in {monthLabel}</span>
          <small>Only one month is included in this period</small>
        </div>
      </div>
    );
  }
  const max = Math.max(1, ...months.map((item) => item.count));
  const coordinates = months.map((item, index) => ({
    x: (index / (months.length - 1)) * 100,
    y: 88 - (item.count / max) * 70,
  }));
  const points = coordinates.map((item) => `${item.x},${item.y}`).join(" ");
  return (
    <div className="crm-chart-card">
      <ChartHeading title={title} subtitle={subtitle} />
      <div
        className="crm-trend"
        role="img"
        aria-label={months
          .map((item) => `${item.month}: ${item.count}`)
          .join("; ")}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            x1="0"
            x2="100"
            y1="88"
            y2="88"
            stroke="#e9edf3"
            strokeWidth="0.6"
          />
          <line
            x1="0"
            x2="100"
            y1="53"
            y2="53"
            stroke="#e9edf3"
            strokeWidth="0.4"
          />
          <polygon points={`0,88 ${points} 100,88`} fill="#fff0e5" />
          <polyline
            points={points}
            fill="none"
            stroke="#ff6b00"
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="crm-trend__axis">
          <span>{months[0].month}</span>
          <span>{months[months.length - 1].month}</span>
        </div>
      </div>
    </div>
  );
}
function EmptyChart() {
  return (
    <div className="crm-chart-empty">
      <LuChartPie aria-hidden="true" />
      <span>No data in this period</span>
    </div>
  );
}
function DashboardSkeleton() {
  return (
    <div aria-label="Loading CRM dashboard" role="status">
      <div className="crm-skeleton crm-skeleton--heading" />
      <div className="crm-kpi-grid">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="crm-skeleton crm-skeleton--kpi" />
        ))}
      </div>
      <div className="crm-chart-grid">
        <div className="crm-skeleton crm-skeleton--chart" />
        <div className="crm-skeleton crm-skeleton--chart" />
      </div>
    </div>
  );
}
