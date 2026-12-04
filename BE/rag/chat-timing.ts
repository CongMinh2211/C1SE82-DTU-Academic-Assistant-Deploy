import { AsyncLocalStorage } from "node:async_hooks";

type Stage = "search" | "ai" | "verify";
type Span = { stage: Stage; step: string; offsetMs: number; ms: number; failed: boolean };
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
  try {
    const result = await run();
    failed = false;
    return result;
  } finally {
    timing.spans.push({
      stage, step, offsetMs: milliseconds(start - timing.started),
      ms: milliseconds(performance.now() - start), failed,
    });
  }
}
