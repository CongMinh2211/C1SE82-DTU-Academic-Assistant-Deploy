// Mục đích file: Kiểm thử: Thứ tự nhà cung cấp AI và trường hợp thiếu khóa cấu hình.
import test from "node:test";
import assert from "node:assert/strict";
import { academicModel, chatTurnTimeoutMs, groundedAnswerTimeoutMs, groundedDraftBudget, groundedDraftTimeoutMs, modelDeadline, remainingModelTime, withAcademicProvider } from "../../BE/rag/model";

test("ChatGPT plan uses only the loopback bridge and rejects hosted mode", (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = {
    ...original,
    NODE_ENV: "development",
    API_HOST: "127.0.0.1",
    AI_PRIMARY_PROVIDER: "chatgpt-plan",
    DTU_LOCAL_CHATGPT_BRIDGE_KEY: "local-test",
    DTU_LOCAL_CHATGPT_PORT: "3018",
    DTU_LOCAL_CHATGPT_MODEL: "demo-model",
    OPENAI_API_KEY: "unused-test-key",
    RAILWAY_ENVIRONMENT_ID: "",
    VERCEL: "",
    RENDER: "",
  };
  const providers = academicModel();
  assert.deepEqual(providers.map((provider) => provider.id), ["chatgpt-plan"]);
  assert.equal(providers[0].model.url, "http://127.0.0.1:3018/v1");
  process.env.RAILWAY_ENVIRONMENT_ID = "railway-test";
  assert.throws(() => academicModel(), /local DTU demo launcher/);
  delete process.env.RAILWAY_ENVIRONMENT_ID;
  process.env.API_HOST = "0.0.0.0";
  assert.throws(() => academicModel(), /local DTU demo launcher/);
});

test("local Plus chỉ dùng API dự phòng khi nhận đúng mã hết quota", async () => {
  const primary = {
    id: "chatgpt-plan",
    model: { id: "custom/test", url: "http://127.0.0.1:3018/v1", apiKey: "fixture", api: "chat" },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 1000 } },
  } as const;
  const backup = { ...primary, id: "savegate" };
  const calls: string[] = [];
  const run = (error?: Error) => withAcademicProvider("ai", "draft", modelDeadline(2000), async (provider) => {
    calls.push(provider.id);
    if (provider.id === primary.id && error) throw error;
    return provider.id;
  }, [primary, backup]);

  assert.equal(await run(), "chatgpt-plan");
  assert.deepEqual(calls.splice(0), ["chatgpt-plan"]);

  const quotaError = Object.assign(new Error("Quota exhausted"), {
    statusCode: 429,
    responseBody: JSON.stringify({ error: { code: "subscription_sharing_usage_limit_exceeded" } }),
  });
  assert.equal(await run(new Error("Provider call failed", { cause: quotaError })), "savegate");
  assert.deepEqual(calls.splice(0), ["chatgpt-plan", "savegate"]);

  const ordinary429 = Object.assign(new Error("Rate limited"), { statusCode: 429 });
  await assert.rejects(run(ordinary429), /Rate limited/);
  assert.deepEqual(calls, ["chatgpt-plan"]);
});

test("dành thời gian kiểm chứng ngay cả khi ngân sách còn ít", () => {
  assert.equal(groundedDraftBudget(groundedAnswerTimeoutMs), 60_000);
  assert.equal(groundedDraftBudget(30_000), 15_000);
  assert.equal(groundedDraftBudget(4_000), 2_000);
});

test("verification starts its backup early enough to finish when the primary stalls", async () => {
  const primary = {
    id: "verification-stall-test",
    model: { id: "custom/test", url: "http://127.0.0.1:3018/v1", apiKey: "fixture", api: "chat" },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 10_000 } },
  } as const;
  const backup = { ...primary, id: "verification-backup-test" };
  const start = Date.now();
  const result = await withAcademicProvider("verify", "fixture", modelDeadline(8000), async (provider, signal) => {
    if (provider.id === backup.id) return "verified";
    return await new Promise<string>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }, [primary, backup]);
  assert.equal(result, "verified");
  assert.ok(Date.now() - start < 4000);
});

test("bản nháp học vụ nhận đủ 60 giây dù provider mặc định chỉ có 12 giây", async () => {
  const provider = {
    id: "mock-draft-timeout",
    model: { id: "custom/mock-draft", url: "http://127.0.0.1:3018/v1", apiKey: "test", api: "chat" },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 12_000 } },
  } as const;
  const checkLongAttempt = async (chosen: typeof provider | { modelSettings: { timeout: { stepMs: number } } }, signal: AbortSignal) => {
    assert.equal(chosen.modelSettings.timeout.stepMs, 60_000);
    assert.ok(remainingModelTime(signal) > 55_000);
    assert.ok(remainingModelTime(signal) <= groundedDraftTimeoutMs);
    return "draft";
  };
  const phase = modelDeadline(groundedAnswerTimeoutMs);
  assert.equal(await withAcademicProvider("ai", "draft", phase, checkLongAttempt, [provider], groundedDraftTimeoutMs), "draft");
  assert.equal(await withAcademicProvider("ai", "draft", modelDeadline(1_000), async (_provider, signal) => {
    assert.ok(remainingModelTime(signal) <= 1_000);
    return "bounded";
  }, [provider], groundedDraftTimeoutMs), "bounded");
});

test("SaveGate chính không bị giới hạn cố định 3,5 giây khi có dự phòng", () => {
  const keys = ["GEMINI_API_KEY", "OPENAI_API_KEY", "SAVEGATE_API_KEY", "XKIRO_API_KEY", "AI_PRIMARY_PROVIDER", "SAVEGATE_FAST_MODEL"] as const;
  const before = keys.map(key => process.env[key]);
  try {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.SAVEGATE_API_KEY = "test";
    process.env.XKIRO_API_KEY = "test";
    process.env.AI_PRIMARY_PROVIDER = "savegate";
    process.env.SAVEGATE_FAST_MODEL = "";
    const providers = academicModel();
    assert.deepEqual(providers.map(provider => provider.id), ["savegate", "xkiro"]);
    assert.equal(providers[0].modelSettings.timeout.stepMs, 12000);
  } finally {
    keys.forEach((key, i) => { if (before[i] === undefined) delete process.env[key]; else process.env[key] = before[i]; });
  }
});

test("explicit gateway selection takes precedence over configured direct providers", () => {
  const keys = ["GEMINI_API_KEY", "OPENAI_API_KEY", "SAVEGATE_API_KEY", "XKIRO_API_KEY", "AI_PRIMARY_PROVIDER", "AI_DISABLE_GATEWAY_FALLBACK", "SAVEGATE_FAST_MODEL"] as const;
  const before = keys.map(key => process.env[key]);
  try {
    process.env.GEMINI_API_KEY = "test";
    process.env.OPENAI_API_KEY = "test";
    process.env.SAVEGATE_API_KEY = "test";
    process.env.XKIRO_API_KEY = "test";
    process.env.SAVEGATE_FAST_MODEL = "";
    delete process.env.AI_DISABLE_GATEWAY_FALLBACK;
    process.env.AI_PRIMARY_PROVIDER = "savegate";
    assert.equal(academicModel()[0].id, "savegate");
    process.env.AI_PRIMARY_PROVIDER = "xkiro";
    assert.equal(academicModel()[0].id, "xkiro");
  } finally {
    keys.forEach((key, i) => { if (before[i] === undefined) delete process.env[key]; else process.env[key] = before[i]; });
  }
});

// Kiểm tra thay đổi dịch vụ chính và bỏ qua nhà cung cấp chưa có khóa.
test("thứ tự dự phòng và nhà cung cấp thiếu key", () => {
  const keys = [
    "GEMINI_API_KEY",
    "OPENAI_API_KEY",
    "AI_PRIMARY_PROVIDER",
  ] as const;
  const before = keys.map((key) => process.env[key]);
  try {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.OPENAI_API_KEY = "test-openai";
    process.env.AI_PRIMARY_PROVIDER = "gemini";
    assert.deepEqual(
      academicModel().map((provider) => provider.id),
      ["gemini", "openai"],
    );
    process.env.AI_PRIMARY_PROVIDER = "openai";
    assert.deepEqual(
      academicModel().map((provider) => provider.id),
      ["openai", "gemini"],
    );
    delete process.env.OPENAI_API_KEY;
    assert.deepEqual(
      academicModel().map((provider) => provider.id),
      ["gemini"],
    );
    process.env.GEMINI_FALLBACK_MODEL = "gemini-2.5-flash-lite";
    assert.deepEqual(
      academicModel().map((provider) => provider.id),
      ["gemini", "gemini-fallback"],
    );
  } finally {
    delete process.env.GEMINI_FALLBACK_MODEL;
    keys.forEach((key, i) => {
      if (before[i] === undefined) delete process.env[key];
      else process.env[key] = before[i];
    });
  }
});

test("conservation mode routes fast stages away from LLM_PRIMARY_MODEL and caps primary below phase deadline", async (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = {
    ...original,
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test-xkiro",
    LLM_PRIMARY_MODEL: "openai/gpt-6.1-sol",
    LLM_FAST_MODEL: "deepseek/deepseek-v4.1-flash-free",
    LLM_FALLBACK_MODEL: "qwen/qwen3.7-flash:free",
    LLM_SECONDARY_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash",
    LLM_CONSERVE_PAID_KEYS: "true",
    GEMINI_API_KEY: "test-gemini",
  };

  const fastProviders = academicModel("fast");
  const reasoningProviders = academicModel("reasoning");
  assert.equal(fastProviders[0].model.id, "custom/deepseek/deepseek-v4.1-flash-free");
  assert.equal(reasoningProviders[0].model.id, "custom/openai/gpt-6.1-sol");
  assert.deepEqual(fastProviders.map((p) => p.id), ["xkiro", "xkiro-fallback-1", "xkiro-fallback-2", "gemini"]);

  let primaryBudgetSeen = 0;
  const result = await withAcademicProvider("ai", "grounded_draft", modelDeadline(10_000), async (provider) => {
    if (provider.id === "xkiro") {
      primaryBudgetSeen = provider.modelSettings.timeout.stepMs;
      return "draft-ok";
    }
    return `unexpected-${provider.id}`;
  }, reasoningProviders);
  assert.equal(result, "draft-ok");
  assert.ok(primaryBudgetSeen > 0 && primaryBudgetSeen <= 5_000, `expected capped primary stepMs <= 5000, got ${primaryBudgetSeen}`);
});

test("hard role prepends LLM_HARD_MODEL ahead of free primary and chat turn timeout keeps fallback headroom", (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = {
    ...original,
    LLM_PROVIDER: "xkiro",
    LLM_API_KEY: "test-xkiro",
    LLM_PRIMARY_MODEL: "qwen/qwen3.8-max:free",
    LLM_FAST_MODEL: "qwen/qwen3.8-omni-flash:free",
    LLM_FALLBACK_MODEL: "qwen/qwen3.7-max:free",
    LLM_SECONDARY_FALLBACK_MODEL: "deepseek/deepseek-v4.1-flash",
    LLM_HARD_MODEL: "qwen/qwen3.8-max",
    LLM_CONSERVE_PAID_KEYS: "true",
    GEMINI_API_KEY: "test-gemini",
  };

  assert.ok(chatTurnTimeoutMs >= 120_000);
  assert.ok(groundedAnswerTimeoutMs >= 90_000);
  assert.equal(groundedDraftBudget(groundedAnswerTimeoutMs), 60_000);

  const hard = academicModel("hard");
  assert.equal(hard[0].id, "xkiro-hard");
  assert.equal(hard[0].model.id, "custom/qwen/qwen3.8-max");
  assert.equal(hard[1].model.id, "custom/qwen/qwen3.8-max:free");
  assert.equal(hard[2].model.id, "custom/qwen/qwen3.7-max:free");
  assert.equal(hard[3].model.id, "custom/deepseek/deepseek-v4.1-flash");
  assert.equal(hard[4].id, "gemini");
});
