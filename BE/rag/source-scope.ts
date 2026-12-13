import { normalize } from "./parser";
import { questionCohorts } from "./retrieve";

// Only reject an explicitly conflicting title. Generic regulations and guides
// may apply to multiple cohorts or periods even when the title omits them.
export function matchesExplicitDocumentScope(question: string, title: string): boolean {
  const q = normalize(question), t = normalize(title);
  const cohorts = questionCohorts(q), sourceCohorts = questionCohorts(t);
  if (cohorts.length && sourceCohorts.length && !sourceCohorts.some(c => cohorts.includes(c))) return false;
  const terms = (value: string) => [...new Set([...value.matchAll(/\b(?:hoc\s*ky|hk)\s*[-.:]?\s*(i{1,3}|[123])\b/g)].map(m => ({ i: "1", ii: "2", iii: "3" }[m[1]] ?? m[1])))];
  const requestedTerms = terms(q), sourceTerms = terms(t);
  if (requestedTerms.length && sourceTerms.length && !sourceTerms.some(term => requestedTerms.includes(term))) return false;
  const years = (value: string) => [...new Set([...value.matchAll(/\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/g)].map(m => `${m[1]}-${m[2]}`))];
  const requestedYears = years(q), sourceYears = years(t);
  return !requestedYears.length || !sourceYears.length || sourceYears.some(year => requestedYears.includes(year));
}
