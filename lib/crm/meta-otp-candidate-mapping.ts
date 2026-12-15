/** Candidate metadata keys only. Not connected to ingestion or approved for Production.
 * Actual Sheet headers and customer-selected values must be independently verified. */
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
