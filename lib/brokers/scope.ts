import { brokerScope, type BrokerActor } from "./policy";
import { relationshipId } from "../crm/access";

export const isIndividualBrokerActor = (actor: BrokerActor & { salespersonType?: string | null }) =>
  actor.role === "salesperson" && actor.salespersonType === "individual" && !relationshipId(actor.office) && !relationshipId(actor.team);

export function dynamicBrokerScope(actor: BrokerActor & { salespersonType?: string | null }) {
  if (actor.active === false) return null;
  if (isIndividualBrokerActor(actor)) return { office: null, team: null, assignedSalesperson: String(actor.id) };
  return brokerScope(actor);
}

/** Current lead ownership is checked independently of immutable broker inviter attribution. */
export function brokerLeadScope(actor: BrokerActor & { salespersonType?: string | null }, objectId: (id: string) => unknown): Record<string, unknown> {
  if (isIndividualBrokerActor(actor)) return { assignedSalesperson: objectId(String(actor.id)), office: null, team: null };
  if (actor.role === "salesperson" || actor.role === "team-leader") return {
    office: objectId(relationshipId(actor.office)), team: objectId(relationshipId(actor.team)),
    ...(actor.role === "salesperson" ? { assignedSalesperson: objectId(String(actor.id)) } : {}),
  };
  return {};
}
