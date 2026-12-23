import type { CollectionConfig } from "payload";

import { crmActivityRead, crmContentHidden, crmLeadRead, crmLeadUpdate, crmOfficeRead, crmTeamRead, superAdminField, superAdminOnly } from "../lib/crm/access";
import { validateLeadOperationUpdate } from "../lib/crm/lead-operations";
import { leadChanges } from "../lib/crm/activity-history";

export const CrmOffices: CollectionConfig = {
  slug: "crm-offices",
  labels: { singular: "CRM Office", plural: "CRM Offices" },
  admin: { useAsTitle: "name", group: "Sales CRM", hidden: crmContentHidden },
  access: { create: superAdminOnly, read: crmOfficeRead, update: superAdminOnly, delete: superAdminOnly },
  hooks: {beforeValidate:[({data})=>{
    if(data?.code!==undefined){
      const code=String(data.code).trim().toLowerCase();
      if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(code))throw new Error("Office code must use letters, numbers and hyphens");
      if(code==="individual")throw new Error("Individual is reserved for personal CRM dashboards");
      return {...data,code};
    }
    return data;
  }]},
  fields: [
    { name: "name", type: "text", required: true, unique: true },
    { name: "code", type: "text", required: true, unique: true, index: true },
    { name: "active", type: "checkbox", required: true, defaultValue: true },
  ],
  timestamps: true,
};

export const CrmTeams: CollectionConfig = {
  slug: "crm-teams",
  labels: { singular: "CRM Team", plural: "CRM Teams" },
  admin: { useAsTitle: "name", group: "Sales CRM", hidden: crmContentHidden },
  access: { create: superAdminOnly, read: crmTeamRead, update: superAdminOnly, delete: superAdminOnly },
  fields: [
    { name: "name", type: "text", required: true },
    { name: "office", type: "relationship", relationTo: "crm-offices", required: true, unique: true, index: true },
    { name: "teamLeader", type: "relationship", relationTo: "users", required: true, unique: true, index: true },
    { name: "salespeople", type: "relationship", relationTo: "users", hasMany: true, index: true },
    { name: "active", type: "checkbox", required: true, defaultValue: true },
  ],
  timestamps: true,
};

export const CrmAssignmentSettings: CollectionConfig = {
  slug: "crm-assignment-settings",
  labels: {singular:"Lead Assignment Setting",plural:"Lead Assignment Settings"},
  admin: {useAsTitle:"key",group:"Sales CRM",hidden:crmContentHidden},
  access: {create:superAdminOnly,read:superAdminOnly,update:superAdminOnly,delete:superAdminOnly},
  hooks: {beforeValidate:[({data})=>({...data,key:"global"})]},
  fields: [
    {name:"key",type:"text",required:true,unique:true,defaultValue:"global",admin:{readOnly:true}},
    {name:"mode",type:"select",required:true,defaultValue:"automatic-equal",options:[
      {label:"Automatic Equal Distribution",value:"automatic-equal"},
      {label:"Manual Assignment",value:"manual"},
    ]},
  ],
  timestamps:true,
};

const leadStatuses = [
  { label: "New", value: "new" },
  { label: "Contacted", value: "contacted" },
  { label: "Follow Up", value: "follow-up" },
  { label: "Qualified", value: "qualified" },
  { label: "Converted", value: "converted" },
  { label: "Lost", value: "lost" },
];

export const CentralLeads: CollectionConfig = {
  slug: "central-leads",
  labels: { singular: "Central Lead", plural: "Central Leads" },
  admin: {
    useAsTitle: "name",
    group: "Sales CRM",
    defaultColumns: ["name", "phone", "website", "source", "assignedSalesperson", "status", "priority", "notes", "updatedAt", "createdAt"],
  },
  access: {
    create: superAdminOnly,
    read: crmLeadRead,
    update: crmLeadUpdate,
    delete: () => false,
  },
  hooks: {
    beforeDelete: [() => { throw new Error('Use the authenticated CRM Recycle Bin action'); }],
    beforeChange: [({ data, originalDoc, operation }) => {
      if (operation === "update" && originalDoc?.deletedAt) throw new Error("Restore this lead before editing");
      if (operation === "update") validateLeadOperationUpdate(data, originalDoc || {});
      return data;
    }],
    afterChange: [async ({ doc, previousDoc, operation, req }) => {
      if (operation !== "update" || !previousDoc) return doc;
      const changes = leadChanges(previousDoc, doc);
      if (!changes.length) return doc;
      const actor = req.user?.id;
      const relationKey = (value: unknown): string | null => {
        if (value && typeof value === "object") {
          const relation = value as { id?: unknown; toHexString?: () => string };
          if (typeof relation.toHexString === "function") return relation.toHexString();
          if (relation.id !== undefined) return relationKey(relation.id);
        }
        return value == null ? null : String(value);
      };
      const officeId = relationKey(doc.office);
      if (officeId || doc.assignedSalesperson) {
        // Payload commits the lead and afterChange writes through the same req transaction.
        // One grouped record represents one successful meaningful edit.
        const update = await req.payload.create({
          collection: "crm-activities", overrideAccess: true, req,
          data: { lead: doc.id, office: officeId || undefined, team: relationKey(doc.team),
            assignedSalesperson: relationKey(doc.assignedSalesperson), actor,
            event: "lead-updated", details: { changes, actorRole: req.user ? (req.user.role || "super-admin") : "system" } },
        });
        const assignment = changes.find((change) => change.field === "assignedSalesperson");
        const followUp = changes.find((change) => change.field === "nextFollowUpAt");
        // Existing notification/reminder jobs depend on these event types. They are
        // linked to the grouped update and excluded from update counts and timeline.
        for (const item of [
          ...(assignment ? [{ event: assignment.from ? "reassigned" : "assigned", change: assignment }] : []),
          ...(followUp ? [{ event: "follow-up-scheduled", change: followUp }] : []),
        ]) {
          await req.payload.create({ collection: "crm-activities", overrideAccess: true, req,
            data: { lead: doc.id, office: officeId || undefined, team: relationKey(doc.team),
              assignedSalesperson: relationKey(doc.assignedSalesperson), actor,
              event: item.event as "assigned" | "reassigned" | "follow-up-scheduled",
              details: { from: item.change.from, to: item.change.to, supplementalTo: update.id } },
          });
        }
      }
      return doc;
    }],
  },
  fields: [
    { name: "name", type: "text", required: true, access: { update: superAdminField } },
    { name: "email", type: "email", access: { update: superAdminField } },
    { name: "phone", type: "text", required: true, access: { update: superAdminField } },
    { name: "website", type: "select", required: true, access: { update: superAdminField }, options: [
      { label: "Omana Projects", value: "omana-projects" },
      { label: "Dholera Residential", value: "dholera-residential" },
      { label: "Dholera Estate 1", value: "dholera-estate-1" },
      { label: "Dholera Estate 2", value: "dholera-estate-2" },
      { label: "Dholera Estates", value: "dholeraestates" },
      { label: "Dholera Industrial", value: "dholeraindustrial" },
    ] },
    { name: "leadType", type: "select", required: true, access: { update: superAdminField }, options: [
      { label: "Enquiry", value: "enquiry" },
      { label: "Contact", value: "contact" },
      { label: "Google Ads", value: "google-ads" },
      { label: "ASK OMANA", value: "chatbot" },
      { label: "Manual", value: "manual" },
      { label: "Meta Ads", value: "meta-ads" },
    ] },
    { name: "broker", type: "relationship", relationTo: "crm-brokers", index: true, admin: { readOnly: true }, access: { create: () => false, update: () => false } },
    { name: "brokerInvitedBy", type: "relationship", relationTo: "users", admin: { readOnly: true }, access: { create: () => false, update: () => false } },
    { name: "brokerLastLinkedId", type: "text", admin: { hidden: true }, access: { create: () => false, update: () => false } },
    { name: "brokerLastLinkedCode", type: "text", admin: { hidden: true }, access: { create: () => false, update: () => false } },
    { name: "brokerLastLinkedName", type: "text", admin: { hidden: true }, access: { create: () => false, update: () => false } },
    { name: "source", type: "text", required: true, access: { update: superAdminField } },
    { name: "project", type: "text", access: { update: superAdminField } },
    { name: "message", type: "textarea", access: { update: superAdminField } },
    { name: "budget", type: "text", access: { update: superAdminField } },
    { name: "page", type: "text", access: { update: superAdminField } },
    { name: "consent", type: "checkbox", required: true, access: { update: superAdminField } },
    { name: "consentRecordedAt", type: "date", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "consentDisclosureVersion", type: "text", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "idempotencyKey", type: "text", required: true, unique: true, index: true, access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "office", type: "relationship", relationTo: "crm-offices", required: false, index: true, access: { update: superAdminField } },
    { name: "team", type: "relationship", relationTo: "crm-teams", index: true, access: { update: superAdminField } },
    { name: "assignedSalesperson", type: "relationship", relationTo: "users", index: true, access: { update: superAdminField } },
    { name: "assignedAt", type: "date", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "assignmentSequence", type: "number", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "unassignedReason", type: "text", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "legacyCollection", type: "text", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "legacyId", type: "text", access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "status", type: "select", required: true, defaultValue: "new", options: leadStatuses },
    { name: "priority", label: "Lead Priority", type: "select", defaultValue: "unclassified",
      admin: { placeholder: "Select Status" },
      filterOptions: ({ options }) => options.filter((option) => (typeof option === "string" ? option : option.value) !== "unclassified"),
      options: [
      { label: "Hot", value: "hot" }, { label: "Warm", value: "warm" },
      { label: "Cold", value: "cold" }, { label: "Junk", value: "junk" },
      { label: "EOI Done", value: "eoi-done" }, { label: "Booking Done", value: "booking-done" },
      { label: "Select Status", value: "unclassified" },
    ] },
    { name: "lastContactedAt", type: "date" },
    { name: "nextFollowUpAt", type: "date" },
    { name: "notes", type: "textarea" },
    { name: "deletedAt", type: "date", admin: { hidden: true, readOnly: true }, access: { create: () => false, update: () => false } },
    { name: "deletedBy", type: "relationship", relationTo: "users", admin: { hidden: true, readOnly: true }, access: { create: () => false, update: () => false } },
    { name: "deletedReason", type: "text", admin: { hidden: true, readOnly: true }, access: { create: () => false, update: () => false } },
    { name: "eventName", type: "text", access: { update: superAdminField } },
    { name: "eventLocation", type: "text", access: { update: superAdminField } },
    { name: "createdBy", type: "relationship", relationTo: "users", index: true, access: { update: superAdminField }, admin: { readOnly: true } },
    { name: "attribution", type: "json", access: { update: superAdminField }, admin: { readOnly: true, hidden: true } },
  ],
  timestamps: true,
};

export const CrmActivities: CollectionConfig = {
  slug: "crm-activities",
  labels: { singular: "CRM Activity", plural: "CRM Activities" },
  admin: { useAsTitle: "event", group: "Sales CRM", defaultColumns: ["lead", "event", "actor", "createdAt"] },
  access: { create: () => false, read: crmActivityRead, update: () => false, delete: () => false },
  fields: [
    { name: "lead", type: "relationship", relationTo: "central-leads", required: true, index: true },
    { name: "office", type: "relationship", relationTo: "crm-offices", required: false, index: true },
    { name: "team", type: "relationship", relationTo: "crm-teams", index: true },
    { name: "assignedSalesperson", type: "relationship", relationTo: "users", index: true },
    { name: "actor", type: "relationship", relationTo: "users" },
    { name: "event", type: "select", required: true, options: [
      { label: "Created", value: "created" },
      { label: "Assigned", value: "assigned" },
      { label: "Reassigned", value: "reassigned" },
      { label: "Status Changed", value: "status-changed" },
      { label: "Priority Changed", value: "priority-changed" },
      { label: "Note Added", value: "note-added" },
      { label: "Follow Up Scheduled", value: "follow-up-scheduled" },
      { label: "Lead Updated", value: "lead-updated" },
    ] },
    { name: "details", type: "json" },
  ],
  timestamps: true,
};
