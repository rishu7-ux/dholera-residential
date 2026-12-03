import assert from "node:assert/strict";
import { test } from "node:test";

import { authorizedManualAssignment, duplicateManualContact, manualLeadInputSchema, manualLeadKey, normalizedManualEmail, normalizedManualPhone } from "../../lib/crm/manual-lead-policy";

const noida = { officeId: "noida-office", teamId: "noida-team", salespeople: [{ id: "noida-seller", name: "Noida Staff" }] };
const ahmedabad = { officeId: "ahmedabad-office", teamId: "ahmedabad-team", salespeople: [{ id: "ahmedabad-seller", name: "Ahmedabad Staff" }] };
const validLead = { name: "Test Customer", phone: "9876543210", email: "", source: "Event/Exhibition", project: "omana-projects", consent: true, officeId: noida.officeId, salespersonId: "noida-seller" };

test("manual form accepts valid input and requires consent, source and project", () => {
  assert.equal(manualLeadInputSchema.safeParse(validLead).success, true);
  assert.equal(manualLeadInputSchema.safeParse({ ...validLead, consent: false }).success, false);
  assert.equal(manualLeadInputSchema.safeParse({ ...validLead, source: "website" }).success, false);
  assert.equal(manualLeadInputSchema.safeParse({ ...validLead, project: "unlisted" }).success, false);
  assert.equal(manualLeadInputSchema.safeParse({ ...validLead, assignedSalesperson: "attacker" }).success, false);
});

test("mobile normalization and stable office-specific retry key", () => {
  assert.equal(normalizedManualPhone("+91 98765 43210"), "9876543210");
  assert.equal(normalizedManualEmail(" Person@Example.COM "), "person@example.com");
  assert.equal(manualLeadKey(noida.officeId, "+91 98765 43210"), manualLeadKey(noida.officeId, "9876543210"));
  assert.notEqual(manualLeadKey(noida.officeId, "9876543210"), manualLeadKey(ahmedabad.officeId, "9876543210"));
  assert.throws(() => normalizedManualPhone("123"));
});

test("phone and email duplicates compare normalized contacts without returning lead data", () => {
  assert.equal(duplicateManualContact({ phone: "+91 98765 43210" }, "9876543210", ""), true);
  assert.equal(duplicateManualContact({ phone: "9999999999", email: "PERSON@EXAMPLE.COM" }, "9876543210", "person@example.com"), true);
  assert.equal(duplicateManualContact({ phone: "9999999999", email: "other@example.com" }, "9876543210", "person@example.com"), false);
});

test("salesperson assignment is self-only and office-scoped", () => {
  assert.equal(authorizedManualAssignment([noida], "salesperson", "noida-seller", noida.officeId, "noida-seller")?.teamId, noida.teamId);
  assert.equal(authorizedManualAssignment([noida], "salesperson", "noida-seller", noida.officeId, "other"), undefined);
  assert.equal(authorizedManualAssignment([noida], "salesperson", "noida-seller", ahmedabad.officeId, "ahmedabad-seller"), undefined);
});

test("team leader is limited to the server-resolved team and admin can select either authorized office", () => {
  assert.equal(authorizedManualAssignment([ahmedabad], "team-leader", "leader", ahmedabad.officeId, "ahmedabad-seller")?.teamId, ahmedabad.teamId);
  assert.equal(authorizedManualAssignment([ahmedabad], "team-leader", "leader", noida.officeId, "noida-seller"), undefined);
  assert.equal(authorizedManualAssignment([noida, ahmedabad], "super-admin", "admin", noida.officeId, "noida-seller")?.teamId, noida.teamId);
  assert.equal(authorizedManualAssignment([noida, ahmedabad], "super-admin", "admin", ahmedabad.officeId, "ahmedabad-seller")?.teamId, ahmedabad.teamId);
  assert.equal(authorizedManualAssignment([noida, ahmedabad], "super-admin", "admin", noida.officeId, "ahmedabad-seller"), undefined);
});
