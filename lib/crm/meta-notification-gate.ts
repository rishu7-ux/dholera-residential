type Environment = Record<string, string | undefined>;

/** Meta mail is independently disabled unless explicitly activated. */
export function metaLeadEmailAllowed(leadType: unknown, env: Environment = process.env): boolean {
  return leadType !== 'meta-ads' || env.META_CRM_EMAIL_NOTIFICATIONS_ENABLED === '1';
}

export function activeEmailLeadFilter(env: Environment = process.env): Record<string, unknown> {
  return env.META_CRM_EMAIL_NOTIFICATIONS_ENABLED === '1' ? {} : { leadType: { $ne: 'meta-ads' } };
}
