import { diagnosticKinds, type AnswerDiagnostic, type AnswerDiagnosticKind } from "@/lib/answer-diagnostic";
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
