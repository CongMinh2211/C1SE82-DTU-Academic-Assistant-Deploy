import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  academicModel,
  hasAcademicProvider,
  llmMaxOutputTokens,
  llmMaxRetries,
  llmModelSettings,
  llmTemperature,
  modelDeadline,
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
