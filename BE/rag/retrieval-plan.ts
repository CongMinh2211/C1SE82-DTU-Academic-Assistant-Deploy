import { normalize } from "./parser";
import { matchesCapstone, matchesEducationLevel, questionCohorts, retrieve, type Evidence } from "./retrieve";
import { preferRecentWithinScope, usableForQuestion } from "./source-validity";

export async function retrieveFacets(question: string, facets: string[], search = retrieve, _previous?: Map<string, Evidence[]>) {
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
