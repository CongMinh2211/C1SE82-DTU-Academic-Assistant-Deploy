// Mục đích file: Chọn cấu hình nhà cung cấp AI và thứ tự dự phòng từ biến môi trường phía máy chủ.
import { requiredEnv } from "../config";
import { timeChatStage } from "./chat-timing";

const deadlines = new WeakMap<AbortSignal, number>();

export function remainingModelTime(signal?: AbortSignal) {
  if (!signal) return Infinity;
  return signal.aborted ? 0 : Math.max(0, (deadlines.get(signal) ?? Infinity) - Date.now());
}

export function modelDeadline(ms: number, parent?: AbortSignal) {
  const duration = Math.max(1, Math.ceil(Math.min(ms, remainingModelTime(parent))));
  const timeout = AbortSignal.timeout(duration);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  deadlines.set(signal, Date.now() + duration);
  return signal;
}

export function academicModel() {
  // Mỗi nhà cung cấp dùng key riêng ở máy chủ, không gửi key sang trình duyệt.
  const providers: {
    id: string;
    model: { id: `custom/${string}`; url: string; apiKey: string; api: "chat" };
    maxRetries: number;
    modelSettings: { timeout: { stepMs: number } };
    providerOptions?: {
      custom: { reasoning: { enabled: false }; enable_thinking: false };
    };
  }[] = [];
  const add = (
    name: string,
    key: string | undefined,
    model: string,
    url: string,
    stepMs = 9000,
  ) => {
    // Nhà cung cấp không có khóa sẽ không được thêm vào danh sách thử.
    if (key?.trim())
      providers.push({
        id: name,
        model: { id: `custom/${model}`, url, apiKey: key, api: "chat" },
        maxRetries: 0,
        modelSettings: { timeout: { stepMs } },
        ...(name.startsWith("savegate") && model.startsWith("qwen/")
          ? { providerOptions: { custom: { reasoning: { enabled: false }, enable_thinking: false } } }
          : {}),
      });
  };
  // Mỗi dịch vụ có endpoint và model riêng; giá trị mặc định có thể đổi bằng môi trường.
  const openai = () =>
    add(
      "openai",
      process.env.OPENAI_API_KEY,
      process.env.OPENAI_MODEL || "gpt-4.1-mini",
      "https://api.openai.com/v1",
    );
  const gemini = () =>
    add(
      "gemini",
      process.env.GEMINI_API_KEY,
      process.env.GEMINI_MODEL || "gemini-2.5-flash-lite",
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
  // Thứ tự mảng quyết định dịch vụ chính và dịch vụ dự phòng khi lời gọi thất bại.
  if (process.env.AI_PRIMARY_PROVIDER === "openai") {
    openai();
    gemini();
  } else {
    gemini();
    openai();
  }
  // Giữ cấu hình cũ nếu chưa thiết lập nhà cung cấp trực tiếp nào.
  if (!providers.length) {
    const key = process.env.SAVEGATE_API_KEY;
    const url = process.env.SAVEGATE_BASE_URL || "https://api.savegate.ai/v1";
    const model = process.env.SAVEGATE_MODEL || "gpt-5.4";
    const fast = process.env.SAVEGATE_FAST_MODEL?.trim()
      ?? (model === "qwen/qwen3.8-max:free" ? "qwen/qwen3.5-flash:free" : "");
    const backupGateway = () => add("xkiro", process.env.XKIRO_API_KEY,
      process.env.XKIRO_MODEL?.trim() || "qwen/qwen3.7-flash:free", "https://api.xkiro.com/v1");
    const preferXkiro = process.env.AI_PRIMARY_PROVIDER !== "savegate";
    if (preferXkiro) backupGateway();
    if (fast && fast !== model) add("savegate-fast", key, fast, url, 8000);
    add("savegate", key, model, url, 12000);
    if (!preferXkiro) backupGateway();
    // A full SaveGate step must leave time for the next gateway inside the call deadline.
    for (const provider of providers.slice(0, -1)) {
      if (provider.id !== "xkiro") provider.modelSettings.timeout.stepMs = 3500;
    }
  }
  if (!providers.length) requiredEnv("SAVEGATE_API_KEY");
  return providers;
}

type AcademicProvider = ReturnType<typeof academicModel>[number];

export async function withAcademicProvider<T>(
  stage: "ai" | "verify",
  step: string,
  phase: AbortSignal,
  run: (provider: AcademicProvider, attempt: AbortSignal) => Promise<T | undefined>,
  providers = academicModel(),
): Promise<T> {
  let lastError: unknown;
  for (const [index, provider] of providers.entries()) {
    phase.throwIfAborted();
    const available = remainingModelTime(phase);
    const share = index === providers.length - 1 ? 1 : provider.id === "xkiro" ? 0.8 : 0.5;
    const attempt = modelDeadline(Math.min(provider.modelSettings.timeout.stepMs, available * share), phase);
    try {
      return await timeChatStage(stage, `${step}:${provider.id}`, async () => {
        const result = await run(provider, attempt);
        attempt.throwIfAborted();
        if (result === undefined) throw Object.assign(new Error("Missing structured output"), { name: "InvalidModelOutput" });
        return result;
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("No configured academic provider");
}
