import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { dispatchOneAssignmentNotification } from "../../lib/crm/assignment-notification";

test("individual assignment notification accepts only the current personal lead scope", async () => {
  const salespersonId = new mongoose.Types.ObjectId();
  const leadId = new mongoose.Types.ObjectId();
  const jobId = new mongoose.Types.ObjectId();
  const now = new Date();
  const sent:string[] = [];
  const states:string[] = [];
  const job = { _id:jobId, lead:leadId, salesperson:salespersonId, source:"Website", assignedAt:now,
    createdAt:now, status:"queued", attempts:0 };
  const person = { _id:salespersonId, role:"salesperson", salespersonType:"individual", active:true,
    email:"synthetic@example.invalid", name:"Synthetic individual" };
  const lead: { _id:typeof leadId; assignedSalesperson:typeof salespersonId; name:string; phone:string; office?:mongoose.Types.ObjectId } =
    { _id:leadId, assignedSalesperson:salespersonId, name:"Synthetic lead", phone:"9999999999" };
  const db = { collection: (name:string) => name === "crm-assignment-notifications" ? {
    findOne: async () => job,
    findOneAndUpdate: async () => job,
    updateOne: async (_filter:unknown,update:{ $set?:{status?:string} }) => {states.push(update.$set?.status||"");return {modifiedCount:1};},
  } : name === "central-leads" ? {findOne:async()=>lead} : {findOne:async()=>person} };
  const result = await dispatchOneAssignmentNotification(db as never,{
    dashboardURL:"https://test.invalid",startAt:new Date(now.getTime()-1000),
    send:async message=>{sent.push(message.to);},
  });
  assert.equal(result,"accepted-by-provider");
  assert.deepEqual(sent,[person.email]);
  assert.deepEqual(states,["accepted-by-provider"]);
  lead.office=new mongoose.Types.ObjectId();
  states.length=0;sent.length=0;
  const blocked=await dispatchOneAssignmentNotification(db as never,{
    dashboardURL:"https://test.invalid",startAt:new Date(now.getTime()-1000),
    send:async message=>{sent.push(message.to);},
  });
  assert.equal(blocked,"blocked");
  assert.deepEqual(sent,[]);
  assert.deepEqual(states,["blocked"]);
});
