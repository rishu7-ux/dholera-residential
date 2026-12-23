/** Known diagnostic IDs; defense in depth in addition to the activation cutoff. */
const excluded = new Set(['1809250236823052','1139643312236375','2166519391417411','2106897863158605']);
export function isExcludedMetaDiagnosticLead(id:string):boolean { return excluded.has(id); }
