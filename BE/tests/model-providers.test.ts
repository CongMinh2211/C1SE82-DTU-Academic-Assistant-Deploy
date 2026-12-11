// Mục đích file: Kiểm thử: Thứ tự nhà cung cấp AI và trường hợp thiếu khóa cấu hình.
import test from "node:test";
import assert from "node:assert/strict";
import { academicModel, groundedDraftBudget } from "../../BE/rag/model";

test("dành thời gian kiểm chứng ngay cả khi ngân sách còn ít", () => {
  assert.equal(groundedDraftBudget(18000), 12000);
  assert.equal(groundedDraftBudget(10000), 5000);
  assert.equal(groundedDraftBudget(4000), 2000);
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
