// Mục đích file: Chọn cấu hình nhà cung cấp AI và thứ tự dự phòng từ biến môi trường phía máy chủ.
import { requiredEnv } from "../config";
import { timeChatStage } from "./chat-timing";

const deadlines = new WeakMap<AbortSignal, number>();

export function remainingModelTime(signal?: AbortSignal) {
  if (!signal) return Infinity;
  return signal.aborted ? 0 : Math.max(0, (deadlines.get(signal) ?? Infinity) - Date.now());
}

export const groundedDraftTimeoutMs = 60_000;
export const groundedVerificationTimeoutMs = 12_000;
export const groundedAnswerTimeoutMs = groundedDraftTimeoutMs + groundedVerificationTimeoutMs + 3_000;
export const chatTurnTimeoutMs = 105_000;

// Dành thời gian cho kiểm chứng và lưu kết quả khi lượt hỏi còn đủ ngân sách.
export function groundedDraftBudget(remaining: number) {
  const verificationReserve = groundedAnswerTimeoutMs - groundedDraftTimeoutMs;
  return Math.min(groundedDraftTimeoutMs, Math.max(1, remaining - Math.min(verificationReserve, remaining / 2)));
}

export function modelDeadline(ms: number, parent?: AbortSignal) {
  const duration = Math.max(1, Math.ceil(Math.min(ms, remainingModelTime(parent))));
  const timeout = AbortSignal.timeout(duration);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  deadlines.set(signal, Date.now() + duration);
  return signal;
}

export type ModelRole = "fast" | "reasoning";

type CustomProviderOptions = {
  reasoningEffort?: string;
  reasoning?: { enabled: boolean };
  enable_thinking?: boolean;
};

type FetchProviderOptions = {
  reasoning_effort?: string;
  reasoning?: { enabled: boolean };
  enable_thinking?: boolean;
};

export function hasAcademicProvider() {
  try {
    return academicModel("reasoning").length > 0 || academicModel("fast").length > 0;
  } catch {
    return false;
  }
}

export function academicModel(role: ModelRole = "reasoning") {
  // Mỗi nhà cung cấp dùng key riêng ở máy chủ, không gửi key sang trình duyệt.
  const providers: {
    id: string;
    model: { id: `custom/${string}`; url: string; apiKey: string; api: "chat" };
    maxRetries: number;
    modelSettings: { timeout: { stepMs: number } };
    providerOptions?: {
      custom: CustomProviderOptions;
    };
    fetchOptions?: FetchProviderOptions;
  }[] = [];
  const add = (
    name: string,
    key: string | undefined,
    model: string,
    url: string,
    stepMs = 9000,
    effort?: string,
  ) => {
    // Nhà cung cấp không có khóa sẽ không được thêm vào danh sách thử.
    if (key?.trim()) {
      const qwenSavegate = name.startsWith("savegate") && model.startsWith("qwen/");
      const custom: CustomProviderOptions | undefined = name === "gemini" && effort
        ? { reasoningEffort: effort }
        : qwenSavegate
          ? { reasoning: { enabled: false }, enable_thinking: false }
          : undefined;
      const fetchOptions: FetchProviderOptions | undefined = name === "gemini" && effort
        ? { reasoning_effort: effort }
        : qwenSavegate
          ? { reasoning: { enabled: false }, enable_thinking: false }
          : undefined;
      providers.push({
        id: name,
        model: { id: `custom/${model}`, url, apiKey: key, api: "chat" },
        maxRetries: 0,
        modelSettings: { timeout: { stepMs } },
        ...(custom ? { providerOptions: { custom } } : {}),
        ...(fetchOptions ? { fetchOptions } : {}),
      });
    }
  };
  // Mỗi dịch vụ có endpoint và model riêng; giá trị mặc định có thể đổi bằng môi trường.
  const openai = () =>
    add(
      "openai",
      process.env.OPENAI_API_KEY,
      process.env.OPENAI_MODEL || "gpt-4.1-mini",
      "https://api.openai.com/v1",
    );
  const gemini = () => {
    const modelName = role === "fast"
      ? process.env.GEMINI_FAST_MODEL?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash"
      : process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const effort = role === "fast"
      ? "none"
      : process.env.GEMINI_REASONING_EFFORT?.trim() || "none";
    add(
      "gemini",
      process.env.GEMINI_API_KEY,
      modelName,
      "https://generativelanguage.googleapis.com/v1beta/openai",
      12000,
      effort,
    );
    // Optional second Gemini model (e.g. gemini-2.5-flash-lite) has an independent
    // quota/load pool and recovers fast when the primary Gemini model hits 429/503.
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL?.trim();
    if (fallbackModel && fallbackModel !== modelName) {
      add(
        "gemini-fallback",
        process.env.GEMINI_API_KEY,
        fallbackModel,
        "https://generativelanguage.googleapis.com/v1beta/openai",
        9000,
        "none",
      );
    }
  };
  // Thứ tự mảng quyết định dịch vụ chính và dịch vụ dự phòng khi lời gọi thất bại.
  if (process.env.AI_PRIMARY_PROVIDER === "openai") {
    openai();
    gemini();
  } else {
    gemini();
    openai();
  }
  // Thêm cổng dự phòng nếu đã cấu hình, trừ khi tắt rõ ràng qua biến môi trường.
  if (process.env.AI_DISABLE_GATEWAY_FALLBACK !== "true") {
    const key = process.env.SAVEGATE_API_KEY;
    const url = process.env.SAVEGATE_BASE_URL || "https://api.savegate.ai/v1";
    const model = process.env.SAVEGATE_MODEL || "gpt-5.4";
    const fast = process.env.SAVEGATE_FAST_MODEL?.trim()
      ?? (model === "qwen/qwen3.8-max:free" ? "qwen/qwen3.5-flash:free" : "");
    const backupGateway = () => add("xkiro", process.env.XKIRO_API_KEY,
      process.env.XKIRO_MODEL?.trim() || "qwen/qwen3.7-flash:free", "https://api.xkiro.com/v1");
    const preferXkiro = !providers.length && process.env.AI_PRIMARY_PROVIDER !== "savegate";
    if (preferXkiro) backupGateway();
    if (fast && fast !== model) add("savegate-fast", key, fast, url, 8000);
    add("savegate", key, model, url, 12000);
    if (!preferXkiro) backupGateway();
  }
  const primary = process.env.AI_PRIMARY_PROVIDER;
  if (primary === "savegate" || primary === "xkiro") {
    providers.sort((a, b) => Number(b.id === primary || b.id === `${primary}-fast`) - Number(a.id === primary || a.id === `${primary}-fast`));
  }
  if (!providers.length) requiredEnv("SAVEGATE_API_KEY");
  return providers;
}

type AcademicProvider = ReturnType<typeof academicModel>[number];

const providerHealth = new Map<string, { failures: number; retryAt: number }>();
const providerKey = (p: AcademicProvider) => p.id + "|" + p.model.url + "|" + p.model.id;

const stageKey = (stage: "ai" | "verify", provider: AcademicProvider) => providerKey(provider) + "|" + stage;

function extractStatusCode(error: unknown): number | undefined {
  let cause = error;
  for (let depth = 0; depth < 5 && typeof cause === "object" && cause; depth++) {
    const failure = cause as { statusCode?: number; cause?: unknown };
    if (failure.statusCode) return failure.statusCode;
    cause = failure.cause;
  }
  return undefined;
}

function isRetryableTransientFailure(error: unknown): boolean {
  const status = extractStatusCode(error);
  if (status === 401 || status === 403 || status === 404) return false;
  if (status === 429 || (status !== undefined && status >= 500)) return true;
  if (error instanceof Error && (error.name === "InvalidModelOutput" || error.name === "TimeoutError")) return true;
  return status === undefined;
}

function recordUnavailability(stage: "ai" | "verify", provider: AcademicProvider, error: unknown, attempt: AbortSignal, ms: number) {
  const status = extractStatusCode(error);
  const gatewayFailure =
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 429 ||
    (status !== undefined && status >= 500);
  const timeout = attempt.reason?.name === "TimeoutError" && ms >= 3000;
  if (!gatewayFailure && !timeout) return;
  // A gateway error affects all calls. Repeated timeouts can be isolated to
  // verification even when generation through the same provider still works.
  const key = gatewayFailure ? providerKey(provider) : stageKey(stage, provider);
  const failures = (providerHealth.get(key)?.failures ?? 0) + 1;
  if (providerHealth.size >= 32 && !providerHealth.has(key)) providerHealth.delete(providerHealth.keys().next().value!);
  const immediateCooldown = status === 401 || status === 403 || status === 404 || (status !== undefined && status >= 520);
  const cooldownMs = status === 429 || status === 503 ? 30_000 : 45_000;
  providerHealth.set(key, {
    failures,
    retryAt: immediateCooldown ? Date.now() + 120_000 : failures >= 2 ? Date.now() + cooldownMs : 0,
  });
}

export async function withAcademicProvider<T>(
  stage: "ai" | "verify",
  step: string,
  phase: AbortSignal,
  run: (provider: AcademicProvider, attempt: AbortSignal) => Promise<T | undefined>,
  providers = academicModel(),
  stepTimeoutMs?: number,
): Promise<T> {
  const retryAt = (provider: AcademicProvider) => Math.max(
    providerHealth.get(providerKey(provider))?.retryAt ?? 0,
    providerHealth.get(stageKey(stage, provider))?.retryAt ?? 0,
  );
  const ready = providers.filter(provider => retryAt(provider) <= Date.now());
  // Keep one probe when every gateway is briefly degraded, and allow up to 3 healthy providers
  // (primary + hedged backup + final reserve when both fail quickly with transient errors).
  const availableProviders = ready.length
    ? ready.slice(0, 3)
    : providers.slice().sort((a, b) => retryAt(a) - retryAt(b)).slice(0, 1);
  if (!availableProviders.length) throw new Error("No configured academic provider");
  phase.throwIfAborted();

  const runOne = async (provider: AcademicProvider, budgetMs: number, hedgeAbort?: AbortController, isPrimary = false) => {
    const parentSignal = hedgeAbort ? AbortSignal.any([phase, hedgeAbort.signal]) : phase;
    const savegate = provider.id === "savegate" || provider.id === "savegate-fast";
    const defaultLimit = provider.modelSettings.timeout.stepMs;
    // A phase budget cannot override the gateway's individual deadline.
    const gatewayLimit = !isPrimary ? Math.min(defaultLimit, 5500) : defaultLimit;
    const stepLimit = savegate ? Math.min(stepTimeoutMs ?? Infinity, gatewayLimit) : (stepTimeoutMs ?? defaultLimit);
    const budget = Math.max(1, Math.floor(Math.min(stepLimit, budgetMs)));
    const attempt = modelDeadline(budget, parentSignal);
    const attemptProvider = {
      ...provider,
      modelSettings: { ...provider.modelSettings, timeout: { stepMs: budget } },
    };
    const start = performance.now();
    try {
      const output = await timeChatStage(stage, `${step}:${provider.id}`, async () => {
        const result = await run(attemptProvider, attempt);
        attempt.throwIfAborted();
        if (result === undefined) throw Object.assign(new Error("Missing structured output"), { name: "InvalidModelOutput" });
        return result;
      });
      providerHealth.delete(providerKey(provider));
      providerHealth.delete(stageKey(stage, provider));
      return { ok: true as const, value: output };
    } catch (error) {
      if (!hedgeAbort?.signal.aborted) {
        recordUnavailability(stage, provider, error, attempt, performance.now() - start);
      }
      return { ok: false as const, error };
    }
  };

  if (availableProviders.length === 1) {
    const first = await runOne(availableProviders[0], remainingModelTime(phase), undefined, true);
    if (first.ok) return first.value;
    if (stage === "ai" && isRetryableTransientFailure(first.error) && !phase.aborted && remainingModelTime(phase) >= 3500) {
      await new Promise((r) => setTimeout(r, 350));
      if (!phase.aborted && remainingModelTime(phase) >= 2500) {
        const retry = await runOne(availableProviders[0], remainingModelTime(phase), undefined, true);
        if (retry.ok) return retry.value;
        throw retry.error;
      }
    }
    throw first.error;
  }

  const [primary, backup, reserve] = availableProviders;
  const available = remainingModelTime(phase);
  const winnerAbort = new AbortController();
  let backupTimer: ReturnType<typeof setTimeout> | undefined;
  let primaryError: unknown;
  const onPhaseAbort = () => {
    clearTimeout(backupTimer);
    winnerAbort.abort();
  };
  phase.addEventListener("abort", onPhaseAbort, { once: true });
  try {
    return await new Promise<T>((resolve, reject) => {
      let settled = false;
      let remaining = 2;
      let lastError: unknown;
      let backupStarted = false;

      const finishSuccess = (value: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(backupTimer);
        winnerAbort.abort();
        resolve(value);
      };
      const handleFailure = (error: unknown) => {
        if (settled) return;
        lastError = error;
        remaining--;
        if (remaining === 0) {
          clearTimeout(backupTimer);
          reject(lastError);
        }
      };
      const startBackup = () => {
        if (settled || backupStarted) return;
        backupStarted = true;
        clearTimeout(backupTimer);
        const budget = remainingModelTime(phase);
        if (budget <= 1) {
          handleFailure(phase.reason ?? new Error("Aborted"));
          return;
        }
        void runOne(backup, budget, winnerAbort, false).then((res) => {
          if (res.ok) finishSuccess(res.value);
          else handleFailure(res.error);
        });
      };

      const staggerMs = Math.max(50, Math.min(primary.modelSettings.timeout.stepMs, 5500, Math.floor(available * 0.48)));
      backupTimer = setTimeout(startBackup, staggerMs);

      void runOne(primary, available, winnerAbort, true).then((res) => {
        if (res.ok) {
          finishSuccess(res.value);
        } else {
          primaryError = res.error;
          if (!backupStarted) startBackup();
          handleFailure(res.error);
        }
      });
    });
  } catch (pairError) {
    if (reserve && !phase.aborted && remainingModelTime(phase) >= 2500) {
      const res = await runOne(reserve, remainingModelTime(phase), undefined, false);
      if (res.ok) return res.value;
    }
    // If primary hit a transient 503/429/parse glitch and backup timed out, retry primary once
    // before failing the whole turn with provider_unavailable.
    if (primaryError && isRetryableTransientFailure(primaryError) && !phase.aborted && remainingModelTime(phase) >= 3500) {
      await new Promise((r) => setTimeout(r, 350));
      if (!phase.aborted && remainingModelTime(phase) >= 2500) {
        const retry = await runOne(primary, remainingModelTime(phase), undefined, true);
        if (retry.ok) return retry.value;
        throw retry.error;
      }
    }
    throw pairError;
  } finally {
    clearTimeout(backupTimer);
    phase.removeEventListener("abort", onPhaseAbort);
  }
}
