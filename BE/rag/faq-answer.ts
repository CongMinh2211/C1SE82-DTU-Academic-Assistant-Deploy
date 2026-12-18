// Mục đích file: Tìm FAQ đã duyệt trùng câu hỏi và trả lời trực tiếp khi nguồn tham chiếu còn hoạt động.
import { asksForWebEvidence } from "./context";
import { currentlyUsable, usableForQuestion } from "./source-validity";
import { rows } from "../db";
import { normalize } from "./parser";
import type { Answer } from "./answer";
import type { Evidence } from "./retrieve";
import { timeChatStage } from "./chat-timing";

export type ApprovedFaq = {
  aliases?: string[];
  id?: string;
  topic?: string;
  updated_at?: string;
  question: string;
  answer: string;
  chunk_id: string;
  document_id: string;
  revision_id: string;
  title: string;
  version: number;
  page: number;
  page_end: number;
  section: string;
  text: string;
  scope: string;
  source_url: string | null;
  issued_on?: string | null; effective_from?: string | null; effective_until?: string | null; scope_key?: string | null;
};

// Chỉ ghép câu hỏi trùng sau khi chuẩn hóa dấu câu; không đoán ý cho FAQ khác.
export function faqQuestionKey(value: string) {
  // Bỏ dấu và chuyển chữ thường, sau đó thay dấu câu bằng khoảng trắng để so khớp ổn định.
  return normalize(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function faqScopeKey(value: string) {
  const scope = faqQuestionKey(value).replace(/\b(?:hoc ky|hk)\s*(iii|ii|i|[123])\b/g,
    (_, term: string) => "hk" + ({ i: "1", ii: "2", iii: "3" }[term] ?? term))
    .replace(/\bk\s+(\d{2})\b/g, "k$1");
  const courseCodes = [...scope.matchAll(/\b(?:cmu\s+)?([a-z]{2,4})\s+(\d{3})\b/g)].map((m) => `${m[1]}-${m[2]}`);
  const tokens = [...new Set([...(scope.match(/\b(?:k\d{2}|hk[123]|\d+|cmu|psu|pnu|troy|keuka|bachelor)\b/g) ?? []), ...courseCodes])].sort();
  if (/\bbao ve\b/.test(scope)) tokens.push("defense");
  if (/\bcong nhan tot nghiep\b/.test(scope)) tokens.push("recognition");
  return tokens.join(" ");
}

export function matchesFaqQuestion(item: ApprovedFaq, question: string) {
  const key = faqQuestionKey(question);
  return !!key && (faqQuestionKey(item.question) === key ||
    (faqScopeKey(item.question) === faqScopeKey(question) &&
      !!item.aliases?.some(alias => faqQuestionKey(alias) === key)));
}

export function faqEvidence(question: string, candidates: ApprovedFaq[]): Evidence[] {
  const key = faqQuestionKey(question);
  if (!key) return [];
  const exact = candidates.filter((item) => matchesFaqQuestion(item, question) && item.text.trim());
  const matches = exact.length === 1
    ? exact
    : (() => {
        const qTokens = new Set(key.split(" ").filter((t) => t.length >= 2));
        if (qTokens.size < 2) return [];
        return candidates
          .map((item) => {
            const fTokens = faqQuestionKey(item.question).split(" ").filter((t) => t.length >= 2);
            const overlap = fTokens.filter((t) => qTokens.has(t)).length;
            const ratio = fTokens.length ? overlap / Math.max(fTokens.length, qTokens.size) : 0;
            return { item, overlap, ratio };
          })
          .filter((row) => row.item.text.trim() && row.overlap >= 3 && row.ratio >= 0.55)
          .sort((a, b) => b.ratio - a.ratio || b.overlap - a.overlap)
          .slice(0, 2)
          .map((row) => row.item);
      })();
  return matches.map((source, index) => ({
    id: `F${index + 1}`,
    chunkId: source.chunk_id,
    documentId: source.document_id,
    revisionId: source.revision_id,
    title: source.title,
    version: source.version,
    page: source.page,
    pageEnd: source.page_end,
    section: source.section,
    text: source.text,
    scope: source.scope,
    score: 0.055,
    ...(source.source_url ? { url: source.source_url } : {}),
    ...(source.issued_on ? { issuedOn: source.issued_on } : {}),
    ...(source.effective_from ? { effectiveFrom: source.effective_from } : {}),
    ...(source.effective_until ? { effectiveUntil: source.effective_until } : {}),
    ...(source.scope_key ? { scopeKey: source.scope_key } : {}),
  }));
}

export function approvedFaqAnswer(
  question: string,
  candidates: ApprovedFaq[],
): Answer | null {
  // Câu rỗng không thể dùng để xác định FAQ.
  const key = faqQuestionKey(question);
  if (!key) return null;
  // So khớp chính xác sau chuẩn hóa; không dùng FAQ chỉ vì hai câu hỏi gần giống nhau.
  const matches = candidates.filter(
    (item) => matchesFaqQuestion(item, question),
  );
  // Hai câu trả lời khác nhau cho cùng câu hỏi cần được kiểm tra, không chọn ngẫu nhiên.
  if (
    matches.length !== 1 ||
    !matches[0].answer.trim() ||
    !matches[0].text.trim()
  )
    return null;
  // Trả nguyên câu trả lời đã duyệt và gắn đoạn nguồn thay vì gọi mô hình.
  const source = matches[0];
  return {
    content: `${source.answer.trim()} [1]`,
    status: "answered",
    reason: "approved_faq",
    webStatus: "not_needed",
    retrieval: [],
    citations: [
      {
        id: "1",
        chunkId: source.chunk_id,
        documentId: source.document_id,
        revisionId: source.revision_id,
        title: source.title,
        version: source.version,
        page: source.page,
        pageEnd: source.page_end,
        section: source.section,
        quote: source.text,
        scope: source.scope,
        ...(source.issued_on ? { issuedOn: source.issued_on } : {}),
        ...(source.effective_from ? { effectiveFrom: source.effective_from } : {}),
        ...(source.effective_until ? { effectiveUntil: source.effective_until } : {}),
        ...(source.source_url ? { url: source.source_url } : {}),
      },
    ],
  };
}

// A question card can remain useful when its published FAQ is a historical example.
export function currentFaqAnswer(question: string, candidates: ApprovedFaq[], today: string): Answer | null {
  const match = candidates.find(item => matchesFaqQuestion(item, question));
  if (!match || asksForWebEvidence(question) || !usableForQuestion(match, question)) return null;
  const rounds = [...normalize(match.title + "\n" + match.scope + "\n" + match.answer.slice(0, 220))
    .matchAll(/\bdot (?:thang )?(0?[1-9]|1[0-2])[ /-]+(20\d{2})\b/g)];
  const scope = normalize(question);
  if (rounds.some(([, month, year]) => {
    const explicitlyRequested = new RegExp(`\\b(?:thang )?0?${Number(month)}[ /-]+${year}\\b`).test(scope);
    return !explicitlyRequested && `${year}-${month.padStart(2, "0")}` !== today.slice(0, 7);
  })) return null;
  return approvedFaqAnswer(question, candidates);
}

export async function eligibleFaqs() {
  // Chỉ lấy FAQ đã công bố có đoạn nguồn thuộc phiên bản tài liệu hiện đang hoạt động.
  const candidates =
    await rows<ApprovedFaq>(`SELECT f.id,f.question,f.answer,f.topic,f.updated_at,c.id chunk_id,c.document_id,c.revision_id,
    c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.source_url,r.issued_on,r.effective_from,r.effective_until,r.scope_key
    FROM faqs f JOIN chunks c ON c.id=f.source_chunk JOIN revisions r ON r.id=c.revision_id
    JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
    WHERE f.status='published' AND d.deleted_at IS NULL AND r.status='published' ORDER BY f.updated_at DESC`);
  if (!candidates.length) return [];
  const aliases = Map.groupBy(await rows<{ faq_id: string; phrase: string }>(
    "SELECT a.faq_id,a.phrase FROM faq_aliases a JOIN faqs f ON f.id=a.faq_id WHERE f.status='published'",
  ), item => item.faq_id);
  for (const source of candidates)
    source.aliases = aliases.get(source.id!)?.map(item => item.phrase);
  const liveSources = await rows<Pick<ApprovedFaq, "issued_on" | "effective_from" | "effective_until" | "scope_key">>(
    "SELECT r.issued_on,r.effective_from,r.effective_until,r.scope_key FROM revisions r JOIN documents d ON d.active_revision=r.id AND r.document_id=d.id WHERE d.deleted_at IS NULL AND r.status='published' AND r.scope_key IS NOT NULL",
  );
  const newest = new Map<string, string>();
  for (const source of liveSources) {
    if (!source.scope_key || !source.issued_on || !source.effective_from || !source.effective_until || !currentlyUsable(source)) continue;
    if ((newest.get(source.scope_key) || "") < source.issued_on) newest.set(source.scope_key, source.issued_on);
  }
  const grouped = Map.groupBy(candidates, (source) => faqQuestionKey(source.question));
  return candidates.filter((source) => {
    const key = faqQuestionKey(source.question);
    if (!key || grouped.get(key)?.length !== 1 || !source.answer.trim() || !source.text.trim() || !usableForQuestion(source, source.question)) return false;
    if ((!source.effective_from || !source.effective_until) && asksForWebEvidence(source.question)) return false;
    if (/\b20\d{2}\b/.test(source.question) || !source.scope_key) return true;
    const newer = newest.get(source.scope_key);
    return !newer || (!!source.issued_on && source.issued_on >= newer);
  });
}

export function lookupApprovedFaq(question: string) {
  return timeChatStage("search", "approved_faq", () => findApprovedFaq(question));
}

async function findApprovedFaq(question: string) {
  return approvedFaqAnswer(question, await eligibleFaqs());
}

// Only questions backed by a published FAQ and its active revision may guide retrieval.
export function reviewedQuestionExamples(question: string, candidates: Awaited<ReturnType<typeof eligibleFaqs>>) {
  const words = (value: string) => new Set(faqQuestionKey(value).split(" ").filter(w => w.length >= 3));
  const query = words(question);
  return candidates.map(item => {
    const tokens = words(item.question);
    const overlap = [...tokens].filter(t => query.has(t)).length;
    return { question: item.question, score: overlap >= 2 ? overlap / Math.sqrt(query.size * tokens.size) : 0 };
  }).filter(c => c.score >= 0.35).sort((a,b) => b.score - a.score).slice(0, 3).map(c => c.question.slice(0, 250));
}
