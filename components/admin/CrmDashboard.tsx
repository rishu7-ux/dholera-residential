import {brokerDeploymentMode} from '../../lib/brokers/deployment-policy';
import type { AdminViewServerProps } from "payload";
import type { User } from "../../payload-types";
import Link from "next/link";
import CrmDashboardClient from "./CrmDashboardClient";
import { isSuperAdmin, relationshipId } from "../../lib/crm/access";
import { requestedCrmOfficeFromURL, selectCrmOffice } from "../../lib/crm/office-scope";
import { dashboardTeamAuthorized, selectDashboardRoster } from "../../lib/crm/dashboard-roster";

type CrmUser = {
  id: string | number;
  role?: string;
  name?: string | null;
  office?: string | number | { id?: string | number } | null;
  team?: string | number | { id?: string | number } | null;
  salespersonType?: string | null;
};

export default async function CrmDashboard({
  initPageResult,
}: AdminViewServerProps) {
  const { payload, user: rawUser } = initPageResult.req;
  const user = rawUser as CrmUser | null;
  if (!user) return <p>Sign in to access the CRM.</p>;
  if (
    user.role &&
    !["super-admin", "team-leader", "salesperson"].includes(user.role)
  ) {
    return <p>CRM access denied.</p>;
  }
  const requestURL=initPageResult.req.url ? new URL(initPageResult.req.url) : null;
  if(user.role==="salesperson" && user.salespersonType==="individual"){
    if(requestURL?.searchParams.get("scope")!=="individual")return <p>Individual CRM scope required.</p>;
    const contact=await payload.count({collection:"central-leads",where:{and:[{assignedSalesperson:{equals:user.id}},{leadType:{equals:"contact"}}]},overrideAccess:false,req:initPageResult.req});
    return <CrmDashboardClient key={`individual:${user.id}`} brokerManagementEnabled={brokerDeploymentMode(process.env)!==null} brokerLeadCreationEnabled={brokerDeploymentMode(process.env)!==null} officeId="individual" teamId="" userId={String(user.id)} officeCode="individual" officeName="Individual" role="salesperson" name={user.name||"CRM user"} roster={[]} contactCount={contact.totalDocs} />;
  }
  if(isSuperAdmin(user) && requestURL?.searchParams.get("scope")==="individual"){
    const personId=requestURL.searchParams.get("person")||"";
    if(!/^[a-f\d]{24}$/i.test(personId))return <p>Individual CRM access denied.</p>;
    const person=await payload.findByID({collection:"users",id:personId,depth:0,overrideAccess:false,req:initPageResult.req});
    if(person.role!=="salesperson"||person.active===false||(person as typeof person & {salespersonType?:string}).salespersonType!=="individual")return <p>Individual CRM access denied.</p>;
    const contact=await payload.count({collection:"central-leads",where:{and:[{assignedSalesperson:{equals:personId}},{leadType:{equals:"contact"}}]},overrideAccess:false,req:initPageResult.req});
    return <CrmDashboardClient key={`individual:${personId}`} brokerManagementEnabled={brokerDeploymentMode(process.env)!==null} brokerLeadCreationEnabled={brokerDeploymentMode(process.env)!==null} officeId="individual" teamId="" userId={personId} officeCode="individual" officeName={person.name||"Individual"} role="super-admin" name={user.name||"CRM user"} roster={[]} contactCount={contact.totalDocs}/>;
  }

  let requested;
  if (!initPageResult.req.url) return <p>CRM request unavailable.</p>;
  try { requested = requestedCrmOfficeFromURL(new URL(initPageResult.req.url)); }
  catch { return <p>CRM office access denied.</p>; }
  // Collection RBAC restricts non-admins to their assigned office. All data
  // below and the report endpoint are independently scoped by the selected ID.
  const officeResult = await payload.find({
    collection: "crm-offices",
    where: {and:[{active:{equals:true}},requested?{code:{equals:requested}}:isSuperAdmin(user)?{code:{equals:"noida"}}:{id:{equals:relationshipId(user.office)}}]},
    limit: 2,
    depth: 0,
    overrideAccess: false,
    req: initPageResult.req,
  });
  const office = officeResult.totalDocs <= 2 ? selectCrmOffice(user, officeResult.docs, requested) : null;
  if (!office && officeResult.totalDocs <= 2 && isSuperAdmin(user) && !requested) {
    return (
      <section>
        <h1>Noida CRM setup required</h1>
        <p>Configure an active Noida office before using this dashboard.</p>
        <Link href="/admin/collections/crm-offices/create">Configure Noida office</Link>
      </section>
    );
  }
  if (!office) {
    return <p>CRM office access denied.</p>;
  }

  const teamResult = user.role === "team-leader"
    ? await payload.find({
        collection: "crm-teams",
        where: { and: [
          { office: { equals: office.id } },
          { teamLeader: { equals: user.id } },
          { active: { equals: true } },
        ] },
        limit: 2,
        depth: 0,
        overrideAccess: false,
        req: initPageResult.req,
      })
    : null;
  const team = teamResult?.docs[0] ?? null;
  if (user.role === "team-leader" &&
      (teamResult?.totalDocs !== 1 || !dashboardTeamAuthorized(team, user.id, office.id))) {
    return <p>CRM team access denied.</p>;
  }

  const people = user.role === "salesperson"
    ? []
    : await (async () => {
      const result: User[] = [];
      for(let page=1;;page++){
        const batch=await payload.find({
          collection: "users",
          where: {
            and: [
              { role: { equals: "salesperson" } },
              { office: { equals: office.id } },
              ...(team ? [{ team: { equals: team.id } }] : []),
            ],
          },
          limit: 100,
          page,
          depth: 0,
          overrideAccess: false,
          req: initPageResult.req,
        });
        result.push(...batch.docs);
        if(!batch.hasNextPage)return result;
      }
    })();
  const roster = selectDashboardRoster({
    role: user.role,
    userId: user.id,
    officeId: office.id,
    team,
    people,
  });
  const teamId = team ? String(team.id) : user.role === "salesperson" ? relationshipId(user.team) : "";
  const contactCount = (
    await payload.count({
      collection: "central-leads",
      where: {
        and: [
          { office: { equals: office.id } },
          { leadType: { equals: "contact" } },
          ...(teamId ? [{ team: { equals: teamId } }] : []),
          ...(user.role === "salesperson" ? [{ assignedSalesperson: { equals: user.id } }] : []),
        ],
      },
      overrideAccess: false,
      req: initPageResult.req,
    })
  ).totalDocs;
  return (
    <CrmDashboardClient
      brokerManagementEnabled={brokerDeploymentMode(process.env)!==null}
      brokerLeadCreationEnabled={brokerDeploymentMode(process.env)!==null}
      officeId={String(office.id)}
      teamId={teamId}
      userId={String(user.id)}
      officeCode={office.code?.trim().toLowerCase() || "noida"}
      officeName={office.name || office.code || "CRM Office"}
      role={
        user.role === "salesperson"
          ? "salesperson"
          : user.role === "team-leader"
            ? "team-leader"
            : "super-admin"
      }
      name={user.name || "CRM user"}
      roster={roster}
      contactCount={contactCount}
    />
  );
}
