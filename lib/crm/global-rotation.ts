import type { FormRoute } from './meta-dynamic-form-policy';

export type EligibleSalesperson = {
  id: string;
  officeId?: string;
  officeCode?: string;
  teamId?: string;
  salespersonType?: "office" | "individual";
  rotationOrder?: number;
  email?: string;
};

const rank = (code: string) => code === "noida" ? 0 : code === "ahmedabad" ? 1 : 2;
const byPerson = (a: EligibleSalesperson, b: EligibleSalesperson) =>
  (a.rotationOrder ?? Number.MAX_SAFE_INTEGER) - (b.rotationOrder ?? Number.MAX_SAFE_INTEGER) ||
  (a.email || "").localeCompare(b.email || "") || a.id.localeCompare(b.id);

/** Interleave office rosters and the individual roster without duplicating a person. */
export function globalRotation(roster: readonly EligibleSalesperson[]): EligibleSalesperson[] {
  const groups = new Map<string, EligibleSalesperson[]>();
  const seen = new Set<string>();
  for (const person of roster) {
    const key = person.salespersonType === "individual" ? "~individual" : person.officeId;
    if (!person.id || seen.has(person.id) || !key || (person.salespersonType !== "individual" && !person.teamId)) continue;
    seen.add(person.id);
    const group = groups.get(key) || [];
    group.push(person);
    groups.set(key, group);
  }
  const ordered = [...groups].sort(([a, left], [b, right]) => {
    if (a === "~individual") return 1;
    if (b === "~individual") return -1;
    const l = left[0].officeCode?.trim().toLowerCase() || "";
    const r = right[0].officeCode?.trim().toLowerCase() || "";
    return rank(l) - rank(r) || l.localeCompare(r) || a.localeCompare(b);
  }).map(([, people]) => people.sort(byPerson));
  const result: EligibleSalesperson[] = [];
  for (let depth = 0; depth < Math.max(0, ...ordered.map(group => group.length)); depth++) {
    for (const group of ordered) if (group[depth]) result.push(group[depth]);
  }
  return result;
}

/** Alternate offices on every direct Meta lead, advancing each office's own roster. */
export function metaOfficeAssignment(roster: readonly EligibleSalesperson[], sequence: number): EligibleSalesperson | undefined {
  if (!Number.isSafeInteger(sequence) || sequence < 1) return undefined;
  const officeRoster = (code: "noida" | "ahmedabad") => globalRotation(roster.filter(person =>
    person.salespersonType !== "individual" && person.officeCode?.trim().toLowerCase() === code));
  const noida = officeRoster("noida"), ahmedabad = officeRoster("ahmedabad");
  if (!noida.length || !ahmedabad.length) return undefined;
  const selected = sequence % 2 === 1 ? noida : ahmedabad;
  return selected[Math.floor((sequence - 1) / 2) % selected.length];
}

/** Reviewed database office IDs determine the dynamic Meta route, never names or ad labels. */
export function metaPolicyAssignment(roster: readonly EligibleSalesperson[], route: FormRoute, sequence: number): EligibleSalesperson | undefined {
  if (!Number.isSafeInteger(sequence) || sequence < 1) return undefined;
  const officeIds = route.mode === 'office' ? [route.officeId] : route.officeIds;
  if (!officeIds.length || new Set(officeIds).size !== officeIds.length) return undefined;
  const groups = officeIds.map(officeId => globalRotation(roster.filter(person =>
    person.salespersonType !== 'individual' && person.officeId === officeId)));
  if (groups.some(group => !group.length)) return undefined;
  const selected = groups[(sequence - 1) % groups.length];
  return selected?.[Math.floor((sequence - 1) / groups.length) % selected.length];
}
