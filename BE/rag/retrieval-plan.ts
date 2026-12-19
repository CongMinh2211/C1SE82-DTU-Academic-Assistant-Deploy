import { normalize } from "./parser";
import { matchesCapstone, matchesEducationLevel, questionCohorts, retrieve, type Evidence } from "./retrieve";
import { usableForQuestion } from "./source-validity";
import { matchesExplicitDocumentScope } from "./source-scope";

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
  if (queries.length === 1) {
    return (await lookup(question)).filter(e =>
      matchesExplicitDocumentScope(question, e.title)
      && matchesEducationLevel(question, e.title)
      && matchesCapstone(question, e.title, e.text ?? ""),
    );
  }
  const batches = await Promise.allSettled(queries.map(lookup));
  if (batches.every(batch => batch.status === "rejected")) throw (batches[0] as PromiseRejectedResult).reason;
  const hasExplicitYear = /\b20\d{2}\b/.test(question);
  const isRescuedMydtu = (e: Evidence) =>
    Boolean(e.scope && /\[Hướng dẫn myDTU bản cũ;|\[Hướng dẫn năm 2021;/.test(e.scope));
  const isRescuedHistorical = (e: Evidence) =>
    Boolean(e.scope && /\[Tài liệu đã hết hạn hiệu lực theo ngày ghi nhận;/.test(e.scope));
  const unexpiredActiveScopeKeys = new Set<string>();
  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    for (const e of batch.value) {
      if (
        e.scopeKey &&
        !isRescuedMydtu(e) &&
        !isRescuedHistorical(e) &&
        usableForQuestion({ issued_on: e.issuedOn, effective_from: e.effectiveFrom, effective_until: e.effectiveUntil }, question)
      ) {
        unexpiredActiveScopeKeys.add(e.scopeKey);
      }
    }
  }
  const cohorts = questionCohorts(question);
  const merged = new Map<string, { source: Evidence; rank: number }>();
  const perFacet: Evidence[][] = [];
  for (const batch of batches) {
    if (batch.status !== "fulfilled") continue;
    const candidates = batch.value.filter(e => {
      const sourceCohorts = questionCohorts(e.title);
      const validByDate =
        usableForQuestion({ issued_on: e.issuedOn, effective_from: e.effectiveFrom, effective_until: e.effectiveUntil }, question) ||
        isRescuedMydtu(e) ||
        (!hasExplicitYear && isRescuedHistorical(e) && !(e.scopeKey && unexpiredActiveScopeKeys.has(e.scopeKey)));
      return validByDate
        && matchesExplicitDocumentScope(question, e.title) && matchesEducationLevel(question, e.title) && matchesCapstone(question, e.title, e.text ?? "")
        && (!cohorts.length || !sourceCohorts.length || sourceCohorts.some(c => cohorts.includes(c)));
    });
    if (candidates.length) perFacet.push(candidates);
    candidates.forEach((source, i) => {
      const previous = merged.get(source.chunkId);
      merged.set(source.chunkId, {
        source: previous && previous.source.score >= source.score ? previous.source : source,
        rank: (previous?.rank ?? 0) + 1 / (41 + i),
      });
    });
  }
  // Cân bằng bằng chứng theo từng ý để một tài liệu dài không chiếm hết top 6 của câu hỏi nhiều vế.
  const qNorm = normalize(question);
  const asksFormDoc = /\b(?:mau don|bieu mau|don de nghi|don xin|chu ky|truong thong tin|dien (?:thong tin|don))\b/.test(qNorm)
    && !/\b(?:3197|thong tu 56|quy che dao tao|quy dinh \d+)\b/.test(qNorm);
  const formTopicTerms = qNorm.split(/\s+/).filter(t => t.length >= 2 && !/^(?:mau|don|bieu|can|nhung|thong|tin|va|chu|ky|gi|cua|dtu|sinh|vien|lam|thu|tuc|de|nghi|xin|ket|qua|hoc|tap)$/.test(t));
  const formDocMatchScore = (source: Evidence) => {
    const tNorm = normalize(source.title);
    if (!/\b(?:mau don|bieu mau|don de nghi|don xin)\b/.test(tNorm)) return 0;
    const hits = formTopicTerms.reduce((sum, term) => sum + (tNorm.includes(term) ? 1 : 0), 0);
    return 1 + hits * 2 + (/\b(?:mau don|don de nghi|don xin)\b/.test(tNorm) ? 1 : 0);
  };
  const selected: Evidence[] = [];
  const seen = new Set<string>();
  const docCounts = new Map<string, number>();
  const distinctDocs = new Set([...merged.values()].map(item => item.source.documentId)).size;
  const topSlotCap = distinctDocs >= 2 ? 3 : 6;
  const maxSelected = distinctDocs === 1 ? 16 : 12;
  const tryAdd = (source: Evidence, enforceCap: boolean) => {
    if (seen.has(source.chunkId)) return false;
    const docCount = docCounts.get(source.documentId) ?? 0;
    if (enforceCap && selected.length < 6 && docCount >= topSlotCap) return false;
    seen.add(source.chunkId);
    docCounts.set(source.documentId, docCount + 1);
    selected.push(source);
    return true;
  };
  // Khi câu hỏi nhắm trực tiếp tới mẫu đơn/biểu mẫu/chữ ký, giữ trọn các đoạn của đúng mẫu đơn khớp chủ đề lên đầu trước các quy chế dài từ truy vấn phụ.
  if (asksFormDoc) {
    const formMatches = [...merged.values()]
      .map(item => ({ source: item.source, formScore: formDocMatchScore(item.source), rank: item.rank }))
      .filter(item => item.formScore > 0)
      .sort((a, b) => b.formScore - a.formScore || a.source.page - b.source.page || b.rank - a.rank);
    for (const item of formMatches.slice(0, 6)) {
      tryAdd(item.source, false);
    }
  }
  for (let depth = 0; depth < 2 && selected.length < 6; depth++) {
    for (const list of perFacet) {
      const pick = list.find(item => !seen.has(item.chunkId) && ((docCounts.get(item.documentId) ?? 0) < topSlotCap || selected.length >= 6));
      if (pick) tryAdd(pick, true);
    }
  }
  if (perFacet.length >= 2 && selected.length < maxSelected) {
    for (const list of perFacet) {
      if (selected.length >= maxSelected) break;
      const distinctPick = list.find(item => !seen.has(item.chunkId) && (docCounts.get(item.documentId) ?? 0) === 0);
      if (distinctPick) tryAdd(distinctPick, false);
    }
  }
  const ranked = [...merged.values()].sort((a, b) => b.rank - a.rank).map(r => r.source);
  for (const source of ranked) {
    if (selected.length >= maxSelected) break;
    tryAdd(source, true);
  }
  for (const source of ranked) {
    if (selected.length >= maxSelected) break;
    tryAdd(source, false);
  }
  return selected.slice(0, maxSelected).map((e, i) => ({ ...e, id: `E${i + 1}` }));
}
