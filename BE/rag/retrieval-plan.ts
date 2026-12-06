import { rows } from "../db";
import { normalize } from "./parser";
import { matchesCapstone, matchesEducationLevel, questionCohorts, retrieve, type Evidence } from "./retrieve";
import { preferRecentWithinScope, usableForQuestion } from "./source-validity";

export async function retrieveFacets(question: string, facets: string[], search = retrieve, previous?: Map<string, Evidence[]>) {
  const queries = [...new Map([question, ...facets].filter(q => q.trim()).map(q => [normalize(q.trim()), q])).values()].slice(0, 4);
  const cachedIds = [...new Set([...previous?.values() ?? []].flat().map(source => source.revisionId))];
  const live = cachedIds.length ? new Map((await rows<{ id: string; issued_on: string | null; effective_from: string | null; effective_until: string | null; scope_key: string | null; title_snapshot: string; scope_snapshot: string; source_url: string | null; version: number }>(
    `SELECT r.id,r.issued_on,r.effective_from,r.effective_until,r.scope_key,r.title_snapshot,r.scope_snapshot,r.source_url,r.version FROM revisions r JOIN documents d ON d.id=r.document_id AND d.active_revision=r.id
     WHERE r.status='published' AND d.deleted_at IS NULL AND r.id IN (${cachedIds.map(() => "?").join(",")})`,
    ...cachedIds,
  )).map(row => [row.id, row])) : new Map();
  const lookup = (query: string) => {
    const cached = previous?.get(normalize(query.trim()));
    // A publication change invalidates the shortlist for this query.
    return cached && cached.every(source => {
      const current = live.get(source.revisionId);
      return current && current.issued_on === (source.issuedOn ?? null)
        && current.effective_from === (source.effectiveFrom ?? null)
        && current.effective_until === (source.effectiveUntil ?? null)
        && current.scope_key === (source.scopeKey ?? null)
        && current.title_snapshot === source.title && source.scope.startsWith(current.scope_snapshot)
        && current.source_url === (source.url ?? null) && current.version === source.version;
    }) ? cached : search(query);
  };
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
