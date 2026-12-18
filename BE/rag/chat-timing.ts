import { AsyncLocalStorage } from "node:async_hooks";

import type { ChatQualityTrace, RetrievalDiagnostics } from "@/lib/chat-quality";
import type { ChatStage } from "@/lib/contracts";

type Stage = "search" | "ai" | "verify";
type Span = { stage: Stage; step: string; offsetMs: number; ms: number; failed: boolean; error?: string };
type Usage = { provider: string; model: string; inputTokens: number | null; outputTokens: number | null };
type Timing = {
  started: number;
  spans: Span[];
  usage: Usage[];
  status?: string;
  reason?: string;
  validationErrors?: string[];
  recoveredValidationErrors?: string[];
  reviewFailed?: { index: number; reason: string }[];
  quality?: Pick<ChatQualityTrace, "routing" | "correction" | "retrievalDiagnostics">;
  onStage?: (stage: ChatStage) => void;
};

const activeTiming = new AsyncLocalStorage<Timing>();
const milliseconds = (value: number) => Math.round(value * 1000) / 1000;

export async function withChatTiming<T>(requestId: string, run: (timing: Timing) => Promise<T>, onStage?: Timing["onStage"]): Promise<T> {
  const timing: Timing = { started: performance.now(), spans: [], usage: [], onStage };
  try {
    return await activeTiming.run(timing, () => run(timing));
  } finally {
    const modelCalls = timing.spans.filter(s => s.stage === "ai" ||
      (s.stage === "verify" && s.step !== "citation_contract" && s.step !== "indexed_schedule_rows")).length;
    console.info("chat_stage_timing", JSON.stringify({
      requestId,
      ...(timing.status ? { status: timing.status } : {}),
      reason: timing.reason ?? "interrupted",
      modelCalls,
      ...(timing.validationErrors?.length ? { validationErrors: timing.validationErrors } : {}),
      ...(timing.recoveredValidationErrors?.length ? { recoveredValidationErrors: timing.recoveredValidationErrors } : {}),
      ...(timing.reviewFailed?.length ? { reviewFailed: timing.reviewFailed } : {}),
      ...(timing.quality?.retrievalDiagnostics ? { retrievalDiagnostics: timing.quality.retrievalDiagnostics } : {}),
      totalMs: milliseconds(performance.now() - timing.started), spans: timing.spans, usage: timing.usage,
    }));
  }
}

export async function timeChatStage<T>(stage: Stage, step: string, run: () => Promise<T>): Promise<T> {
  const timing = activeTiming.getStore();
  if (!timing) return run();
  timing.onStage?.(stage === "search" ? "searching" : stage === "verify" ? "verifying" : /^(?:plan|replan):/.test(step) ? "understanding" : "drafting");
  const start = performance.now();
  let failed = true;
  let error: string | undefined;
  try {
    const result = await run();
    failed = false;
    return result;
  } catch (cause) {
    error = errorLabel(cause);
    throw cause;
  } finally {
    timing.spans.push({
      stage, step, offsetMs: milliseconds(start - timing.started),
      ms: milliseconds(performance.now() - start), failed, error,
    });
  }
}

// Track actual provider-reported tokens. Missing usage is not zero-cost.
export function recordModelUsage(provider: string, model: string, value: unknown) {
  const usage = value as Record<string, unknown> | undefined;
  const count = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
  activeTiming.getStore()?.usage.push({
    provider,
    model: model.replace(/^custom\//, ""),
    inputTokens: count(usage?.inputTokens ?? usage?.promptTokens ?? usage?.prompt_tokens),
    outputTokens: count(usage?.outputTokens ?? usage?.completionTokens ?? usage?.completion_tokens),
  });
}

export function recordChatQuality(patch: Pick<ChatQualityTrace, "routing" | "correction" | "retrievalDiagnostics">) {
  const timing = activeTiming.getStore();
  if (timing) timing.quality = { ...timing.quality, ...patch };
}

export function recordRetrievalDiagnostics(patch: Partial<RetrievalDiagnostics>) {
  const timing = activeTiming.getStore();
  if (!timing) return;
  const current: RetrievalDiagnostics = timing.quality?.retrievalDiagnostics ?? {
    queryCount: 0,
    matchedPublished: [],
    filteredReasons: {},
    unpublishedMatches: [],
  };
  const filteredReasons = { ...current.filteredReasons };
  for (const [reason, count] of Object.entries(patch.filteredReasons ?? {})) {
    filteredReasons[reason] = (filteredReasons[reason] ?? 0) + count;
  }
  const matchedMap = new Map(
    current.matchedPublished.map((item) => [`${item.title}::${item.page}`, item]),
  );
  for (const item of patch.matchedPublished ?? []) {
    const key = `${item.title}::${item.page}`;
    const existing = matchedMap.get(key);
    if (!existing || item.score > existing.score) matchedMap.set(key, item);
  }
  const unpublishedMap = new Map(
    current.unpublishedMatches.map((item) => [`${item.title}::${item.status}`, item]),
  );
  for (const item of patch.unpublishedMatches ?? []) {
    unpublishedMap.set(`${item.title}::${item.status}`, item);
  }
  const fetchedPages: NonNullable<RetrievalDiagnostics["fetchedPages"]> = [];
  const mergeFetched = (entry: NonNullable<RetrievalDiagnostics["fetchedPages"]>[number]) => {
    const title = entry.title.trim();
    const pages = entry.pages.filter((page) => Number.isInteger(page) && page > 0);
    if (!title && !pages.length) return;
    const existing = fetchedPages.find((item) =>
      entry.revisionId && item.revisionId
        ? item.revisionId === entry.revisionId
        : item.title === title,
    );
    if (existing) {
      if (!existing.revisionId && entry.revisionId) existing.revisionId = entry.revisionId;
      if (!existing.title && title) existing.title = title;
      existing.pages = [...new Set([...existing.pages, ...pages])].sort((a, b) => a - b);
    } else {
      fetchedPages.push({
        title,
        pages: [...new Set(pages)].sort((a, b) => a - b),
        ...(entry.revisionId ? { revisionId: entry.revisionId } : {}),
      });
    }
  };
  for (const entry of current.fetchedPages ?? []) mergeFetched(entry);
  for (const entry of patch.fetchedPages ?? []) mergeFetched(entry);
  const availableScopes = [
    ...new Set([...(current.availableScopes ?? []), ...(patch.availableScopes ?? [])].map((s) => s.trim()).filter(Boolean)),
  ].slice(0, 20);
  const missingScope = patch.missingScope ?? current.missingScope;
  timing.quality = {
    ...timing.quality,
    retrievalDiagnostics: {
      queryCount: current.queryCount + (patch.queryCount ?? 0),
      matchedPublished: [...matchedMap.values()].sort((a, b) => b.score - a.score).slice(0, 8),
      filteredReasons,
      unpublishedMatches: [...unpublishedMap.values()].slice(0, 5),
      outcome: patch.outcome ?? current.outcome,
      ...(fetchedPages.length ? { fetchedPages: fetchedPages.slice(0, 20) } : {}),
      ...(availableScopes.length ? { availableScopes } : {}),
      ...(missingScope ? { missingScope } : {}),
    },
  };
}

export function getRetrievalDiagnostics(): RetrievalDiagnostics | undefined {
  return activeTiming.getStore()?.quality?.retrievalDiagnostics;
}

export function qualitySnapshot(timing: Timing, result?: { citations: number; verified: boolean }): ChatQualityTrace {
  const reason = timing.reason || "";
  const baseStep = (step: string) => step.split(":")[0] || step;
  const succeededBaseSteps = new Set(
    timing.spans.filter(span => !span.failed).map(span => baseStep(span.step)),
  );
  const hasDraftSuccess =
    succeededBaseSteps.has("grounded_draft") || succeededBaseSteps.has("grounded_draft_hard");
  const unrecoveredModelFailures = timing.spans.filter(span => {
    if (!span.failed || span.error === "aborted") return false;
    if (span.stage !== "ai" && !(span.stage === "verify" && span.step !== "citation_contract" && span.step !== "indexed_schedule_rows")) {
      return false;
    }
    const base = baseStep(span.step);
    if (succeededBaseSteps.has(base)) return false;
    if (hasDraftSuccess && (base === "plan" || base === "replan" || base === "translate_query")) return false;
    return true;
  });
  const hasProviderFailure =
    /provider|chat_timeout|retrieval_or_provider_failure|interrupted/.test(reason) ||
    unrecoveredModelFailures.some(span => /^(?:timeout|invalid_output|http_429|http_5\d\d|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT)$/.test(span.error ?? ""));
  const hasVerificationFailure =
    /grounding|unverified|invalid_evidence|invalid_document_citation/.test(reason) ||
    Boolean(timing.reviewFailed?.length) ||
    Boolean(timing.validationErrors?.some(error => !error.endsWith(":unresolved_source_gap") && error !== "missing_documented_result_list" && error !== "no_structured_draft"));
  const suspectedStage =
    hasProviderFailure ? "provider" :
    hasVerificationFailure ? "verification" :
    (/source_missing|no_evidence|no_document_evidence|insufficient/.test(reason) ||
      Boolean(timing.validationErrors?.some(error => error.endsWith(":unresolved_source_gap") || error === "missing_documented_result_list"))) && !result?.verified ? "retrieval" :
    reason.includes("dialogue_rejected") ? "generation" : undefined;
  return {
    ...timing.quality,
    spans: timing.spans.slice(0, 40),
    usage: timing.usage.slice(0, 30),
    ...(timing.validationErrors?.length ? { validationErrors: timing.validationErrors.slice(0, 10) } : {}),
    ...(timing.reviewFailed?.length ? { reviewFailed: timing.reviewFailed.slice(0, 5) } : {}),
    ...result,
    suspectedStage,
  };
}

function errorLabel(cause: unknown): string {
  // Error messages and response bodies can contain chat text or credentials.
  for (let depth = 0; depth < 5 && typeof cause === "object" && cause; depth++) {
    const { statusCode, code, name, cause: next } = cause as Record<string, unknown>;
    if (typeof statusCode === "number" && statusCode >= 400 && statusCode <= 599) return `http_${statusCode}`;
    if (name === "TimeoutError" || name === "MastraTimeoutError") return "timeout";
    if (name === "AbortError") return "aborted";
    if (name === "InvalidModelOutput") return "invalid_output";
    if (typeof code === "string" && /^(?:ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT)$/.test(code)) return code;
    cause = next;
  }
  return "error";
}
