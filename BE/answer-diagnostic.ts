import { diagnosticKinds, type AnswerDiagnostic, type AnswerDiagnosticKind } from "@/lib/answer-diagnostic";
import {
  failureCauseLabels,
  type ChatQualityTrace,
  type FailureCauseCode,
  type FailureDiagnosis,
} from "@/lib/chat-quality";
import type { Answer } from "./rag/answer";

const prefix = "diag:";

export function traceWithDiagnostic(reason: string, diagnostic?: AnswerDiagnostic) {
  if (!diagnostic) return reason;
  return `${prefix}${diagnostic.kind}:${Buffer.from(JSON.stringify(diagnostic)).toString("base64url")};${reason}`;
}

export function traceDiagnostic(reason: string | null | undefined) {
  const match = /^diag:([a-z_]+):([A-Za-z0-9_-]+);/.exec(reason || "");
  if (!match || !diagnosticKinds.includes(match[1] as AnswerDiagnosticKind)) return { reason };
  try {
    const value = JSON.parse(Buffer.from(match[2], "base64url").toString("utf8")) as AnswerDiagnostic;
    if (value.kind === match[1]) return { diagnostic: value, reason: reason!.slice(match[0].length) };
  } catch { /* Old or malformed records remain readable. */ }
  return { reason };
}

export function diagnoseAnswer(answer: Answer): AnswerDiagnostic | undefined {
  if (answer.diagnostic) return answer.diagnostic;
  if (answer.reason === "grounded_partial") return { kind: "partial" };
  if (answer.reason.startsWith("provider_unavailable"))
    return { kind: "ai_unavailable" };
  if (/^(?:invalid_evidence|grounding_rejected|invalid_document_citation|dialogue_rejected)$/.test(answer.reason))
    return { kind: "answer_unverified" };
  if (answer.status === "clarification") return { kind: "needs_detail" };
  if (/^no_(?:document_)?evidence$/.test(answer.reason))
    return { kind: answer.webStatus === "unavailable" ? "lookup_failed" : "source_missing" };
  if (answer.reason === "insufficient") return { kind: "source_gap" };
  if (answer.status === "error") return { kind: "processing_failed" };
}

export type ParsedTraceReview = {
  attempt?: number;
  complete?: boolean;
  failed: { index: number; reason: string }[];
};

export type ParsedTraceReason = {
  diagnostic?: AnswerDiagnostic;
  reason?: string | null;
  baseReason: string;
  review?: ParsedTraceReview;
  validationErrors: string[];
};

function extractBalancedJson(text: string, braceStart: number): { json: string; end: number } | undefined {
  if (text[braceStart] !== "{") return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = braceStart; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return { json: text.slice(braceStart, i + 1), end: i + 1 };
    }
  }
  return undefined;
}

export function parseTraceReasonMarkers(rawReason: string | null | undefined): ParsedTraceReason {
  const { diagnostic, reason } = traceDiagnostic(rawReason);
  const text = reason || "";
  const baseReason = text.split(";")[0]?.trim() || "";
  let review: ParsedTraceReview | undefined;
  let stripped = text;
  const reviewMarker = /(?:^|;)review:(\{)/.exec(text);
  if (reviewMarker && reviewMarker.index !== undefined) {
    const braceStart = reviewMarker.index + reviewMarker[0].length - 1;
    const extracted = extractBalancedJson(text, braceStart);
    if (extracted) {
      try {
        const parsed = JSON.parse(extracted.json) as {
          attempt?: unknown;
          complete?: unknown;
          failed?: unknown;
        };
        const failed = Array.isArray(parsed.failed)
          ? parsed.failed
              .filter((item): item is { index: number; reason: string } =>
                Boolean(item) && typeof item === "object" && typeof (item as { index?: unknown }).index === "number" && typeof (item as { reason?: unknown }).reason === "string")
          : [];
        review = {
          ...(typeof parsed.attempt === "number" ? { attempt: parsed.attempt } : {}),
          ...(typeof parsed.complete === "boolean" ? { complete: parsed.complete } : {}),
          failed,
        };
      } catch {
        /* Ignore malformed legacy review JSON markers. */
      }
      stripped = `${text.slice(0, reviewMarker.index)}${text.slice(extracted.end)}`;
    }
  }
  const validationErrors: string[] = [];
  const validationMatch = /(?:^|;)validation:([^;]+)/.exec(stripped);
  if (validationMatch?.[1]) {
    for (const part of validationMatch[1].split(",")) {
      const cleaned = part.trim();
      if (cleaned) validationErrors.push(cleaned);
    }
  }
  return { diagnostic, reason, baseReason, review, validationErrors };
}

function expandPageNumbers(page: number, pageEnd?: number): number[] {
  if (!Number.isInteger(page) || page <= 0) return [];
  const end = typeof pageEnd === "number" && Number.isInteger(pageEnd) && pageEnd >= page ? Math.min(pageEnd, page + 40) : page;
  const pages: number[] = [];
  for (let p = page; p <= end; p++) pages.push(p);
  return pages;
}

function formatPagesShort(pages: number[]) {
  if (!pages.length) return "chưa rõ trang";
  if (pages.length <= 5) return `trang ${pages.join(", ")}`;
  return `trang ${pages.slice(0, 4).join(", ")}… (${pages.length} trang)`;
}

export function buildFailureDiagnosis(input: {
  status: string;
  rawReason: string | null | undefined;
  latencyMs?: number | null;
  quality?: Partial<ChatQualityTrace>;
  retrievedFallback?: { title: string; pages: number[]; score?: number }[];
}): FailureDiagnosis | undefined {
  if (["answered", "conversation", "processing"].includes(input.status)) return undefined;

  const parsed = parseTraceReasonMarkers(input.rawReason);
  const retrievalDiag = input.quality?.retrievalDiagnostics;

  const retrievedMap = new Map<string, { title: string; pages: Set<number>; score?: number }>();
  if (retrievalDiag?.matchedPublished?.length) {
    for (const item of retrievalDiag.matchedPublished) {
      const title = item.title?.trim() || "Tài liệu chưa rõ tên";
      const existing = retrievedMap.get(title) ?? { title, pages: new Set<number>() };
      for (const p of expandPageNumbers(item.page, item.pageEnd)) existing.pages.add(p);
      if (typeof item.score === "number" && Number.isFinite(item.score)) {
        existing.score = existing.score === undefined ? item.score : Math.max(existing.score, item.score);
      }
      retrievedMap.set(title, existing);
    }
  } else if (input.retrievedFallback?.length) {
    for (const item of input.retrievedFallback) {
      const title = item.title?.trim() || "Tài liệu chưa rõ tên";
      const existing = retrievedMap.get(title) ?? { title, pages: new Set<number>() };
      for (const p of item.pages) {
        if (Number.isInteger(p) && p > 0) existing.pages.add(p);
      }
      if (typeof item.score === "number" && Number.isFinite(item.score)) {
        existing.score = existing.score === undefined ? item.score : Math.max(existing.score, item.score);
      }
      retrievedMap.set(title, existing);
    }
  }

  const retrievedDocuments = [...retrievedMap.values()].map((entry) => ({
    title: entry.title,
    pages: [...entry.pages].sort((a, b) => a - b),
    ...(entry.score !== undefined ? { score: entry.score } : {}),
  }));

  const fetchedPages: { title: string; pages: number[] }[] = Array.isArray(retrievalDiag?.fetchedPages)
    ? retrievalDiag.fetchedPages.map((entry) => ({
        title: entry.title,
        pages: [...new Set(entry.pages.filter((p) => Number.isInteger(p) && p > 0))].sort((a, b) => a - b),
      }))
    : retrievedDocuments.map((doc) => ({ title: doc.title, pages: doc.pages }));

  const rawSpans = Array.isArray(input.quality?.spans) ? input.quality.spans : [];
  const steps: FailureDiagnosis["stageTimings"]["steps"] = rawSpans
    .filter((s): s is { stage: "search" | "ai" | "verify"; step: string; ms: number; failed: boolean; error?: string } =>
      s.stage === "search" || s.stage === "ai" || s.stage === "verify")
    .map((s) => ({
      stage: s.stage,
      step: s.step,
      ms: Math.round((Number(s.ms) || 0) * 1000) / 1000,
      failed: Boolean(s.failed),
      ...(s.error ? { error: s.error } : {}),
    }));

  const searchMs = Math.round(steps.filter((s) => s.stage === "search").reduce((acc, s) => acc + s.ms, 0));
  const aiMs = Math.round(steps.filter((s) => s.stage === "ai").reduce((acc, s) => acc + s.ms, 0));
  const verifyMs = Math.round(steps.filter((s) => s.stage === "verify").reduce((acc, s) => acc + s.ms, 0));
  const totalMs =
    typeof input.latencyMs === "number" && Number.isFinite(input.latencyMs) && input.latencyMs >= 0
      ? Math.round(input.latencyMs)
      : searchMs + aiMs + verifyMs;

  const validationErrors = [
    ...new Set([...(input.quality?.validationErrors ?? []), ...parsed.validationErrors]),
  ];
  const reviewFailed = input.quality?.reviewFailed?.length
    ? input.quality.reviewFailed
    : (parsed.review?.failed ?? []);

  const matchedDocs = retrievedDocuments.length;
  const baseStep = (step: string) => step.split(":")[0] || step;
  const succeededBaseSteps = new Set(
    steps.filter((s) => !s.failed).map((s) => baseStep(s.step)),
  );
  const hasDraftSuccess =
    succeededBaseSteps.has("grounded_draft") || succeededBaseSteps.has("grounded_draft_hard");
  const failedModelStep = steps.find((s) => {
    if (!s.failed || s.error === "aborted") return false;
    if (s.stage !== "ai" && !(s.stage === "verify" && s.step !== "citation_contract" && s.step !== "indexed_schedule_rows")) {
      return false;
    }
    const base = baseStep(s.step);
    if (succeededBaseSteps.has(base)) return false;
    if (hasDraftSuccess && (base === "plan" || base === "replan" || base === "translate_query")) return false;
    return true;
  });
  const isModelCallError =
    input.status === "error" ||
    /^(?:provider_unavailable|chat_timeout|retrieval_or_provider_failure|interrupted|cancelled)\b/.test(parsed.baseReason) ||
    /\b(?:provider_unavailable|chat_timeout|retrieval_or_provider_failure|interrupted)\b/.test(parsed.reason || "") ||
    parsed.diagnostic?.kind === "ai_unavailable" ||
    parsed.diagnostic?.kind === "processing_failed" ||
    Boolean(failedModelStep);

  const isDocumentNotFound =
    matchedDocs === 0 ||
    retrievalDiag?.outcome === "no_matching_source" ||
    retrievalDiag?.outcome === "unpublished_pending" ||
    /^(?:no_evidence|no_document_evidence|dated_event_source_missing)\b/.test(parsed.baseReason);

  const isGapOnlyValidationError = (err: string) =>
    err.endsWith(":unresolved_source_gap") || err === "missing_documented_result_list";
  const hasDraftValidationError = validationErrors.some(
    (err) => !isGapOnlyValidationError(err) && err !== "no_structured_draft",
  );
  const hasOnlyGapValidationError =
    validationErrors.length > 0 && validationErrors.every(isGapOnlyValidationError);
  const hasVerifierRejection =
    reviewFailed.length > 0 || (parsed.review?.complete === false && !hasOnlyGapValidationError);
  const hasReasonRejection =
    /^(?:invalid_evidence|grounding_rejected|invalid_document_citation|dialogue_rejected)\b/.test(parsed.baseReason) ||
    parsed.diagnostic?.kind === "answer_unverified";

  const isSufficientSourcesWrongDraft =
    matchedDocs > 0 && (hasReasonRejection || hasDraftValidationError || hasVerifierRejection);

  let cause: FailureCauseCode;
  if (isModelCallError) {
    cause = "model_call_error";
  } else if (isDocumentNotFound) {
    cause = "document_not_found";
  } else if (isSufficientSourcesWrongDraft) {
    cause = "sufficient_sources_wrong_draft";
  } else {
    cause = "right_file_missing_pages";
  }

  let summary = "";
  if (cause === "model_call_error") {
    const stepDetail = failedModelStep
      ? `bước ${failedModelStep.step} (${failedModelStep.error || "failed"})`
      : parsed.baseReason || "lỗi gọi mô hình";
    summary = `Quá trình gọi AI/kiểm chứng gặp sự cố tại ${stepDetail}.`;
  } else if (cause === "document_not_found") {
    const unpublished = retrievalDiag?.unpublishedMatches?.length
      ? ` Tài liệu liên quan chưa xuất bản: ${retrievalDiag.unpublishedMatches.map((m) => `${m.title} (${m.status})`).join(", ")}.`
      : "";
    const missingScope = retrievalDiag?.missingScope || parsed.diagnostic?.missing;
    const scopeNote = missingScope ? ` Phạm vi còn thiếu: ${missingScope}.` : "";
    const availableNote = retrievalDiag?.availableScopes?.length
      ? ` Phạm vi hiện có: ${retrievalDiag.availableScopes.join(", ")}.`
      : "";
    summary = `Không tìm thấy tài liệu đã xuất bản phù hợp với câu hỏi.${scopeNote}${availableNote}${unpublished}`;
  } else if (cause === "sufficient_sources_wrong_draft") {
    const docNames = retrievedDocuments.map((d) => d.title).slice(0, 3).join(", ");
    const reasons: string[] = [];
    if (reviewFailed.length) {
      reasons.push(reviewFailed.map((r) => `nhận định #${r.index + 1}: ${r.reason}`).join("; "));
    } else if (parsed.review?.complete === false) {
      reasons.push("bộ kiểm chứng đánh dấu bản nháp chưa đáp ứng đầy đủ yêu cầu câu hỏi");
    }
    if (validationErrors.length) {
      reasons.push(`lỗi kiểm tra trích dẫn/bản nháp: ${validationErrors.join(", ")}`);
    }
    const detail = reasons.length ? reasons.join(" · ") : `lý do ${parsed.baseReason || "answer_unverified"}`;
    summary = `Đã truy xuất ${matchedDocs} tài liệu (${docNames}) nhưng bản nháp AI bị từ chối (${detail}).`;
  } else {
    const docSummary = retrievedDocuments
      .slice(0, 3)
      .map((d) => `${d.title} (${formatPagesShort(d.pages)})`)
      .join("; ");
    const fetchedSummary = fetchedPages.length
      ? ` Đã đọc ${fetchedPages.slice(0, 3).map((f) => `${f.title}: ${formatPagesShort(f.pages)}`).join("; ")}.`
      : "";
    const missingNote = retrievalDiag?.missingScope || parsed.diagnostic?.missing;
    const gapDetail = missingNote
      ? ` Chi tiết thiếu: ${missingNote}.`
      : validationErrors.length
        ? ` Cảnh báo: ${validationErrors.join(", ")}.`
        : "";
    summary = `Đã tìm thấy tài liệu phù hợp (${docSummary}) nhưng thiếu trang hoặc đoạn chứa thông tin cần trả lời.${fetchedSummary}${gapDetail}`;
  }

  return {
    cause,
    label: failureCauseLabels[cause],
    summary: summary.trim(),
    retrievedDocuments,
    fetchedPages,
    stageTimings: {
      searchMs,
      aiMs,
      verifyMs,
      totalMs,
      steps,
    },
  };
}
