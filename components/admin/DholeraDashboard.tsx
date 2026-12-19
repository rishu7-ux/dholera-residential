import type { WidgetServerProps } from "payload";
import Link from "next/link";
import {LuUsersRound,LuCalendarDays,LuInbox,LuMessagesSquare,LuArrowUpRight,LuActivity} from "react-icons/lu";
import PremiumAdminChrome from "./PremiumAdminChrome";
import "./premium-admin-dashboard.css";
import { isSuperAdmin } from "../../lib/crm/access";

/* =========================================================
   TYPES
========================================================= */

type Enquiry = {
  id: string;
  name?: string | null;
  phone?: string | null;
  property?: string | null;
  status?: string | null;
  createdAt?: string | null;
};

type ContactMessage = {
  id: string;
  name?: string | null;
  phone?: string | null;
  budget?: string | null;
  status?: string | null;
  createdAt?: string | null;
};

/* =========================================================
   DASHBOARD
========================================================= */

export default async function DholeraDashboard({
  req,
}: WidgetServerProps) {
  const { payload } = req;
  if (!isSuperAdmin(req.user as { role?: "super-admin" | "team-leader" | "salesperson" } | null)) {
    return <div className="dholera-dashboard"><h2>Sales CRM</h2><Link href="/admin/crm-dashboard">Open your assigned office dashboard</Link></div>;
  }

  /* =========================================================
     TODAY RANGE
  ========================================================= */

  const now = new Date();

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  );

  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999
  );

  /* =========================================================
     LOAD DATA DIRECTLY FROM PAYLOAD / MONGODB
  ========================================================= */

  const [
    totalLeadsResult,
    todayLeadsResult,
    newLeadsResult,
    contactMessagesResult,
    recentEnquiriesResult,
    recentContactsResult,
  ] = await Promise.all([
    /* TOTAL ENQUIRIES */

    payload.count({
      collection: "enquiries",
    }),

    /* TODAY ENQUIRIES */

    payload.count({
      collection: "enquiries",

      where: {
        createdAt: {
          greater_than_equal:
            startOfToday.toISOString(),

          less_than_equal:
            endOfToday.toISOString(),
        },
      },
    }),

    /* NEW ENQUIRIES */

    payload.count({
      collection: "enquiries",

      where: {
        status: {
          equals: "new",
        },
      },
    }),

    /* TOTAL CONTACT MESSAGES */

    payload.count({
      collection: "contact-messages",
    }),

    /* RECENT ENQUIRIES */

    payload.find({
      collection: "enquiries",
      limit: 5,
      sort: "-createdAt",
    }),

    /* RECENT CONTACT MESSAGES */

    payload.find({
      collection: "contact-messages",
      limit: 5,
      sort: "-createdAt",
    }),

  ]);

  /* =========================================================
     COUNTS
  ========================================================= */

  const totalLeads =
    totalLeadsResult.totalDocs || 0;

  const todayLeads =
    todayLeadsResult.totalDocs || 0;

  const newLeads =
    newLeadsResult.totalDocs || 0;

  const contactMessages =
    contactMessagesResult.totalDocs || 0;

  const totalActivity =
    totalLeads + contactMessages;

  /* =========================================================
     DOCUMENTS
  ========================================================= */

  const recentEnquiries =
    recentEnquiriesResult.docs as Enquiry[];

  const recentContacts =
    recentContactsResult.docs as ContactMessage[];

  /* =========================================================
     DATE FORMAT
  ========================================================= */

  const formatDate = (
    date?: string | null
  ) => {
    if (!date) {
      return "-";
    }

    return new Date(date).toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }
    );
  };

  /* =========================================================
     UI
  ========================================================= */

  return (
    <div className="dholera-dashboard omana-admin-overview">
      <PremiumAdminChrome name={String((req.user as {name?:string})?.name||'Account')} role={req.user?.role==='super-admin'?'Super Admin':req.user?.role==='team-leader'?'Team Leader':req.user?.role==='salesperson'?'Salesperson':'Administrator'}/>
      {/* =====================================================
          HERO
      ===================================================== */}

      <section className="dholera-dashboard__hero">
        <div className="dholera-dashboard__hero-content">
          <div>
            <p className="dholera-dashboard__eyebrow">
              DHOLERA ADMIN · OMANA PROJECTS
            </p>

            <h1>
              Dashboard Overview
            </h1>

            <span>
              Manage enquiries, contact messages
              and website activity from one place.
            </span>
          </div>

          <div className="dholera-dashboard__hero-total">
            <LuActivity aria-hidden="true"/>
            <span>
              Total Activity
            </span>

            <strong>
              {totalActivity}
            </strong>
          </div>
        </div>
      </section>

      {/* =====================================================
          STATS
      ===================================================== */}

      <section className="dholera-stats-grid">
        <StatCard
          icon={<LuUsersRound aria-hidden="true"/>}
          title="Total Leads"
          value={totalLeads}
          subtitle="All property enquiries"
          href="/admin/collections/enquiries"
        />

        <StatCard
          icon={<LuCalendarDays aria-hidden="true"/>}
          title="Today's Leads"
          value={todayLeads}
          subtitle="Leads received today"
          href="/admin/collections/enquiries"
        />

        <StatCard
          icon={<LuInbox aria-hidden="true"/>}
          title="New Leads"
          value={newLeads}
          subtitle="Waiting for follow-up"
          href="/admin/collections/enquiries"
        />

        <StatCard
          icon={<LuMessagesSquare aria-hidden="true"/>}
          title="Contact Messages"
          value={contactMessages}
          subtitle="Contact form submissions"
          href="/admin/collections/contact-messages"
        />
      </section>

      {/* =====================================================
          RECENT ENQUIRIES
      ===================================================== */}

      <DashboardSection
        label="Latest Activity"
        title="Recent Enquiries"
        href="/admin/collections/enquiries"
      >
        <div className="dholera-table-wrapper" role="region" aria-label="Recent enquiries table" tabIndex={0}>
          <table className="dholera-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Phone</th>
                <th scope="col">Property</th>
                <th scope="col">Status</th>
                <th scope="col">Date</th>
              </tr>
            </thead>

            <tbody>
              {recentEnquiries.length > 0 ? (
                recentEnquiries.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        {item.name || "-"}
                      </strong>
                    </td>

                    <td>
                      {item.phone || "-"}
                    </td>

                    <td>
                      {item.property || "-"}
                    </td>

                    <td>
                      <StatusBadge
                        status={item.status}
                      />
                    </td>

                    <td>
                      {formatDate(
                        item.createdAt
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="dholera-empty-state"
                  >
                    No enquiries found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DashboardSection>

      {/* =====================================================
          RECENT CONTACT MESSAGES
      ===================================================== */}

      <DashboardSection
        label="Latest Activity"
        title="Recent Contact Messages"
        href="/admin/collections/contact-messages"
      >
        <div className="dholera-table-wrapper" role="region" aria-label="Recent contact messages table" tabIndex={0}>
          <table className="dholera-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Phone</th>
                <th scope="col">Budget</th>
                <th scope="col">Status</th>
                <th scope="col">Date</th>
              </tr>
            </thead>

            <tbody>
              {recentContacts.length > 0 ? (
                recentContacts.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>
                        {item.name || "-"}
                      </strong>
                    </td>

                    <td>
                      {item.phone || "-"}
                    </td>

                    <td>
                      {formatBudget(
                        item.budget
                      )}
                    </td>

                    <td>
                      <StatusBadge
                        status={item.status}
                      />
                    </td>

                    <td>
                      {formatDate(
                        item.createdAt
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="dholera-empty-state"
                  >
                    No contact messages found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </DashboardSection>
    </div>
  );
}

/* =========================================================
   STAT CARD
========================================================= */

function StatCard({
  title,
  value,
  subtitle,
  href,
  icon,
}: {
  icon: React.ReactNode;
  title: string;
  value: number;
  subtitle: string;
  href: string;
}) {
  return (
    <a
      href={href}
      className="dholera-stat-card"
    >
      <div className="dholera-stat-card__top">
        <span>
          {title}
        </span>

        <span className="premium-admin-kpi-icon">{icon}</span>
      </div>

      <strong>
        {value}
      </strong>

      <div className="dholera-stat-card__footer">
        <p>
          {subtitle}
        </p>

        <span>
          View <LuArrowUpRight aria-hidden="true"/>
        </span>
      </div>
    </a>
  );
}

/* =========================================================
   DASHBOARD SECTION
========================================================= */

function DashboardSection({
  label,
  title,
  href,
  children,
}: {
  label: string;
  title: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <section className="dholera-dashboard-section">
      <div className="dholera-dashboard-section__header">
        <div>
          <p>
            {label}
          </p>

          <h2>
            {title}
          </h2>
        </div>

        <a href={href}>
          View All →
        </a>
      </div>

      {children}
    </section>
  );
}

/* =========================================================
   STATUS BADGE
========================================================= */

function StatusBadge({
  status = "new",
}: {
  status?: string | null;
}) {
  const normalizedStatus =
    status || "new";

  return (
    <span
      className={`
        dholera-status
        dholera-status--${normalizedStatus}
      `}
    >
      {normalizedStatus.replaceAll(
        "-",
        " "
      )}
    </span>
  );
}

/* =========================================================
   BUDGET
========================================================= */

function formatBudget(
  value?: string | null
) {
  switch (value) {
    case "below-20-lakhs":
      return "Below ₹20 Lakhs";

    case "20-50-lakhs":
      return "₹20 - ₹50 Lakhs";

    case "50-lakhs-1-crore":
      return "₹50 Lakhs - ₹1 Crore";

    case "above-1-crore":
      return "Above ₹1 Crore";

    default:
      return value || "-";
  }
}
