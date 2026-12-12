// Mục đích file: Kiểm thử: Thứ tự nhà cung cấp AI và trường hợp thiếu khóa cấu hình.
import test from "node:test";
import assert from "node:assert/strict";
import { academicModel, groundedAnswerTimeoutMs, groundedDraftBudget, groundedDraftTimeoutMs, modelDeadline, remainingModelTime, withAcademicProvider } from "../../BE/rag/model";

test("dành thời gian kiểm chứng ngay cả khi ngân sách còn ít", () => {
  assert.equal(groundedDraftBudget(groundedAnswerTimeoutMs), 60_000);
  assert.equal(groundedDraftBudget(30_000), 15_000);
  assert.equal(groundedDraftBudget(4_000), 2_000);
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
