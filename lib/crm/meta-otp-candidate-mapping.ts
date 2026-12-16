/** Provider field keys are known; their exported answer values need separate verification. */
export const otpFormId = '2513709082489017';
export const otpConsentKey = 'i_agree_that_omana_projects_may_contact_me_by_phone,_whatsapp_or_email_regarding_my_property_enquiry_and_site_visit_preferences._my_personal_information_will_be_handled_according_to_the_omana_projects_privacy_policy.';
export const otpCandidateKeys = {
  budget: 'what_is_your_property_investment_budget?',
  visit: 'when_you_will_available_for_office_visit_and_site_visit_',
  purchase: 'when_are_you_planning_to_purchase?',
} as const;

export function mapOtpCandidateFields(row: Record<string, unknown>) {
  function value(key: string): string | undefined {
    const raw = row[key];
    if (raw === undefined || raw === null || raw === '') return undefined;
    if (typeof raw !== 'string' || raw.length > 180) throw new Error('Invalid candidate field');
    return raw.trim() || undefined;
  }
  return {
    plotBudget: value(otpCandidateKeys.budget),
    visitPreference: value(otpCandidateKeys.visit),
    purchaseTiming: value(otpCandidateKeys.purchase),
  };
}

/** Only an exact, form-specific export policy may activate CRM custom fields. */
export function verifiedOtpFields(formId: string, row: Record<string, unknown>, policiesJson: string | undefined) {
  if (formId !== otpFormId) return {};
  let policies: Record<string, unknown>;
  try { policies = JSON.parse(policiesJson || '{}'); } catch { throw Error('OTP answer mapping unavailable'); }
  const policy = policies?.[formId] as {verified?: unknown; budget?: unknown; visit?: unknown; purchase?: unknown} | undefined;
  if (!policy || policy.verified !== true) throw Error('OTP answer mapping unverified');
  const answer = (name: keyof typeof otpCandidateKeys, allowed: unknown) => {
    if (!Array.isArray(allowed) || !allowed.length || allowed.length > 30 || allowed.some(value => typeof value !== 'string' || !value.trim() || value.length > 180 || /^(?:dummy|test|synthetic)/i.test(value))) throw Error('OTP answer mapping invalid');
    const value = row[otpCandidateKeys[name]];
    if (typeof value !== 'string' || !allowed.includes(value) || value.length > 180) throw Error('OTP answer not verified');
    return value;
  };
  return {plotBudget: answer('budget', policy.budget), visitPreference: answer('visit', policy.visit), purchaseTiming: answer('purchase', policy.purchase)};
}
