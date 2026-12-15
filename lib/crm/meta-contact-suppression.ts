/** Isolated preparation only: not wired to CRM storage, APIs or contact delivery. */
export type EnquiryChannel = 'phone' | 'email' | 'whatsapp';
export type SuppressionState = 'unknown' | 'clear' | 'suppressed';
export type ContactSuppression = Record<EnquiryChannel, SuppressionState>;
export type ContactObjection = {
  kind: 'objection' | 'withdrawal';
  channels: readonly EnquiryChannel[];
  recordedAt: string;
  actorId: string;
};
const channels: readonly EnquiryChannel[] = ['phone', 'email', 'whatsapp'];
const states: readonly SuppressionState[] = ['unknown', 'clear', 'suppressed'];

/** Validated evidence for a clear state must come from the future authorized integration. */
export function mayContactEnquiry(state: ContactSuppression, channel: EnquiryChannel): boolean {
  return channels.includes(channel) && state?.[channel] === 'clear';
}

/** The caller must authenticate/authorize the actor and atomically persist state and audit. */
export function applyContactObjection(state: ContactSuppression, event: ContactObjection): ContactSuppression {
  if (!state || channels.some(channel => !states.includes(state[channel])) ||
      !event || !['objection', 'withdrawal'].includes(event.kind) ||
      !Array.isArray(event.channels) || !event.channels.length ||
      event.channels.some(channel => !channels.includes(channel)) ||
      new Set(event.channels).size !== event.channels.length ||
      typeof event.actorId !== 'string' || !event.actorId.trim() ||
      typeof event.recordedAt !== 'string' || !Number.isFinite(Date.parse(event.recordedAt))) {
    throw new Error('Invalid contact suppression event');
  }
  const next = {...state};
  for (const channel of event.channels) next[channel] = 'suppressed';
  return next;
}
