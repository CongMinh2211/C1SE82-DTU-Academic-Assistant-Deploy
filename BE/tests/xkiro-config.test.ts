import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  academicModel,
  hasAcademicProvider,
  llmConservePaidKeys,
  llmHedgeStaggerMs,
  llmMaxOutputTokens,
  llmMaxRetries,
  llmModelSettings,
  llmTemperature,
  modelDeadline,
  remainingModelTime,
  resetProviderHealthForTests,
  withAcademicProvider,
} from "../rag/model";

test("xKiro primary and fallback models retain explicit order and bounded timeout", (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    NODE_ENV: "test",
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test",
    LLM_PRIMARY_MODEL: "openai/gpt-6.1-sol",
    LLM_FAST_MODEL: "openai/gpt-6-luna",
    LLM_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash",
    LLM_SECONDARY_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash-free",
    LLM_TIMEOUT_SECONDS: "60",
    GEMINI_API_KEY: "test",
  };
  const models = academicModel();
  assert.deepEqual(models.map(p => p.id), ["xkiro", "gemini", "xkiro-fallback-1", "xkiro-fallback-2"]);
  assert.equal(models[0].model.id, "custom/openai/gpt-6.1-sol");
  assert.equal(models[0].modelSettings.timeout.stepMs, 60000);
  assert.equal(models[0].fetchOptions?.reasoning_effort, "none");
  assert.equal(academicModel("fast")[0].id, "xkiro");
  assert.equal(academicModel("fast")[0].model.id, "custom/openai/gpt-6-luna");
  assert.equal(academicModel("fast")[0].fetchOptions?.reasoning_effort, "none");
  assert.equal(models[2].fetchOptions?.reasoning_effort, "none");
  assert.equal(models[3].fetchOptions?.reasoning_effort, "low");
  process.env.LLM_REASONING_EFFORT = "low";
  assert.equal(academicModel()[0].fetchOptions?.reasoning_effort, "low");
  process.env.LLM_BASE_URL = "https://example.com/v1";
  assert.throws(() => academicModel(), /Invalid xKiro base URL/);
});

test("LLM_TEMPERATURE, LLM_MAX_OUTPUT_TOKENS, and LLM_MAX_RETRIES are parsed safely", (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    NODE_ENV: "test",
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test",
    LLM_TEMPERATURE: "0.2",
    LLM_MAX_OUTPUT_TOKENS: "2048",
    LLM_MAX_RETRIES: "2",
  };
  assert.equal(hasAcademicProvider(), true);
  assert.equal(llmTemperature(), 0.2);
  assert.equal(llmMaxOutputTokens(2000, true), 2048);
  assert.equal(llmMaxOutputTokens(850, false), 850);
  assert.equal(llmMaxRetries(), 2);
  assert.deepEqual(llmModelSettings(2000, true), { maxOutputTokens: 2048, maxRetries: 0, temperature: 0.2 });

  process.env.LLM_TEMPERATURE = "9";
  process.env.LLM_MAX_OUTPUT_TOKENS = "10";
  process.env.LLM_MAX_RETRIES = "99";
  assert.equal(llmTemperature(), undefined);
  assert.equal(llmMaxOutputTokens(2000, true), 2000);
  assert.equal(llmMaxRetries(), 3);
});

test("xKiro reasoning primary does not prematurely hedge backup while failing over immediately on error", async () => {
  let backupCalls = 0;
  const primary = {
    id: "xkiro",
    model: { id: "custom/openai/gpt-6.1-sol" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
  };
  const backup = {
    id: "gemini",
    model: { id: "custom/gemini-2.5-flash" as const, url: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };

  // Slow reasoning primary finishing in 200ms within 20s phase must NOT trigger backup.
  const ok = await withAcademicProvider("ai", "grounded_draft", modelDeadline(20_000), async (provider, signal) => {
    if (provider.id === "gemini") {
      backupCalls++;
      return "backup";
    }
    await delay(200, undefined, { signal });
    return "primary";
  }, [primary, backup]);
  assert.equal(ok, "primary");
  assert.equal(backupCalls, 0);

  // Immediate error on primary must still fail over immediately to backup.
  const failover = await withAcademicProvider("ai", "grounded_draft", modelDeadline(20_000), async (provider) => {
    if (provider.id === "xkiro") throw Object.assign(new Error("service unavailable"), { statusCode: 503 });
    backupCalls++;
    return "backup-recovered";
  }, [primary, backup]);
  assert.equal(failover, "backup-recovered");
  assert.equal(backupCalls, 1);
});

test("reserve starts when backup fails while primary is still running", async () => {
  const config = { id: "custom/test" as const, url: "https://example.invalid/v1", apiKey: "test", api: "chat" as const };
  const providers = ["primary", "backup", "reserve"].map(id => ({ id, model: config, maxRetries: 0, modelSettings: { timeout: { stepMs: 100 } } }));
  const calls: string[] = [];
  const result = await withAcademicProvider("ai", "reserve-live", modelDeadline(6000), async (provider, signal) => {
    calls.push(provider.id);
    if (provider.id === "primary") { await delay(2500, undefined, { signal }); return "late"; }
    if (provider.id === "backup") throw Object.assign(new Error("unavailable"), { statusCode: 503 });
    return "recovered";
  }, providers, 3000);
  assert.equal(result, "recovered");
  assert.deepEqual(calls, ["primary", "backup", "reserve"]);
});

test("adaptive slow-primary demotion places faster backup first after 2 hedged losses while keeping primary as fallback", async (t) => {
  const prevThreshold = process.env.LLM_SLOW_DEMOTE_MS;
  process.env.LLM_SLOW_DEMOTE_MS = "60";
  resetProviderHealthForTests();
  t.after(() => {
    resetProviderHealthForTests();
    if (prevThreshold === undefined) delete process.env.LLM_SLOW_DEMOTE_MS;
    else process.env.LLM_SLOW_DEMOTE_MS = prevThreshold;
  });

  const slowPrimary = {
    id: "slow-xkiro",
    model: { id: "custom/openai/gpt-6-luna" as const, url: "https://example.invalid/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };
  const fastBackup = {
    id: "fast-gemini",
    model: { id: "custom/gemini-2.5-flash" as const, url: "https://example.invalid/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };

  let backupFail = false;
  const run = async (provider: { id: string }, signal: AbortSignal) => {
    if (provider.id === "slow-xkiro") {
      if (!backupFail) await delay(5000, undefined, { signal });
      return "from-primary";
    }
    if (backupFail) throw Object.assign(new Error("backup_error"), { statusCode: 503 });
    await delay(10, undefined, { signal });
    return "from-backup";
  };

  // Two slow primary hedges trigger 90s demotion on the 3rd call.
  assert.equal(await withAcademicProvider("ai", "plan", modelDeadline(6000), run, [slowPrimary, fastBackup]), "from-backup");
  assert.equal(await withAcademicProvider("ai", "plan", modelDeadline(6000), run, [slowPrimary, fastBackup]), "from-backup");

  const thirdOrder: string[] = [];
  const res3 = await withAcademicProvider("ai", "plan", modelDeadline(6000), async (p, s) => {
    thirdOrder.push(p.id);
    return run(p, s);
  }, [slowPrimary, fastBackup]);
  assert.equal(res3, "from-backup");
  assert.deepEqual(thirdOrder, ["fast-gemini"]);

  // Demoted slow primary remains available if fastBackup errors.
  backupFail = true;
  const fourthOrder: string[] = [];
  const res4 = await withAcademicProvider("ai", "plan", modelDeadline(6000), async (p, s) => {
    fourthOrder.push(p.id);
    return run(p, s);
  }, [slowPrimary, fastBackup]);
  assert.equal(res4, "from-primary");
  assert.deepEqual(fourthOrder, ["fast-gemini", "slow-xkiro"]);
});

test("LLM_CONSERVE_PAID_KEYS prioritizes xKiro fallbacks before Gemini and keeps LLM_PRIMARY_MODEL out of fast role", (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    NODE_ENV: "test",
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test",
    LLM_PRIMARY_MODEL: "openai/gpt-6.1-sol",
    LLM_FAST_MODEL: "deepseek/deepseek-v4.1-flash-free",
    LLM_FALLBACK_MODEL: "qwen/qwen3.7-flash:free",
    LLM_SECONDARY_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash",
    LLM_CONSERVE_PAID_KEYS: "true",
    GEMINI_API_KEY: "test",
    GEMINI_FALLBACK_MODEL: "gemini-2.5-flash-lite",
  };
  assert.equal(llmConservePaidKeys(), true);

  const reasoning = academicModel("reasoning");
  assert.deepEqual(reasoning.map(p => p.id), [
    "xkiro",
    "xkiro-fallback-1",
    "xkiro-fallback-2",
    "gemini",
    "gemini-fallback",
  ]);
  assert.equal(reasoning[0].model.id, "custom/openai/gpt-6.1-sol");
  assert.equal(reasoning[0].fetchOptions?.reasoning_effort, "none");
  assert.equal(reasoning[1].model.id, "custom/qwen/qwen3.7-flash:free");
  assert.equal(reasoning[1].fetchOptions?.reasoning_effort, "low");
  assert.equal(reasoning[2].model.id, "custom/deepseek/deepseek-v4.1-flash");
  assert.equal(reasoning[2].fetchOptions?.reasoning_effort, "none");

  const fast = academicModel("fast");
  assert.deepEqual(fast.map(p => p.id), [
    "xkiro",
    "xkiro-fallback-1",
    "xkiro-fallback-2",
    "gemini",
    "gemini-fallback",
  ]);
  assert.equal(fast[0].model.id, "custom/deepseek/deepseek-v4.1-flash-free");
  assert.equal(fast[0].fetchOptions?.reasoning_effort, "low");
  assert.ok(!fast.some(p => p.model.id === "custom/openai/gpt-6.1-sol"));

  // Even when LLM_FAST_MODEL is unset, conservation mode falls back to free/fallback models before LLM_PRIMARY_MODEL.
  delete process.env.LLM_FAST_MODEL;
  const fastWithoutEnv = academicModel("fast");
  assert.equal(fastWithoutEnv[0].model.id, "custom/qwen/qwen3.7-flash:free");
  assert.ok(!fastWithoutEnv.some(p => p.model.id === "custom/openai/gpt-6.1-sol"));

  // Verify supportsNone / reasoning_effort for Pro and flash models.
  process.env.LLM_PRIMARY_MODEL = "qwen/qwen3.8-max";
  assert.equal(academicModel("reasoning")[0].fetchOptions?.reasoning_effort, "low");
  process.env.LLM_PRIMARY_MODEL = "z-ai/glm-5.3-flash";
  assert.equal(academicModel("reasoning")[0].fetchOptions?.reasoning_effort, "low");
  process.env.LLM_PRIMARY_MODEL = "google/gemini-3.8-flash";
  assert.equal(academicModel("reasoning")[0].fetchOptions?.reasoning_effort, "low");

  // Explicit false preserves default ordering (Gemini ahead of xkiro-fallback-*).
  process.env.LLM_CONSERVE_PAID_KEYS = "false";
  assert.equal(llmConservePaidKeys(), false);
  assert.deepEqual(academicModel("reasoning").map(p => p.id), [
    "xkiro",
    "gemini",
    "gemini-fallback",
    "xkiro-fallback-1",
    "xkiro-fallback-2",
  ]);
});

test("isSlowReasoningPrimary treats -free and :free models as non-slow-reasoning while keeping Pro reasoning slow", async () => {
  const freeMinus = {
    id: "xkiro",
    model: { id: "custom/vendor/model-free" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
    fetchOptions: { reasoning_effort: "low" },
  };
  const freeColon = {
    ...freeMinus,
    model: { id: "custom/qwen/qwen3.7-flash:free" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
  };
  const backup = {
    id: "xkiro-fallback-1",
    model: { id: "custom/deepseek/deepseek-v4.1-flash" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
  };

  for (const primary of [freeMinus, freeColon]) {
    const start = Date.now();
    const res = await withAcademicProvider("ai", "grounded_draft", modelDeadline(7_000), async (provider, signal) => {
      if (provider.id === backup.id) return "hedged-fast";
      await delay(6_000, undefined, { signal }).catch(() => {});
      return "late";
    }, [primary, backup]);
    assert.equal(res, "hedged-fast");
    // Non-slow primary hedges by <= 3.2s instead of waiting 15s like slow reasoning models.
    assert.ok(Date.now() - start < 4_500);
  }
});

test("LLM_CONSERVE_PAID_KEYS disables speculative hedging onto paid direct keys and reserves Gemini for last resort", async (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    ...old,
    LLM_CONSERVE_PAID_KEYS: "true",
  };
  resetProviderHealthForTests();

  const xkiro = {
    id: "xkiro",
    model: { id: "custom/openai/gpt-6.1-sol" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
  };
  const gemini = {
    id: "gemini",
    model: { id: "custom/gemini-2.5-flash" as const, url: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };

  let geminiCalls = 0;
  // Primary takes 3.6s (> normal 3.2s stagger) — must NOT speculatively trigger Gemini in conservation mode.
  const noHedge = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider, signal) => {
    if (provider.id === "gemini") {
      geminiCalls++;
      return "gemini";
    }
    await delay(3_500, undefined, { signal });
    return "xkiro-ok";
  }, [xkiro, gemini]);
  assert.equal(noHedge, "xkiro-ok");
  assert.equal(geminiCalls, 0);

  // Full 4-provider chain: xkiro -> xkiro-fallback-1 -> xkiro-fallback-2 -> gemini (4th).
  const fb1 = { ...xkiro, id: "xkiro-fallback-1" };
  const fb2 = { ...xkiro, id: "xkiro-fallback-2" };
  const seen: string[] = [];
  const savedByFallback2 = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    seen.push(provider.id);
    if (provider.id === "xkiro" || provider.id === "xkiro-fallback-1") {
      throw Object.assign(new Error("unavailable"), { statusCode: 503 });
    }
    return provider.id;
  }, [xkiro, fb1, fb2, gemini]);
  assert.equal(savedByFallback2, "xkiro-fallback-2");
  assert.deepEqual(seen, ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2"]);

  // If all 3 xKiro providers fail, Gemini reserve still rescues the request.
  seen.length = 0;
  const savedByGemini = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    seen.push(provider.id);
    if (provider.id !== "gemini") {
      throw Object.assign(new Error("outage"), { statusCode: 503 });
    }
    return "gemini-reserve";
  }, [xkiro, fb1, fb2, gemini]);
  assert.equal(savedByGemini, "gemini-reserve");
  assert.deepEqual(seen, ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);

  process.env.LLM_HEDGE_STAGGER_MS = "off";
  process.env.LLM_FAST_HEDGE_STAGGER_MS = "0";
  assert.equal(llmHedgeStaggerMs(false), "off");
  assert.equal(llmHedgeStaggerMs(true), "off");
  process.env.LLM_FAST_HEDGE_STAGGER_MS = "4500";
  assert.equal(llmHedgeStaggerMs(true), 4500);
});

test("stalled primary timeout is capped below phase deadline to reserve fallback execution time", async (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    ...old,
    LLM_CONSERVE_PAID_KEYS: "true",
  };
  resetProviderHealthForTests();

  const primary = {
    id: "xkiro",
    model: { id: "custom/openai/gpt-6.1-sol" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
  };
  const backup = {
    id: "gemini",
    model: { id: "custom/gemini-2.5-flash" as const, url: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };

  let primaryRemainingAtStart = 0;
  let backupRemainingAtStart = 0;
  const phase = modelDeadline(9_500);
  const result = await withAcademicProvider("ai", "plan", phase, async (provider, signal) => {
    if (provider.id === "xkiro") {
      primaryRemainingAtStart = remainingModelTime(signal);
      return await new Promise<string>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    backupRemainingAtStart = remainingModelTime(signal);
    return "backup-after-primary-cap";
  }, [primary, backup]);

  assert.equal(result, "backup-after-primary-cap");
  // Primary budget must be capped below the 9,500ms phase (reserving ~5,000ms for backup).
  assert.ok(primaryRemainingAtStart > 3_500 && primaryRemainingAtStart <= 4_550, `expected capped primary budget, got ${primaryRemainingAtStart}`);
  assert.ok(backupRemainingAtStart >= 4_000, `expected >= 4000ms reserved for backup, got ${backupRemainingAtStart}`);
});

test("LLM_CONSERVE_PAID_KEYS suppresses paid-backup hedging even when LLM_FAST_HEDGE_STAGGER_MS=4000 is set", async (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    ...old,
    LLM_CONSERVE_PAID_KEYS: "true",
    LLM_FAST_HEDGE_STAGGER_MS: "4000",
    LLM_HEDGE_STAGGER_MS: "15000",
  };
  resetProviderHealthForTests();

  const xkiroFast = {
    id: "xkiro",
    model: { id: "custom/deepseek/deepseek-v4.1-flash-free" as const, url: "https://api.xkiro.com/v1", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 60_000 } },
  };
  const gemini = {
    id: "gemini",
    model: { id: "custom/gemini-2.5-flash" as const, url: "https://generativelanguage.googleapis.com/v1beta/openai", apiKey: "test", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  };

  let geminiCalls = 0;
  const result = await withAcademicProvider("verify", "grounded_answer", modelDeadline(12_000), async (provider, signal) => {
    if (provider.id === "gemini") {
      geminiCalls++;
      return "gemini-hedged";
    }
    // Exceeds LLM_FAST_HEDGE_STAGGER_MS=4000; Gemini must NOT be speculatively called.
    await delay(4_150, undefined, { signal });
    return "xkiro-ok";
  }, [xkiroFast, gemini]);
  assert.equal(result, "xkiro-ok");
  assert.equal(geminiCalls, 0);

  // Immediate HTTP error on xKiro still fails over to Gemini.
  const failover = await withAcademicProvider("verify", "grounded_answer", modelDeadline(12_000), async (provider) => {
    if (provider.id === "xkiro") throw Object.assign(new Error("unavailable"), { statusCode: 503 });
    geminiCalls++;
    return "gemini-failover";
  }, [xkiroFast, gemini]);
  assert.equal(failover, "gemini-failover");
  assert.equal(geminiCalls, 1);
});

test("academicModel('hard') escalates to LLM_HARD_MODEL and free-model failures fail over across all 4+ candidates without shared cooldown", async (t) => {
  const old = process.env;
  t.after(() => { process.env = old; });
  process.env = {
    NODE_ENV: "test",
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test",
    LLM_PRIMARY_MODEL: "qwen/qwen3.8-max:free",
    LLM_FAST_MODEL: "qwen/qwen3.8-omni-flash:free",
    LLM_FALLBACK_MODEL: "qwen/qwen3.7-max:free",
    LLM_SECONDARY_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash",
    LLM_HARD_MODEL: "qwen/qwen3.8-max",
    LLM_CONSERVE_PAID_KEYS: "true",
    GEMINI_API_KEY: "test",
  };
  resetProviderHealthForTests();

  const hard = academicModel("hard");
  assert.deepEqual(hard.map(p => p.id), ["xkiro-hard", "xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);
  assert.equal(hard[0].model.id, "custom/qwen/qwen3.8-max");
  assert.equal(hard[0].fetchOptions?.reasoning_effort, "low");
  assert.equal(hard[1].model.id, "custom/qwen/qwen3.8-max:free");
  assert.equal(hard[1].fetchOptions?.reasoning_effort, "low");

  const reasoning = academicModel("reasoning");
  assert.deepEqual(reasoning.map(p => p.id), ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);
  assert.equal(reasoning[0].model.id, "custom/qwen/qwen3.8-max:free");

  const fast = academicModel("fast");
  assert.equal(fast[0].model.id, "custom/qwen/qwen3.8-omni-flash:free");
  assert.equal(fast[0].fetchOptions?.reasoning_effort, "low");

  // When LLM_HARD_MODEL is unset or matches LLM_PRIMARY_MODEL, "hard" falls back to "reasoning".
  process.env.LLM_HARD_MODEL = "qwen/qwen3.8-max:free";
  assert.deepEqual(academicModel("hard").map(p => p.id), ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);
  delete process.env.LLM_HARD_MODEL;
  assert.deepEqual(academicModel("hard").map(p => p.id), ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);

  // Empty output (undefined), 404, 429, and 503 fail over through all 4 providers to Gemini,
  // and a 404 on xkiro cools down ONLY xkiro (not xkiro-fallback-1 / xkiro-fallback-2).
  const calls1: string[] = [];
  const res1 = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    calls1.push(provider.id);
    if (provider.id === "xkiro") throw Object.assign(new Error("not found"), { statusCode: 404 });
    if (provider.id === "xkiro-fallback-1") return undefined;
    if (provider.id === "xkiro-fallback-2") throw Object.assign(new Error("rate limit"), { statusCode: 429 });
    return "gemini-recovered";
  }, reasoning);
  assert.equal(res1, "gemini-recovered");
  assert.deepEqual(calls1, ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);

  // Next call skips cooled-down xkiro (404) but still tries xkiro-fallback-1 before Gemini.
  const calls2: string[] = [];
  const res2 = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    calls2.push(provider.id);
    if (provider.id === "xkiro-fallback-1") return "fallback-1-healthy";
    return "unexpected";
  }, reasoning);
  assert.equal(res2, "fallback-1-healthy");
  assert.deepEqual(calls2, ["xkiro-fallback-1"]);

  // If both primary and backup hang silently, backup still reserves time for reserve.
  resetProviderHealthForTests();
  const hangCalls: string[] = [];
  const resHang = await withAcademicProvider("ai", "plan", modelDeadline(12_000), async (provider, signal) => {
    hangCalls.push(provider.id);
    if (provider.id === "xkiro" || provider.id === "xkiro-fallback-1") {
      return await new Promise<string>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    return `saved-by-${provider.id}`;
  }, reasoning);
  assert.equal(resHang, "saved-by-xkiro-fallback-2");
  assert.deepEqual(hangCalls, ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2"]);
});

test("5-model xKiro rotation pool alternates per call, cools down 429/503 slot immediately, and fails over through all 5 + Gemini", async (t) => {
  const old = process.env;
  t.after(() => {
    process.env = old;
    resetProviderHealthForTests();
  });
  process.env = {
    NODE_ENV: "test",
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test",
    LLM_CONSERVE_PAID_KEYS: "true",
    LLM_HARD_MODEL: "qwen/qwen3.8-max",
    LLM_ROTATION_MODELS: [
      "deepseek/deepseek-v4.1-flash-1214",
      "qwen/qwen3.8-max",
      "google/gemini-3.8-flash",
      "openai/gpt-6.1-sol",
      "z-ai/glm-5.3-flash",
    ].join(","),
    LLM_FAST_ROTATION_MODELS: [
      "deepseek/deepseek-v4.1-flash-1214",
      "openai/gpt-6-luna",
      "z-ai/glm-5.3-flash",
      "google/gemini-3.8-flash",
    ].join(","),
    GEMINI_API_KEY: "test-gemini",
  };
  resetProviderHealthForTests();
  assert.equal(hasAcademicProvider(), true);

  // Round-robin rotation across all 5 reasoning models, then wraps to #1.
  const firstModels: string[] = [];
  for (let i = 0; i < 6; i++) {
    const list = academicModel("reasoning");
    assert.equal(list.length, 6);
    assert.equal(list[5].id, "gemini");
    firstModels.push(list[0].model.id);
    if (i === 0) {
      assert.equal(list[0].id, "xkiro-pool-1");
      assert.equal(list[0].fetchOptions?.reasoning_effort, "none");
      assert.equal(list[1].id, "xkiro-pool-2");
      assert.equal(list[3].fetchOptions?.reasoning_effort, "none");
    }
  }
  assert.deepEqual(firstModels, [
    "custom/deepseek/deepseek-v4.1-flash-1214",
    "custom/qwen/qwen3.8-max",
    "custom/google/gemini-3.8-flash",
    "custom/openai/gpt-6.1-sol",
    "custom/z-ai/glm-5.3-flash",
    "custom/deepseek/deepseek-v4.1-flash-1214",
  ]);

  // Fast role rotates independently.
  assert.equal(academicModel("fast")[0].model.id, "custom/deepseek/deepseek-v4.1-flash-1214");
  assert.equal(academicModel("fast")[0].model.id, "custom/openai/gpt-6-luna");
  assert.equal(academicModel("fast")[0].model.id, "custom/z-ai/glm-5.3-flash");

  // Hard role keeps LLM_HARD_MODEL first without duplicating it.
  const hard = academicModel("hard");
  assert.equal(hard[0].model.id, "custom/qwen/qwen3.8-max");
  assert.equal(hard.filter((p) => p.model.id === "custom/qwen/qwen3.8-max").length, 1);
  assert.equal(hard.length, 6);

  // A 429 on pool-1 fails over to pool-2 and immediately cools down ONLY pool-1 on subsequent calls.
  resetProviderHealthForTests();
  const batch1 = academicModel("reasoning");
  const seen1: string[] = [];
  const res1 = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    seen1.push(provider.id);
    if (provider.id === "xkiro-pool-1") throw Object.assign(new Error("rate limited"), { statusCode: 429 });
    return `ok:${provider.id}`;
  }, batch1);
  assert.equal(res1, "ok:xkiro-pool-2");
  assert.deepEqual(seen1, ["xkiro-pool-1", "xkiro-pool-2"]);

  // Even when the same list has xkiro-pool-1 first, it is skipped while on cooldown.
  const seen2: string[] = [];
  const res2 = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    seen2.push(provider.id);
    return `ok:${provider.id}`;
  }, batch1);
  assert.equal(res2, "ok:xkiro-pool-2");
  assert.deepEqual(seen2, ["xkiro-pool-2"]);

  // If all 5 xKiro pool models fail with 503, Gemini (6th) still rescues the turn.
  resetProviderHealthForTests();
  const batchAll = academicModel("reasoning");
  const seenAll: string[] = [];
  const rescued = await withAcademicProvider("ai", "grounded_draft", modelDeadline(12_000), async (provider) => {
    seenAll.push(provider.id);
    if (provider.id !== "gemini") throw Object.assign(new Error("upstream_overloaded"), { statusCode: 503 });
    return "rescued-by-gemini";
  }, batchAll);
  assert.equal(rescued, "rescued-by-gemini");
  assert.deepEqual(seenAll, [
    "xkiro-pool-1",
    "xkiro-pool-2",
    "xkiro-pool-3",
    "xkiro-pool-4",
    "xkiro-pool-5",
    "gemini",
  ]);
});
