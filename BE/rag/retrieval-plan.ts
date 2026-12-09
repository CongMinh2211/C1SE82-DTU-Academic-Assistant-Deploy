import { normalize } from "./parser";
import { matchesCapstone, matchesEducationLevel, questionCohorts, retrieve, type Evidence } from "./retrieve";
import { preferRecentWithinScope, usableForQuestion } from "./source-validity";

// Only exclude a source when both its intake restriction and the cohort's
// enrollment year are explicitly established by cited/retrieved text or the question.
export function matchesIntakeScope(
  source: Evidence,
  question: string,
  history: { role: string; citations?: { quote: string }[] }[],
  evidencePool: { text?: string; title?: string; scope?: string }[] = [],
) {
  const enrollmentYears = new Set<number>();
  const qNorm = normalize(question);
  for (const match of qNorm.matchAll(/\b(?:khoa tuyen sinh (?:nam )?|tuyen sinh nam )(20\d{2})\b/g)) {
    enrollmentYears.add(Number(match[1]));
  }
  const cohorts = questionCohorts(question);
  if (cohorts.length === 1) {
    const k = cohorts[0];
    const collect = (raw: string) => {
      const text = normalize(raw);
      const yearFirst = new RegExp(`\\bkhoa (?:tuyen sinh )?(?:nam )?(20\\d{2})\\s*\\(\\s*k\\s*${k}\\s*\\)`, "g");
      const cohortFirst = new RegExp(`\\bk\\s*${k}\\b[^.\\n]{0,40}\\bkhoa (?:tuyen sinh )?(?:nam )?(20\\d{2})\\b`, "g");
      for (const match of text.matchAll(yearFirst)) enrollmentYears.add(Number(match[1]));
      for (const match of text.matchAll(cohortFirst)) enrollmentYears.add(Number(match[1]));
    };
    for (const turn of history) {
      for (const citation of turn.citations ?? []) collect(citation.quote);
    }
    for (const item of evidencePool) {
      if (item.text) collect(item.text);
      if (item.title) collect(item.title);
    }
  } else if (!enrollmentYears.size) {
    return true;
  }
  if (enrollmentYears.size !== 1) return true;
  const scope = normalize(source.scope);
  const restricted = /\bap dung (?:cho )?khoa tuyen sinh nam (20\d{2})\b/.exec(scope);
  if (!restricted || !/\bkhoa cu theo\b/.test(scope)) return true;
  return [...enrollmentYears][0] >= Number(restricted[1]);
}

export async function retrieveFacets(question: string, facets: string[], search = retrieve) {
  const queries = [...new Map([question, ...facets].filter(q => q.trim()).map(q => [normalize(q.trim()), q])).values()].slice(0, 4);
  // retrieve validates its cache against the complete published corpus, including new documents.
  const lookup = (query: string) => search(query);
  if (queries.length === 1) return lookup(question);
  const batches = await Promise.allSettled(queries.map(lookup));
  if (batches.every(batch => batch.status === "rejected")) throw (batches[0] as PromiseRejectedResult).reason;
  const cohorts = questionCohorts(question);
  const merged = new Map<string, { source: Evidence; rank: number }>();
  const heads = new Set<string>();
  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    const candidates = batch.value.filter(e => {
      const sourceCohorts = questionCohorts(e.title);
      return usableForQuestion({ issued_on: e.issuedOn, effective_from: e.effectiveFrom, effective_until: e.effectiveUntil }, question)
        && matchesEducationLevel(question, e.title) && matchesCapstone(question, e.title, e.text)
        && (!cohorts.length || !sourceCohorts.length || sourceCohorts.some(c => cohorts.includes(c)));
    });
    if (candidates.length) heads.add(candidates[0].chunkId);
    candidates.forEach((source, i) => {
      const previous = merged.get(source.chunkId);
      merged.set(source.chunkId, { source: previous?.source ?? source, rank: (previous?.rank ?? 0) + 1 / (41 + i) });
    });
  }
  const ranked = [...merged.values()].sort((a, b) => Number(heads.has(b.source.chunkId)) - Number(heads.has(a.source.chunkId)) || b.rank - a.rank);
  return preferRecentWithinScope(ranked.slice(0, 12).map(r => r.source)).map((e, i) => ({ ...e, id: `E${i + 1}` }));
}
