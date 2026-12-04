import { AsyncLocalStorage } from "node:async_hooks";

type Stage = "search" | "ai" | "verify";
type Span = { stage: Stage; step: string; offsetMs: number; ms: number; failed: boolean; error?: string };
type Timing = { started: number; spans: Span[]; reason?: string };

const activeTiming = new AsyncLocalStorage<Timing>();
const milliseconds = (value: number) => Math.round(value * 1000) / 1000;

export async function withChatTiming<T>(requestId: string, run: (timing: Timing) => Promise<T>): Promise<T> {
  const timing: Timing = { started: performance.now(), spans: [] };
  try {
    return await activeTiming.run(timing, () => run(timing));
  } finally {
    console.info("chat_stage_timing", JSON.stringify({
      requestId, reason: timing.reason ?? "interrupted",
      totalMs: milliseconds(performance.now() - timing.started), spans: timing.spans,
    }));
  }
}

export async function timeChatStage<T>(stage: Stage, step: string, run: () => Promise<T>): Promise<T> {
  const timing = activeTiming.getStore();
  if (!timing) return run();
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
