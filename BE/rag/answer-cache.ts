import { createHash } from "node:crypto";
import { rows } from "../db";
import { universityDate } from "./date";
import { hasSubstantiveCitedReply, previousAnswerIntent, priorSubstantiveQuestion, type Turn } from "./dialogue";
import { hasAcademicProvider } from "./model";
import type { Answer } from "./answer";
import type { AnswerLanguage } from "./translate-answer";

export const ANSWER_CACHE_LIMIT = 512;
export const ANSWER_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function isAnswerCacheEnabled(): boolean {
  return process.env.ANSWER_CACHE === "1" || (!process.env.NODE_TEST_CONTEXT && process.env.ANSWER_CACHE !== "0");
}

export function isCacheableAnswer(answer: Answer): boolean {
  return answer.status === "answered"
    && answer.citations.length > 0
    && !/unavailable/i.test(answer.reason ?? "");
}

export class AnswerCache {
  private entries = new Map<string, { expires: number; value: Answer }>();
  private inflight = new Map<string, Promise<Answer>>();

  constructor(private limit = ANSWER_CACHE_LIMIT, private ttlMs = ANSWER_CACHE_TTL_MS) {}

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  async getOrCompute(key: string, compute: () => Promise<Answer>, signal?: AbortSignal): Promise<Answer> {
    signal?.throwIfAborted();
    const now = Date.now();
    const cached = this.entries.get(key);
    if (cached) {
      if (cached.expires > now) {
        // Refresh LRU recency on hit.
        this.entries.delete(key);
        this.entries.set(key, cached);
        return structuredClone(cached.value);
      }
      this.entries.delete(key);
    }

    const pending = this.inflight.get(key);
    if (pending) {
      const result = await pending;
      signal?.throwIfAborted();
      return structuredClone(result);
    }

    const promise = Promise.resolve().then(compute);
    this.inflight.set(key, promise);
    try {
      const result = await promise;
      if (isCacheableAnswer(result)) {
        this.entries.delete(key);
        this.entries.set(key, { expires: Date.now() + this.ttlMs, value: structuredClone(result) });
        while (this.entries.size > this.limit) {
          const oldestKey = this.entries.keys().next().value;
          if (oldestKey === undefined) break;
          this.entries.delete(oldestKey);
        }
      }
      signal?.throwIfAborted();
      return structuredClone(result);
    } finally {
      if (this.inflight.get(key) === promise) {
        this.inflight.delete(key);
      }
    }
  }
}

export const responseAnswerCache = new AnswerCache();

export function clearAnswerCache(): void {
  responseAnswerCache.clear();
}

export async function getCorpusVersionSignature(): Promise<{ ok: boolean; sig: string }> {
  try {
    const [docs, faqs] = await Promise.all([
      rows<{
        id: string;
        active_revision: string | null;
        updated_at: string;
        version: number | null;
        status: string | null;
        published_at: string | null;
        effective_from: string | null;
        effective_until: string | null;
      }>(
        `SELECT d.id, d.active_revision, d.updated_at, r.version, r.status, r.published_at, r.effective_from, r.effective_until
         FROM documents d
         LEFT JOIN revisions r ON r.id=d.active_revision AND r.document_id=d.id
         WHERE d.deleted_at IS NULL
         ORDER BY d.id`,
      ),
      rows<{ id: string; updated_at: string; source_chunk: string | null }>(
        `SELECT id, updated_at, source_chunk FROM faqs WHERE status='published' ORDER BY id`,
      ),
    ]);
    const sig = createHash("sha256").update(JSON.stringify([docs, faqs])).digest("hex");
    return { ok: true, sig };
  } catch {
    return { ok: false, sig: "no-db" };
  }
}

export function buildAnswerCacheKey(params: {
  question: string;
  history: Turn[];
  web: boolean;
  documentOnly: boolean;
  effectiveLanguage: Exclude<AnswerLanguage, "auto">;
  corpusSig: string;
}): string {
  const { question, history, web, documentOnly, effectiveLanguage, corpusSig } = params;
  const questionKey = question.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const modeSig = [web ? "1" : "0", documentOnly ? "1" : "0", effectiveLanguage, universityDate()];
  const providerSig = [
    hasAcademicProvider() ? "1" : "0",
    process.env.AI_PRIMARY_PROVIDER ?? "",
    process.env.LLM_PROVIDER ?? "",
    process.env.LLM_BASE_URL ?? "",
    process.env.LLM_MODEL ?? "",
    process.env.LLM_PRIMARY_MODEL ?? "",
    process.env.LLM_HARD_MODEL ?? "",
    process.env.SAVEGATE_BASE_URL ?? "",
    process.env.SAVEGATE_MODEL ?? "",
  ];
  let anchorSig: unknown = "turn1";
  if (history.length > 0 && previousAnswerIntent(question)) {
    const anchor = priorSubstantiveQuestion(history);
    const anchorIdx = anchor ? history.lastIndexOf(anchor) : -1;
    // Key follow-up chips to the anchor question + its primary cited reply so clicking
    // "Giải thích rõ hơn", "Tôi chưa hiểu", and "Cho ví dụ cụ thể" in any order hits cache.
    const primaryReply = history
      .slice(anchorIdx >= 0 ? anchorIdx + 1 : 0)
      .find(hasSubstantiveCitedReply);
    anchorSig = [
      anchor?.content ?? "",
      primaryReply
        ? {
            content: primaryReply.content,
            citations: (primaryReply.citations ?? []).map((citation) => [
              citation.documentId,
              citation.revisionId,
              citation.chunkId,
              citation.version,
              citation.url ?? "",
            ]),
          }
        : null,
    ];
  }
  return createHash("sha256")
    .update(JSON.stringify([questionKey, modeSig, providerSig, anchorSig, corpusSig]))
    .digest("hex");
}
