export const trackedLeadFields = [
  "status", "priority", "notes", "nextFollowUpAt", "assignedSalesperson",
  "name", "phone", "email", "project", "lastContactedAt", "message",
  "budget", "source", "eventName", "eventLocation", "consent", "office", "team", "broker",
] as const;

export type TrackedLeadField = (typeof trackedLeadFields)[number];
export type LeadChange = { field: TrackedLeadField; from: string | null; to: string | null };
export type ActivityChange = LeadChange | { field: "creation"; from: null; to: "Lead created" };

function plain(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const relation = value as { id?: unknown; toHexString?: () => string };
    if (typeof relation.toHexString === "function") return relation.toHexString();
    if (relation.id != null) return plain(relation.id);
  }
  return String(value);
}

export function leadChanges(before: Record<string, unknown>, after: Record<string, unknown>): LeadChange[] {
  return trackedLeadFields.flatMap((field) => {
    const from = plain(before[field]);
    const to = plain(after[field]);
    return from === to ? [] : [{ field, from, to }];
  });
}

export const historicalUpdateEvents = [
  "status-changed", "priority-changed", "note-added", "follow-up-scheduled", "reassigned",
] as const;

export function isRecordedUpdate(activity: { event?: unknown; details?: unknown }): boolean {
  if (activity.event === "lead-updated") return true;
  if (activity.event === "assigned") return Boolean(activity.details && typeof activity.details === "object" &&
    (activity.details as Record<string, unknown>).mode === "automatic-round-robin-backlog");
  if (!historicalUpdateEvents.includes(activity.event as (typeof historicalUpdateEvents)[number])) return false;
  const details = activity.details;
  return !(details && typeof details === "object" && "supplementalTo" in details);
}

export function activityChanges(activity: { event?: unknown; details?: unknown }): ActivityChange[] {
  const details = activity.details && typeof activity.details === "object" ? activity.details as Record<string, unknown> : {};
  if (activity.event === "created") return [{ field: "creation", from: null, to: "Lead created" }];
  if (activity.event === "lead-updated" && Array.isArray(details.changes)) {
    return details.changes.filter((item): item is LeadChange => Boolean(item && typeof item === "object" &&
      typeof item.field === "string" && "from" in item && "to" in item));
  }
  const fields: Record<string, TrackedLeadField> = {
    "status-changed": "status", "priority-changed": "priority", "note-added": "notes",
    "follow-up-scheduled": "nextFollowUpAt", reassigned: "assignedSalesperson", assigned: "assignedSalesperson",
  };
  const field = fields[String(activity.event)];
  if (!field) return [];
  return [{ field, from: plain(details.from), to: plain(details.to ?? (field === "notes" ? details.note :
    field === "assignedSalesperson" ? (activity as { assignedSalesperson?: unknown }).assignedSalesperson : null)) }];
}
