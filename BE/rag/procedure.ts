import { rows } from "../db";
import { timeChatStage } from "./chat-timing";
import { documentPages } from "./document-pages";
import type { Turn } from "./dialogue";
import { normalize } from "./parser";
import type { Evidence } from "./retrieve";

export function procedureContinuation(question: string) {
  return /^(?:(?:vay|the|con) )?(?:sau khi|sau do|tiep theo|buoc (?:sau|tiep theo)|after (?:that|i|clicking)|what (?:next|after))\b/.test(normalize(question).trim());
}

export function procedureRequest(question: string) {
  return procedureContinuation(question) ||
    /\b(?:huong dan|thu tuc|quy trinh|cac buoc|tu dau den|lam the nao|lam sao|cach (?:dang ky|nop|tao)|how (?:do|to|can)|steps? to|walk me through)\b/.test(normalize(question));
}

export function procedureQuestion(question: string, history: Turn[]) {
  if (!procedureContinuation(question)) return null;
  const anchor = history.findLast(turn => turn.role === "user" && !procedureContinuation(turn.content));
  return anchor && procedureRequest(anchor.content) ? anchor.content + "\n" + question : null;
}

// Load contiguous pages of the same published revision. Each page keeps its
// own chunk and location so a workflow never cites a neighbouring page for a fact.
export async function procedureEvidence(evidence: Evidence[], question: string, continuation: boolean) {
  const candidates = evidence.filter(item => item.mime === "application/pdf").slice(0, 8);
  const first = candidates[0];
  if (!first) return evidence;
  const sameRevision = candidates.filter(item => item.revisionId === first.revisionId);
  const opening = sameRevision.find(item =>
    /\b(?:buoc|step)\s*1\b/.test(normalize(item.matchedText ?? item.text)));
  const anchor = opening ?? first;
  const ranges = sameRevision.slice(0, 4).map(item => ({
    revisionId: item.revisionId, first: Math.max(1, item.page - 2), last: item.page + 3,
  }));
  const pages = (await timeChatStage("search", "procedure_pages", () => documentPages(ranges))).get(anchor.revisionId);
  if (!pages?.length) return evidence;
  const key = normalize(question);
  const action = continuation && /\b(?:sau khi|after) (?:(?:bam|nhan|chon|click(?:ing)?|i) )?(.+?)(?:\s+(?:thi|lam gi|what|can|tiep theo)\b|[?.!]|$)/.exec(key)?.[1]?.trim();
  const terms = [...new Set(key.split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 4))];
  const score = (text: string) => {
    const key = normalize(text);
    return terms.filter(word => key.includes(word)).length;
  };
  // For a complete workflow prefer its first instruction; a continuation
  // instead starts at the matching action and keeps the pages that follow it.
  const related = pages.filter(page => score(page.text) > 0);
  const maxScore = Math.max(...related.map(page => score(page.text)));
  const start = (!continuation && related.find(page => /\b(?:buoc|step)\s*1\b/.test(normalize(page.text)) && score(page.text) >= maxScore - 2)) ||
    (continuation && action && related.find(page => normalize(page.text).replace(/\s+/g, " ").includes(action))) ||
    (continuation && related.find(page => score(page.text) === maxScore)) ||
    pages.find(page => page.page === anchor.page);
  if (!start) return evidence;
  const firstPage = continuation ? Math.max(1, start.page - 1) : start.page;
  const selected = pages.filter(page => page.page >= firstPage && page.page <= firstPage + 4 && page.text.trim());
  const chunks = await timeChatStage("search", "procedure_page_chunks", () => rows<{ page: number; id: string }>(
    `SELECT c.page, MIN(c.id) AS id FROM chunks c
     JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
     JOIN revisions r ON r.id=c.revision_id AND r.status='published'
     WHERE c.revision_id=? AND d.deleted_at IS NULL AND c.page BETWEEN ? AND ?
     GROUP BY c.page`, anchor.revisionId, firstPage, firstPage + 4,
  ));
  const byPage = new Map(chunks.map(chunk => [chunk.page, chunk.id]));
  const expanded = selected.flatMap(page => {
    const chunkId = byPage.get(page.page);
    if (!chunkId) return [];
    return [{
      ...anchor, id: `J${page.page}`, chunkId, page: page.page, pageEnd: page.page,
      text: page.text, section: "", matchedText: undefined,
    }];
  });
  const used = new Set(expanded.map(page => page.page));
  return [...expanded, ...evidence.filter(item => item.revisionId !== anchor.revisionId || !used.has(item.page))];
}
