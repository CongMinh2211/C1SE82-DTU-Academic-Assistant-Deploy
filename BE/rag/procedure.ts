import { rows } from "../db";
import { timeChatStage } from "./chat-timing";
import { documentPages } from "./document-pages";
import type { Turn } from "./dialogue";
import { normalize } from "./parser";
import type { Evidence } from "./retrieve";

export function procedureContinuation(question: string) {
  return /^(?:(?:vay|the|con) )?(?:(?:(?:minh|em|toi) )?(?:can|phai|nen) (?:lam|thuc hien) )?(?:sau khi|sau do|tiep theo|buoc (?:gi )?(?:sau|tiep(?: theo)?)|lam gi tiep(?: theo)?|after (?:that|i|clicking)|what(?: is|'s)? (?:the )?next(?: step)?|what (?:next|after))\b/.test(normalize(question).trim());
}

export function procedureRequest(question: string) {
  const text = normalize(question);
  return procedureContinuation(question) ||
    /\b(?:huong dan|thu tuc|quy trinh|(?:cac|nhung|may) buoc|buoc nao|tu dau den|lam the nao|lam sao|cach (?:dang ky|nop|tao)|(?:menu|muc) nao|duong dan menu|how (?:do|to|can)|steps? to|walk me through)\b/.test(text) ||
    /\b(?:dang ky|dk|nop|tao|kich hoat|huy|doi|cap|xin|tra cuu|su dung|dang nhap)\b[^\n?]{0,180}\b(?:nhu the nao|nhu nao|the nao|ra sao|ntn)\b/.test(text);
}

export function procedureQuestion(question: string, history: Turn[]) {
  if (!procedureContinuation(question)) return null;
  const anchor = history.findLast(turn => turn.role === "user" && !procedureContinuation(turn.content));
  return anchor && procedureRequest(anchor.content) ? anchor.content + "\n" + question : null;
}

// Load contiguous pages of the same published revision. Each page keeps its
// own chunk and location so a workflow never cites a neighbouring page for a fact.
export async function procedureEvidence(evidence: Evidence[], question: string, continuation: boolean) {
  const candidates = evidence.filter(item => item.mime === "application/pdf");
  const questionTerms = [...new Set(normalize(question).split(/[^a-z0-9]+/).filter(word => word.length >= 4))];
  const relevance = (item: Evidence) => {
    const title = normalize(item.title), body = normalize(item.text);
    return questionTerms.filter(word => title.includes(word) || body.includes(word)).length
      + (/\b(?:huong dan|guide|manual)\b/.test(title) ? 3 : 0)
      + (/\b(?:buoc|step)\s*\d+\b/.test(body) ? 3 : 0);
  };
  const indexedSection = candidates.find(item => item.id === "M1");
  const first = indexedSection ?? [...candidates].sort((a, b) => relevance(b) - relevance(a))[0];
  if (!first) return evidence;
  const sameRevision = candidates.filter(item => item.revisionId === first.revisionId);
  const opening = sameRevision.find(item =>
    /\b(?:buoc|step)\s*1\b/.test(normalize(item.matchedText ?? item.text)));
  const anchor = opening ?? first;
  const ranges = sameRevision.slice(0, 4).map(item => ({
    revisionId: item.revisionId, first: Math.max(1, item.page - 2), last: item.page + 11,
  }));
  const pages = (await timeChatStage("search", "procedure_pages", () => documentPages(ranges))).get(anchor.revisionId);
  if (!pages?.length) return evidence;
  const key = normalize(question);
  const action = continuation && /\b(?:sau khi|after) (?:(?:bam|nhan|chon|click(?:ing)?|i) )?(.+?)(?:\s+(?:thi|lam gi|what|can|tiep theo)\b|[?.!]|$)/.exec(key)?.[1]?.trim();
  const tokens = key.match(/[a-z0-9]+/g) ?? [];
  const terms = [...new Set(tokens.filter(word => word.length >= 3))];
  const pairs = [...new Set(tokens.slice(0, -1).map((word, i) => word + " " + tokens[i + 1])
    .filter(pair => pair.split(" ").every(word => word.length >= 3)))];
  const score = (text: string) => {
    const key = " " + normalize(text).replace(/[^a-z0-9]+/g, " ").trim() + " ";
    return terms.filter(word => key.includes(" " + word + " ")).length
      + 3 * pairs.filter(pair => key.includes(" " + pair + " ")).length;
  };
  // For a complete workflow prefer its first instruction; a continuation
  // instead starts at the matching action and keeps the pages that follow it.
  const related = pages.filter(page => score(page.text) > 0);
  const maxScore = Math.max(...related.map(page => score(page.text)));
  const headingScore = (text: string) => Math.max(0, ...text.split(/\r?\n/)
    .filter(line => /^\s*(?:[IVX]+\.\s*)?\d+\.\s*[^\d]/i.test(line) && !/\.{3,}/.test(line))
    .map(score));
  const heading = [...related].sort((a, b) => headingScore(b.text) - headingScore(a.text))[0];
  // When continuing a documented workflow, prefer the pages actually cited
  // in the preceding answer over an earlier, unrelated page containing the
  // same common action word. Only published, scope-checked evidence reaches P.
  const priorPages = new Set(sameRevision.filter(item => /^P\d+$/.test(item.id)).map(item => item.page));
  const citedActionPage = continuation && action && related.find(page => priorPages.has(page.page)
    && normalize(page.text).replace(/\s+/g, " ").includes(action));
  const start = (!continuation && indexedSection && pages.find(page => page.page === indexedSection.page)) ||
    (!continuation && heading && headingScore(heading.text) >= 5 && heading) ||
    (!continuation && related.find(page => /\b(?:buoc|step)\s*1\b/.test(normalize(page.text)) && score(page.text) >= maxScore - 2)) ||
    citedActionPage ||
    (continuation && action && related.find(page => normalize(page.text).replace(/\s+/g, " ").includes(action))) ||
    (continuation && related.find(page => score(page.text) === maxScore)) ||
    pages.find(page => page.page === anchor.page);
  if (!start) return evidence;
  const firstPage = continuation ? Math.max(1, start.page - 1) : start.page;
  // A follow-up asks about the next action, not an entire twelve-page guide.
  const lastPage = firstPage + (continuation ? 5 : 11);
  const selected = pages.filter(page => page.page >= firstPage && page.page <= lastPage && page.text.trim());
  const chunks = await timeChatStage("search", "procedure_page_chunks", () => rows<{ page: number; id: string }>(
    `SELECT c.page, MIN(c.id) AS id FROM chunks c
     JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
     JOIN revisions r ON r.id=c.revision_id AND r.status='published'
     WHERE c.revision_id=? AND d.deleted_at IS NULL AND c.page BETWEEN ? AND ?
    GROUP BY c.page`, anchor.revisionId, firstPage, lastPage,
  ));
  const byPage = new Map(chunks.map(chunk => [chunk.page, chunk.id]));
  const expanded = selected.flatMap(page => {
    const chunkId = byPage.get(page.page);
    if (!chunkId) return [];
    const figure = sameRevision.find(item => item.page === page.page && item.figureText)?.figureText;
    return [{
      ...anchor, id: `J${page.page}`, chunkId, page: page.page, pageEnd: page.page,
      text: figure ? page.text + "\n\n[Chữ trong hình đã đối chiếu]\n" + figure : page.text, figureText: figure, section: "", matchedText: undefined,
    }];
  });
  const used = new Set(expanded.map(page => page.page));
  const remaining = evidence.filter(item => item.revisionId !== anchor.revisionId || !used.has(item.page));
  // Keep the companion before long trailing PDF pages can exhaust the model window.
  const companion = remaining.find(item => item.sourceTier === "official" && item.chunkId.startsWith("curated:"));
  return companion ? [...expanded.slice(0, 2), companion, ...expanded.slice(2), ...remaining.filter(item => item !== companion)] : [...expanded, ...remaining];
}

// Keep neighboring pages separate so conditions and exceptions cite the page
// where they actually occur, rather than a different page's metadata.
export async function adjacentQualificationEvidence(evidence: Evidence[]) {
  const anchors = [...new Map(evidence.filter(item => item.mime === "application/pdf" && item.documentId !== "web")
    .slice(0, 6).map(item => [item.revisionId, item])).values()].slice(0, 2);
  if (!anchors.length) return evidence;
  const pages = await timeChatStage("search", "qualification_pages", () => documentPages(anchors.map(item => ({ revisionId: item.revisionId, first: item.page + 1, last: item.page + 1 }))));
  const chunks = await rows<{ revision_id: string; page: number; id: string }>(
    `SELECT c.revision_id,c.page,MIN(c.id) id FROM chunks c JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id JOIN revisions r ON r.id=c.revision_id AND r.status='published' WHERE d.deleted_at IS NULL AND (${anchors.map(() => "(c.revision_id=? AND c.page=?)").join(" OR ")}) GROUP BY c.revision_id,c.page`,
    ...anchors.flatMap(item => [item.revisionId, item.page + 1]),
  );
  const additions: Evidence[] = [];
  for (const anchor of anchors) {
    const page = pages.get(anchor.revisionId)?.find(item => item.page === anchor.page + 1 && item.text.trim());
    const chunk = chunks.find(item => item.revision_id === anchor.revisionId && item.page === page?.page);
    if (!page || !chunk) continue;
    const existing = evidence.find(item => item.revisionId === anchor.revisionId && item.page === page.page);
    additions.push(existing ?? { ...anchor, id: `N${additions.length + 1}`, chunkId: chunk.id, page: page.page, pageEnd: page.page, text: page.text, section: "", matchedText: undefined });
  }
  const result: Evidence[] = [], seen = new Set<string>();
  const add = (item: Evidence) => { if (!seen.has(item.id)) { seen.add(item.id); result.push(item); } };
  for (const item of evidence) {
    add(item);
    for (const addition of additions) if (addition.revisionId === item.revisionId && addition.page === item.page + 1) add(addition);
  }
  return result;
}

// Prefer a matching section heading when retrieval found several stages of the
// same process. Keep stable ordering when the question does not match a heading.
export function prioritizeQuestionSections(evidence: Evidence[], question: string): Evidence[] {
  const words = normalize(question).match(/[a-z0-9]+/g) ?? [];
  const phrases = words.slice(0, -2)
    .map((word, index) => [word, words[index + 1], words[index + 2]].join(" "))
    .filter(phrase => phrase.split(" ").every(word => word.length >= 3));
  if (!phrases.length) return evidence;
  return [...evidence].sort((a, b) => {
    const match = (item: Evidence) => {
      const section = normalize(item.section).replace(/[^a-z0-9]+/g, " ");
      return phrases.filter(phrase => section.includes(phrase)).length;
    };
    return match(b) - match(a);
  });
}
