import { qualityAxes, qualityStages, type ChatQualityTrace, type QualityAxis, type QualityReview, type QualityStage, type QualitySummary } from "@/lib/chat-quality";
import { rows } from "./db";
import { usageWindow } from "./usage";
import { traceDiagnostic } from "./answer-diagnostic";

export function parseQuality<T>(value?: string | null): T | null {
  try { return value ? JSON.parse(value) as T : null; }
  catch { return null; }
}

export async function qualityReport(days: number): Promise<QualitySummary> {
  const window = usageWindow(days);
  const [sample, feedback] = await Promise.all([
    rows<{ status: string; latency_ms: number | null; reason: string | null; quality_json: string | null; citations_json: string | null }>(
      "SELECT t.status,t.latency_ms,t.reason,t.quality_json,m.citations_json FROM traces t JOIN conversations c ON c.id=t.conversation_id LEFT JOIN messages m ON m.trace_id=t.id AND m.role='assistant' WHERE c.deleted_at IS NULL AND t.status<>'processing' AND t.created_at>=? AND t.created_at<? ORDER BY t.created_at DESC LIMIT 2001", window.start, window.end),
    rows<{ rating: number; review_json: string | null }>(
      "SELECT f.rating,f.review_json FROM feedback f JOIN messages m ON m.id=f.message_id JOIN conversations c ON c.id=m.conversation_id WHERE c.deleted_at IS NULL AND f.created_at>=? AND f.created_at<?", window.start, window.end),
  ]);
  const traceRows = sample.slice(0, 2000);
  const metrics = traceRows.map(row => parseQuality<ChatQualityTrace>(row.quality_json));
  const timings = traceRows.flatMap(row => row.latency_ms === null ? [] : [row.latency_ms]).sort((a,b)=>a-b);
  const quantile = (p: number) => timings[Math.ceil(timings.length * p) - 1] ?? null;
  const reviews = feedback.flatMap(row => {
    const review = parseQuality<QualityReview>(row.review_json);
    return review ? [review] : [];
  });
  const axis = Object.fromEntries(Object.keys(qualityAxes).map(key => {
    const values = reviews.flatMap(review => review.scores?.[key as QualityAxis] ?? []);
    return [key, { pass: values.filter(score => score === "pass").length, total: values.length }];
  })) as QualitySummary["axis"];
  const usage = metrics.flatMap(trace => trace?.usage ?? []);
  const reported = usage.filter(step => step.inputTokens !== null && step.outputTokens !== null);
  const rates = parseQuality<Record<string, { input: number; output: number }>>(process.env.AI_QUALITY_RATES_JSON) || {};
  const priced = reported.flatMap(step => {
    const rate = rates[step.provider + "/" + step.model];
    return rate && Number.isFinite(rate.input) && Number.isFinite(rate.output) && rate.input >= 0 && rate.output >= 0
      ? [(step.inputTokens! * rate.input + step.outputTokens! * rate.output) / 1_000_000] : [];
  });
  return { considered: traceRows.length, sampled: sample.length > traceRows.length,
    measured: timings.length, p50Ms: quantile(.5), p95Ms: quantile(.95),
    errors: traceRows.filter(row => row.status === "error").length,
    insufficient: traceRows.filter(row => row.status === "insufficient").length,
    timeout: traceRows.filter(row => traceDiagnostic(row.reason).reason?.startsWith("chat_timeout")).length,
    providerTimeout: metrics.filter(trace => trace?.spans?.some(span => span.error === "timeout")).length,
    cited: traceRows.filter(row => (parseQuality<unknown[]>(row.citations_json)?.length ?? 0) > 0).length,
    reviewed: reviews.length, helpful: feedback.filter(row => row.rating >= 4).length, ratings: feedback.length,
    axis, failureStages: (Object.keys(qualityStages) as QualityStage[]).map(stage => ({
      stage, count: reviews.filter(review => review.failureStage === stage).length,
    })).filter(entry=>entry.count > 0),
    inputTokens: reported.reduce((sum, step) => sum + (step.inputTokens ?? 0), 0),
    outputTokens: reported.reduce((sum, step) => sum + (step.outputTokens ?? 0), 0),
    reportedSteps: reported.length, pricedSteps: priced.length,
    estimatedUsd: priced.length ? priced.reduce((sum, cost) => sum + cost, 0) : null,
  };
}
