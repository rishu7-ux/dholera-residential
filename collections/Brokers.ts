import type { Access, CollectionConfig, Where } from 'payload';
import { assignedTeamScope } from '../lib/crm/access';
import { canVerify, type BrokerActor, statuses } from '../lib/brokers/policy';

import {dynamicBrokerScope} from '../lib/brokers/scope';

const deny: Access = () => false;
const read: Access = async ({ req }) => {
  if (!req.user) return false;
  const actor = req.user as BrokerActor;
  const scope = dynamicBrokerScope(actor);
  if (!scope) return false;
  if (actor.role === 'team-leader' && !await assignedTeamScope(actor as Parameters<typeof assignedTeamScope>[0], req.payload)) return false;
  return {and:[{deletedAt:{exists:false}},...Object.entries(scope).map(([field,value])=>({[field]:{equals:value}}))]} as Where;
};
const base = { create: deny, read, update: deny, delete: deny };
// All mutation is through guarded endpoints. Payload REST cannot bypass the workflow.
export const Brokers: CollectionConfig = {
  slug: 'crm-brokers', admin: { group: 'Broker Management', useAsTitle: 'name' }, access: base,
  fields: [
    { name: 'name', type: 'text', required: true }, { name: 'agencyName', type: 'text', required: true },
    { name: 'email', type: 'email', required: true, unique: true }, { name: 'phone', type: 'text', required: true, unique: true },
    { name: 'office', type: 'relationship', relationTo: 'crm-offices', required: false, index: true },
    { name: 'team', type: 'relationship', relationTo: 'crm-teams', required: false, index: true },
    { name: 'assignedSalesperson', type: 'relationship', relationTo: 'users', required: false, index: true },
    { name: 'owner', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'invitedBy', type: 'relationship', relationTo: 'users', index: true, admin: { readOnly: true } },
    { name: 'status', type: 'select', options: [...statuses], defaultValue: 'invited', required: true, index: true },
    { name: 'brokerId', type: 'text', unique: true, index: true },
    { name: 'invitationExpiresAt', type: 'date' },
    { name: 'emailState', type: 'select', options: ['queued','sent','failed'], defaultValue: 'queued' },
    { name: 'revision', type: 'number', defaultValue: 0 },
    { name: 'submittedAt', type: 'date', admin: { readOnly: true } },
    { name: 'deletedAt', type: 'date', admin: { hidden: true, readOnly: true } },
    { name: 'deletedBy', type: 'relationship', relationTo: 'users', admin: { hidden: true, readOnly: true } },
    { name: 'deletedReason', type: 'text', admin: { hidden: true, readOnly: true } },
    { name: 'registrationDetails', type: 'json', admin: { readOnly: true } },
  ],
};
export const BrokerActivities: CollectionConfig = {
  slug: 'crm-broker-activities', admin: { group: 'Broker Management' }, access: { ...base, read: deny },
  fields: [
    { name: 'broker', type: 'relationship', relationTo: 'crm-brokers', required: true, index: true },
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    { name: 'actorRole', type: 'text' }, { name: 'type', type: 'text', required: true },
    { name: 'office', type: 'relationship', relationTo: 'crm-offices', required: false },
    { name: 'team', type: 'relationship', relationTo: 'crm-teams', required: false },
    { name: 'details', type: 'json' },
  ],
};
export const BrokerPrivate: CollectionConfig = {
  slug: 'crm-broker-private', admin: { hidden: true }, access: { create: deny, read: deny, update: deny, delete: deny },
  fields: [
    { name: 'broker', type: 'relationship', relationTo: 'crm-brokers', required: true, unique: true },
    ...['tokenHash','otpHash','sessionHash'].map(name => ({ name, type: 'text' as const, index: true })),
    ...['tokenExpiresAt','otpExpiresAt','sessionExpiresAt','lastOtpAt'].map(name => ({ name, type: 'date' as const })),
    { name: 'failedAttempts', type: 'number', defaultValue: 0 },
    { name: 'draft', type: 'json', access: { read: ({ req }) => !!req.user && canVerify(req.user as BrokerActor) } },
  ],
};
// Ciphertext, nonce and authentication tag are raw BSON Binary fields.
// They are deliberately absent from Payload REST/GraphQL schemas; collection access is denied.
export const BrokerDocuments: CollectionConfig = {
 slug:'crm-broker-documents', admin:{hidden:true}, access:{create:deny,read:deny,update:deny,delete:deny},
 fields:[{name:'broker',type:'relationship',relationTo:'crm-brokers',required:true,index:true},{name:'kind',type:'text',required:true},{name:'storageKey',type:'text',required:true},{name:'originalName',type:'text',admin:{readOnly:true}},{name:'scanStatus',type:'select',options:['quarantined','clean','infected','failed','unscanned'],defaultValue:'quarantined'},{name:'current',type:'checkbox',defaultValue:true},{name:'verifiedBy',type:'relationship',relationTo:'users'},{name:'verifiedAt',type:'date'},{name:'remarks',type:'textarea'},...['sha256','scanSha256','verifiedSha256','keyVersion'].map(name=>({name,type:'text' as const})),{name:'mime',type:'text'},{name:'byteLength',type:'number'}],
};
export const BrokerCounters:CollectionConfig={slug:'crm-broker-counters',admin:{hidden:true},access:{create:deny,read:deny,update:deny,delete:deny},fields:[{name:'sequence',type:'number',required:true}]};
