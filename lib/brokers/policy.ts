import {brokerDeploymentMode} from './deployment-policy';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { isSuperAdmin, relationshipId } from '../crm/access';

export const statuses = ['invited', 'in-progress', 'registered', 'submitted', 'pending-verification', 'approved', 'correction-required', 'rejected'] as const;
export type BrokerActor = { id: string | number; role?: string | null; active?: boolean | null; office?: string | number | { id?: string | number } | null; team?: string | number | { id?: string | number } | null };
export function brokerScope(actor: BrokerActor): Record<string, unknown> | null {
  if (actor.active === false) return null;
  if (isSuperAdmin(actor)) return {};
  const office = relationshipId(actor.office), team = relationshipId(actor.team);
  if (!office || !team || !['salesperson','team-leader'].includes(actor.role || '')) return null;
  return { office, team, ...(actor.role === 'salesperson' ? { assignedSalesperson: String(actor.id) } : {}) };
}
export const canVerify = (actor: BrokerActor) => actor.active !== false && (isSuperAdmin(actor) || actor.role === 'team-leader');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export function sameDigest(a: string, b: string) { return /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex')); }
export const invitation = () => { const token = randomBytes(32).toString('base64url'); return { token, tokenHash: digest(token), expiresAt: new Date(Date.now() + 72 * 3600_000) }; };
export const otp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const inviteSchema = z.object({
  name: z.string().trim().min(1).max(120), agencyName: z.string().trim().min(1).max(160),
  email: z.email().max(254).transform(v => v.toLowerCase()),
  phone: z.string().transform(v => v.replace(/\D/g, '')).refine(v => /^(?:91)?\d{10}$/.test(v)).transform(v => v.length === 12 ? v.slice(2) : v),
  office: z.string().optional(), team: z.string().optional(), assignedSalesperson: z.string().optional(), ownership: z.enum(['self','salesperson']).optional(),
}).strict();
export function documentReleaseGates() {
  // These are deliberate fail-closed release gates, not caller-controlled flags.
  const verified=brokerDeploymentMode(process.env)!==null;return {officialForm:verified,approvedKycPolicy:verified,approvedConsent:verified,privateStorage:verified,malwareScanner:false};
}

export type RegistrationSecurityState = {
  tokenHash: string; tokenExpiresAt: Date; failedAttempts: number;
  otpHash?: string; otpExpiresAt?: Date; lastOtpAt?: Date;
};
export function validInvitation(state: RegistrationSecurityState, token: string, now = new Date()) {
  return /^[A-Za-z0-9_-]{43}$/.test(token) && state.tokenExpiresAt > now && sameDigest(state.tokenHash, digest(token));
}
export function mayResendOtp(state: RegistrationSecurityState, now = new Date()) {
  return state.failedAttempts < 5 && (!state.lastOtpAt || now.getTime() - state.lastOtpAt.getTime() >= 60_000);
}
export function validOtp(state: RegistrationSecurityState, token: string, code: string, now = new Date()) {
  return validInvitation(state,token,now) && /^\d{6}$/.test(code) && state.failedAttempts < 5 &&
    !!state.otpExpiresAt && state.otpExpiresAt > now && sameDigest(state.otpHash || '', digest(`${state.tokenHash}:${code}`));
}
