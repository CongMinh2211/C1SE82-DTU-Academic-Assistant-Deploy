// Mục đích file: Chọn cấu hình nhà cung cấp AI và thứ tự dự phòng từ biến môi trường phía máy chủ.
import { requiredEnv } from "../config";
import { timeChatStage } from "./chat-timing";

const deadlines = new WeakMap<AbortSignal, number>();

export function remainingModelTime(signal?: AbortSignal) {
  if (!signal) return Infinity;
  return signal.aborted ? 0 : Math.max(0, (deadlines.get(signal) ?? Infinity) - Date.now());
}

export function llmTemperature(): number | undefined {
  const raw = process.env.LLM_TEMPERATURE?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 2 ? value : undefined;
}

export function llmMaxOutputTokens(stepDefault: number, allowExpand = false): number {
  const raw = process.env.LLM_MAX_OUTPUT_TOKENS?.trim();
  if (!raw) return stepDefault;
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed < 64) return stepDefault;
  const bounded = Math.min(parsed, 8192);
  return allowExpand ? bounded : Math.min(stepDefault, bounded);
}

export function llmMaxRetries(): number {
  const raw = process.env.LLM_MAX_RETRIES?.trim();
  if (!raw) return 1;
  const parsed = Math.floor(Number(raw));
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, 3) : 1;
}

export function llmConservePaidKeys(): boolean {
  return process.env.LLM_CONSERVE_PAID_KEYS?.trim().toLowerCase() === "true";
}

export function llmHedgeStaggerMs(fastStage: boolean): number | "off" | undefined {
  const raw = (fastStage ? process.env.LLM_FAST_HEDGE_STAGGER_MS : process.env.LLM_HEDGE_STAGGER_MS)?.trim();
  if (!raw) return undefined;
  if (/^(?:off|none|false|disabled?)$/i.test(raw)) return "off";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return parsed <= 0 ? "off" : Math.floor(parsed);
}

export function llmModelSettings(stepDefault: number, allowExpand = false) {
  const temperature = llmTemperature();
  return {
    maxOutputTokens: llmMaxOutputTokens(stepDefault, allowExpand),
    maxRetries: 0 as const,
    ...(temperature !== undefined ? { temperature } : {}),
  };
}

export const groundedDraftTimeoutMs = 60_000;
// Verification is mandatory; allow enough time for a second provider to finish
// when the fast model stalls or the backup briefly returns a 503.
export const groundedVerificationTimeoutMs = 28_000;
export const groundedAnswerTimeoutMs = groundedDraftTimeoutMs + groundedVerificationTimeoutMs + 6_000;
export const chatTurnTimeoutMs = 125_000;

// Dành thời gian cho kiểm chứng và lưu kết quả khi lượt hỏi còn đủ ngân sách.
export function groundedDraftBudget(remaining: number) {
  const verificationReserve = groundedAnswerTimeoutMs - groundedDraftTimeoutMs;
  return Math.min(groundedDraftTimeoutMs, Math.max(1, remaining - Math.min(verificationReserve, remaining / 2)));
}

export function usesLocalChatGPTPlan() {
  return process.env.AI_PRIMARY_PROVIDER === "chatgpt-plan"
    && process.env.NODE_ENV === "development" && process.env.API_HOST === "127.0.0.1"
    && !process.env.RAILWAY_ENVIRONMENT_ID && !process.env.VERCEL && !process.env.RENDER;
}

export function modelDeadline(ms: number, parent?: AbortSignal) {
  const duration = Math.max(1, Math.ceil(Math.min(ms, remainingModelTime(parent))));
  const timeout = AbortSignal.timeout(duration);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  deadlines.set(signal, Date.now() + duration);
  return signal;
}

export type ModelRole = "fast" | "reasoning" | "hard";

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
    return academicModel("reasoning", { advanceRotation: false }).length > 0
      || academicModel("fast", { advanceRotation: false }).length > 0;
  } catch {
    return false;
  }
}

export function academicModel(role: ModelRole = "reasoning", options?: { advanceRotation?: boolean }) {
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
      const configuredEffort = process.env.LLM_REASONING_EFFORT?.trim();
      const validEffort = configuredEffort === "none" || configuredEffort === "low" || configuredEffort === "medium"
        ? configuredEffort : undefined;
      const supportsNone = model.startsWith("openai/") || (model.startsWith("deepseek/") && !/[:\-]free$/i.test(model));
      const xkiroEffort = name.startsWith("xkiro")
        ? (role === "fast"
            ? (supportsNone ? "none" : "low")
            : (validEffort && (validEffort !== "none" || supportsNone)
                ? validEffort
                : (supportsNone ? "none" : "low")))
        : undefined;
      const custom: CustomProviderOptions | undefined = xkiroEffort
        ? { reasoningEffort: xkiroEffort }
        : name === "gemini" && effort
        ? { reasoningEffort: effort }
        : qwenSavegate
          ? { reasoning: { enabled: false }, enable_thinking: false }
          : undefined;
      const fetchOptions: FetchProviderOptions | undefined = xkiroEffort
        ? { reasoning_effort: xkiroEffort }
        : name === "gemini" && effort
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
  const savegateKey = process.env.SAVEGATE_API_KEY;
  const savegateUrl = process.env.SAVEGATE_BASE_URL || "https://api.savegate.ai/v1";
  const savegateModel = process.env.SAVEGATE_MODEL || "gpt-5.4";
  const backupSavegate = () => add("savegate", savegateKey, savegateModel, savegateUrl, 12000);
  const xkiroSelected = process.env.LLM_PROVIDER === "xkiro";
  const xkiroKey = (xkiroSelected ? process.env.LLM_API_KEY : undefined) || process.env.XKIRO_API_KEY;
  const xkiroUrl = (xkiroSelected ? process.env.LLM_BASE_URL?.trim() : undefined) || "https://api.xkiro.com/v1";
  // Do not send a production credential to an arbitrary endpoint through a typo.
  if (xkiroSelected && xkiroUrl !== "https://api.xkiro.com/v1") throw new Error("Invalid xKiro base URL");
  const timeoutSeconds = Number(process.env.LLM_TIMEOUT_SECONDS);
  const xkiroTimeout = xkiroSelected && Number.isFinite(timeoutSeconds) && timeoutSeconds > 0
    ? Math.min(timeoutSeconds, 60) * 1000 : xkiroSelected ? 60000 : 9000;
  const conservePaidKeys = llmConservePaidKeys();
  const backupXkiro = () => {
    const parseModelList = (raw: string | undefined) => {
      if (!raw?.trim()) return [];
      const seen = new Set<string>();
      const out: string[] = [];
      for (const part of raw.split(/[,;]+/)) {
        const cleaned = part.trim();
        if (!cleaned || seen.has(cleaned)) continue;
        seen.add(cleaned);
        out.push(cleaned);
      }
      return out;
    };
    const poolRaw = xkiroSelected
      ? (role === "fast" ? process.env.LLM_FAST_ROTATION_MODELS : process.env.LLM_ROTATION_MODELS)
      : undefined;
    const poolModels = parseModelList(poolRaw);
    const hardModel = xkiroSelected && role === "hard" ? process.env.LLM_HARD_MODEL?.trim() : undefined;
    const addedModels = new Set<string>();

    if (xkiroSelected && poolModels.length >= 2) {
      const cursorKey: "fast" | "reasoning" = role === "fast" ? "fast" : "reasoning";
      const offset = rotationCursors[cursorKey] % poolModels.length;
      if (options?.advanceRotation !== false) {
        rotationCursors[cursorKey] = (rotationCursors[cursorKey] + 1) % 1_000_000;
      }
      const rotated = poolModels
        .map((model, originalIndex) => ({ model, slotId: `xkiro-pool-${originalIndex + 1}` }))
        .slice(offset)
        .concat(
          poolModels
            .map((model, originalIndex) => ({ model, slotId: `xkiro-pool-${originalIndex + 1}` }))
            .slice(0, offset),
        );
      if (hardModel && rotated[0]?.model !== hardModel) {
        add("xkiro-hard", xkiroKey, hardModel, xkiroUrl, xkiroTimeout);
        addedModels.add(hardModel);
      }
      for (const entry of rotated) {
        if (addedModels.has(entry.model)) continue;
        add(entry.slotId, xkiroKey, entry.model, xkiroUrl, xkiroTimeout);
        addedModels.add(entry.model);
      }
      const extraFallbacks = [
        process.env.LLM_FALLBACK_MODEL?.trim(),
        process.env.LLM_SECONDARY_FALLBACK_MODEL?.trim(),
      ];
      let fallbackIdx = 1;
      for (const model of extraFallbacks) {
        if (model && !addedModels.has(model)) {
          add(`xkiro-fallback-${fallbackIdx++}`, xkiroKey, model, xkiroUrl, xkiroTimeout);
          addedModels.add(model);
        }
      }
      return;
    }

    const primaryModel = xkiroSelected && role === "fast"
      ? (process.env.LLM_FAST_MODEL?.trim()
        || (conservePaidKeys
          ? (process.env.LLM_FALLBACK_MODEL?.trim()
            || process.env.LLM_SECONDARY_FALLBACK_MODEL?.trim()
            || process.env.XKIRO_MODEL?.trim()
            || "qwen/qwen3.7-flash:free")
          : process.env.LLM_PRIMARY_MODEL?.trim())
        || process.env.XKIRO_MODEL?.trim()
        || "qwen/qwen3.7-flash:free")
      : ((xkiroSelected ? process.env.LLM_PRIMARY_MODEL?.trim() : undefined)
        || process.env.XKIRO_MODEL?.trim()
        || "qwen/qwen3.7-flash:free");
    if (hardModel && hardModel !== primaryModel) {
      add("xkiro-hard", xkiroKey, hardModel, xkiroUrl, xkiroTimeout);
    }
    add("xkiro", xkiroKey, primaryModel, xkiroUrl, xkiroTimeout);
    if (xkiroSelected) {
      const fallbackModels = [process.env.LLM_FALLBACK_MODEL?.trim(), process.env.LLM_SECONDARY_FALLBACK_MODEL?.trim()];
      for (const [index, model] of fallbackModels.entries()) {
        if (model && model !== primaryModel && model !== hardModel && fallbackModels.indexOf(model) === index)
          add(`xkiro-fallback-${index + 1}`, xkiroKey, model, xkiroUrl, xkiroTimeout);
      }
    }
  };
  if (process.env.AI_PRIMARY_PROVIDER === "chatgpt-plan") {
    const port = Number(process.env.DTU_LOCAL_CHATGPT_PORT);
    const model = process.env.DTU_LOCAL_CHATGPT_MODEL;
    const demoKey = process.env.DTU_LOCAL_CHATGPT_BRIDGE_KEY;
    if (!usesLocalChatGPTPlan()
      || !Number.isInteger(port) || port < 1024 || port > 65535 || !model || !demoKey) {
      throw new Error("ChatGPT plan usage requires the local DTU demo launcher.");
    }
    add("chatgpt-plan", demoKey, model, `http://127.0.0.1:${port}/v1`, 24000);
    if (process.env.DTU_PLUS_QUOTA_FALLBACK === "savegate") backupSavegate();
    if (process.env.DTU_PLUS_QUOTA_FALLBACK === "xkiro") backupXkiro();
    return providers;
  }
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
  if (xkiroSelected && process.env.AI_DISABLE_GATEWAY_FALLBACK === "true") backupXkiro();
  if (process.env.AI_DISABLE_GATEWAY_FALLBACK !== "true") {
    const fast = process.env.SAVEGATE_FAST_MODEL?.trim()
      ?? (savegateModel === "qwen/qwen3.8-max:free" ? "qwen/qwen3.5-flash:free" : "");
    const preferXkiro = !providers.length && process.env.AI_PRIMARY_PROVIDER !== "savegate";
    if (preferXkiro) backupXkiro();
    if (fast && fast !== savegateModel) add("savegate-fast", savegateKey, fast, savegateUrl, 8000);
    backupSavegate();
    if (!preferXkiro) backupXkiro();
  }
  const primary = xkiroSelected ? "xkiro" : process.env.AI_PRIMARY_PROVIDER;
  if (primary === "savegate" || primary === "xkiro") {
    const priority = (id: string) => {
      if (id === `${primary}-hard`) return 6;
      if (id === primary || id.startsWith(`${primary}-pool-`)) return 5;
      if (conservePaidKeys) {
        if (id === `${primary}-fallback-1` || id === `${primary}-fast`) return 4;
        if (id.startsWith(`${primary}-fallback-`)) return 3;
        if (xkiroSelected && id === "gemini") return 2;
        if (xkiroSelected && id === "gemini-fallback") return 1;
        return 0;
      }
      return xkiroSelected && id === "gemini" ? 3
        : xkiroSelected && id === "gemini-fallback" ? 2
        : id.startsWith(`${primary}-fallback-`) || id === `${primary}-fast` ? 1 : 0;
    };
    providers.sort((a, b) => priority(b.id) - priority(a.id));
  }
  if (!providers.length) requiredEnv("SAVEGATE_API_KEY");
  return providers;
}

type AcademicProvider = ReturnType<typeof academicModel>[number];

function isPaidDirectProvider(provider: AcademicProvider): boolean {
  return provider.id === "gemini"
    || provider.id === "gemini-fallback"
    || provider.id === "openai"
    || provider.id === "savegate"
    || provider.id === "savegate-fast";
}

const providerHealth = new Map<string, { failures: number; retryAt: number }>();
const providerSlowness = new Map<string, { losses: number; demotedUntil: number }>();
const rotationCursors: Record<"reasoning" | "fast", number> = { reasoning: 0, fast: 0 };
export function resetProviderHealthForTests() {
  providerHealth.clear();
  providerSlowness.clear();
  rotationCursors.reasoning = 0;
  rotationCursors.fast = 0;
}
const slowDemoteThresholdMs = () => Math.max(50, Number(process.env.LLM_SLOW_DEMOTE_MS) || 2800);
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

const chatGPTQuotaCode = "subscription_sharing_usage_limit_exceeded";
function chatGPTQuotaReached(error: unknown) {
  for (let cause = error, depth = 0; cause && typeof cause === "object" && depth < 6; depth++) {
    const entry = cause as { code?: string; cause?: unknown; responseBody?: string; data?: { error?: { code?: string } } };
    if (entry.code === chatGPTQuotaCode || entry.data?.error?.code === chatGPTQuotaCode) return true;
    if (typeof entry.responseBody === "string" && entry.responseBody.length < 2000) {
      try {
        if (JSON.parse(entry.responseBody)?.error?.code === chatGPTQuotaCode) return true;
      } catch { /* Try the nested cause. */ }
    }
    cause = entry.cause;
  }
  return false;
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
  const poolTransientCooldown = provider.id.startsWith("xkiro-pool-") && (status === 429 || status === 503);
  const cooldownMs = status === 429 || status === 503 ? 30_000 : 45_000;
  providerHealth.set(key, {
    failures,
    retryAt: immediateCooldown
      ? Date.now() + 120_000
      : poolTransientCooldown
        ? Date.now() + (failures >= 2 ? 45_000 : 25_000)
        : failures >= 2 ? Date.now() + cooldownMs : 0,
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
  // Windows local demo only. A slow or invalid Plus response must not trigger a paid gateway.
  if (providers[0]?.id === "chatgpt-plan" && providers.length > 1) {
    try {
      return await withAcademicProvider(stage, step, phase, run, providers.slice(0, 1), stepTimeoutMs);
    } catch (error) {
      if (!chatGPTQuotaReached(error)) throw error;
      phase.throwIfAborted();
      return withAcademicProvider(stage, step, phase, run, providers.slice(1), stepTimeoutMs);
    }
  }
  const retryAt = (provider: AcademicProvider) => {
    let until = Math.max(
      providerHealth.get(providerKey(provider))?.retryAt ?? 0,
      providerHealth.get(stageKey(stage, provider))?.retryAt ?? 0,
    );
    // If xkiro-hard targets the exact same model.id as a recently degraded xkiro-pool-* slot,
    // inherit its cooldown so repair escalations don't immediately re-hit a failing upstream model.
    if (provider.id === "xkiro-hard") {
      const modelSuffix = "|" + provider.model.url + "|" + provider.model.id;
      for (const [key, entry] of providerHealth.entries()) {
        if (key.startsWith("xkiro-pool-") && (key.endsWith(modelSuffix) || key.endsWith(`${modelSuffix}|${stage}`))) {
          until = Math.max(until, entry.retryAt);
        }
      }
    }
    return until;
  };
  const ready = providers.filter(provider => retryAt(provider) <= Date.now());
  const isSlowDemoted = (provider: AcademicProvider) => (providerSlowness.get(stageKey(stage, provider))?.demotedUntil ?? 0) > Date.now();
  const orderedReady = ready.slice().sort((a, b) => Number(isSlowDemoted(a)) - Number(isSlowDemoted(b)));
  // Keep one probe when every gateway is briefly degraded, and allow up to 3 healthy providers
  // (or up to 5 when conserving paid keys or using a hard-escalation tier so all configured
  // free, Pro, and last-resort Gemini fallbacks participate in sequential failover).
  const conservePaidKeys = llmConservePaidKeys();
  const hasRotationPool = orderedReady.some((provider) => provider.id.startsWith("xkiro-pool-"));
  const maxHealthy = hasRotationPool
    ? Math.max(6, Math.min(8, orderedReady.length))
    : conservePaidKeys || orderedReady[0]?.id.endsWith("-hard") ? 5 : 3;
  const availableProviders = orderedReady.length
    ? orderedReady.slice(0, maxHealthy)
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
      providerSlowness.delete(stageKey(stage, provider));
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
    let lastError = first.error;
    const retries = llmMaxRetries();
    for (let attemptIndex = 1; attemptIndex <= retries; attemptIndex++) {
      if (stage !== "ai" || chatGPTQuotaReached(lastError) || !isRetryableTransientFailure(lastError) || phase.aborted || remainingModelTime(phase) < 3500) {
        break;
      }
      await new Promise((r) => setTimeout(r, 350 * attemptIndex));
      if (phase.aborted || remainingModelTime(phase) < 2500) break;
      const retry = await runOne(availableProviders[0], remainingModelTime(phase), undefined, true);
      if (retry.ok) return retry.value;
      lastError = retry.error;
    }
    throw lastError;
  }

  const [primary, backup, ...reserves] = availableProviders;
  const available = remainingModelTime(phase);
  const fallbackReserveMs = 5_000;
  // Reserve fallback time so a silent hang on primary cannot exhaust the phase deadline.
  // When a multi-model rotation pool has >= 2 reserves and a large draft budget (>= 30s),
  // cap primary at 35s so reserves #3..#5 still have a full window if primary+backup stall.
  const rawPrimaryBudgetMs = Number.isFinite(available) && available > 8_000
    ? Math.max(1, available - fallbackReserveMs)
    : available;
  const primaryBudgetMs = hasRotationPool && reserves.length >= 2 && Number.isFinite(available) && available >= 30_000
    ? Math.min(rawPrimaryBudgetMs, 35_000)
    : rawPrimaryBudgetMs;
  const winnerAbort = new AbortController();
  let backupTimer: ReturnType<typeof setTimeout> | undefined;
  let primaryError: unknown;
  let nextReserveIndex = 0;
  const onPhaseAbort = () => {
    clearTimeout(backupTimer);
    winnerAbort.abort();
  };
  phase.addEventListener("abort", onPhaseAbort, { once: true });
  const primaryStartedAt = performance.now();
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
      const runNextReserve = () => {
        if (settled || nextReserveIndex >= reserves.length || phase.aborted || remainingModelTime(phase) < 1500) {
          return false;
        }
        const reserveProvider = reserves[nextReserveIndex++];
        const reserveRemaining = remainingModelTime(phase);
        const reserveBudget = nextReserveIndex < reserves.length && Number.isFinite(reserveRemaining) && reserveRemaining > 7_000
          ? reserveRemaining - 2_500
          : reserveRemaining;
        remaining++;
        void runOne(reserveProvider, reserveBudget, winnerAbort, false).then((next) => {
          if (next.ok) finishSuccess(next.value);
          else {
            runNextReserve();
            handleFailure(next.error);
          }
        });
        return true;
      };
      const startBackup = () => {
        if (settled || backupStarted) return;
        backupStarted = true;
        clearTimeout(backupTimer);
        const remainingForBackup = remainingModelTime(phase);
        if (remainingForBackup <= 1) {
          handleFailure(phase.reason ?? new Error("Aborted"));
          return;
        }
        const rawBackupBudget = reserves.length > 0 && Number.isFinite(remainingForBackup) && remainingForBackup > 7_000
          ? remainingForBackup - 3_500
          : remainingForBackup;
        const budget = hasRotationPool && reserves.length >= 2 && Number.isFinite(remainingForBackup) && remainingForBackup >= 28_000
          ? Math.min(rawBackupBudget, 25_000)
          : rawBackupBudget;
        void runOne(backup, budget, winnerAbort, false).then((res) => {
          if (res.ok) {
            if (!settled && !primaryError && performance.now() - primaryStartedAt >= slowDemoteThresholdMs()) {
              const sKey = stageKey(stage, primary);
              const losses = (providerSlowness.get(sKey)?.losses ?? 0) + 1;
              if (providerSlowness.size >= 32 && !providerSlowness.has(sKey)) {
                providerSlowness.delete(providerSlowness.keys().next().value!);
              }
              providerSlowness.set(sKey, {
                losses,
                demotedUntil: losses >= 2 ? Date.now() + 90_000 : 0,
              });
            }
            finishSuccess(res.value);
          } else {
            runNextReserve();
            handleFailure(res.error);
          }
        });
      };

      const primaryEffort = primary.fetchOptions?.reasoning_effort;
      const isSlowReasoningPrimary = (primary.id === "xkiro" || primary.id === "xkiro-hard" || primary.id.startsWith("xkiro-pool-"))
        && primary.modelSettings.timeout.stepMs > 15_000
        && primaryEffort !== "none"
        && !/(?:flash(?:-\d+)?|mini|lite|luna|[:\-]free)$/i.test(primary.model.id);
      const fastStage = stage === "verify" || step === "plan" || step === "replan" || step === "translate";
      const configuredStagger = llmHedgeStaggerMs(fastStage);
      let staggerMs: number | undefined;
      if (configuredStagger === "off") {
        staggerMs = undefined;
      } else if (conservePaidKeys && isPaidDirectProvider(backup)) {
        staggerMs = undefined;
      } else if (typeof configuredStagger === "number") {
        staggerMs = Math.max(50, Math.min(configuredStagger, Math.floor(primaryBudgetMs)));
      } else if (conservePaidKeys) {
        staggerMs = fastStage
          ? Math.max(50, Math.min(4_000, primary.modelSettings.timeout.stepMs, Math.floor(available * 0.45)))
          : Math.max(50, Math.min(15_000, Math.floor(primary.modelSettings.timeout.stepMs * 0.65), Math.floor(available * 0.6)));
      } else {
        staggerMs = fastStage
          ? Math.max(50, Math.min(2200, primary.modelSettings.timeout.stepMs, Math.floor(available * 0.22)))
          : isSlowReasoningPrimary
          ? Math.max(50, Math.min(15_000, Math.floor(primary.modelSettings.timeout.stepMs * 0.65), Math.floor(available * 0.55)))
          : Math.max(50, Math.min(primary.modelSettings.timeout.stepMs, 3200, Math.floor(available * 0.48)));
      }
      if (staggerMs !== undefined && Number.isFinite(primaryBudgetMs) && staggerMs >= primaryBudgetMs) {
        staggerMs = undefined;
      }
      if (staggerMs !== undefined) {
        backupTimer = setTimeout(startBackup, staggerMs);
      }

      void runOne(primary, primaryBudgetMs, winnerAbort, true).then((res) => {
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
    while (nextReserveIndex < reserves.length && !phase.aborted && remainingModelTime(phase) >= 1500) {
      const res = await runOne(reserves[nextReserveIndex++], remainingModelTime(phase), undefined, false);
      if (res.ok) return res.value;
    }
    // If primary hit a transient 503/429/parse glitch and backup timed out, retry primary
    // up to llmMaxRetries() times before failing the whole turn with provider_unavailable.
    let retryError = primaryError;
    const retries = llmMaxRetries();
    for (let attemptIndex = 1; attemptIndex <= retries; attemptIndex++) {
      if (!retryError || !isRetryableTransientFailure(retryError) || phase.aborted || remainingModelTime(phase) < 3500) {
        break;
      }
      await new Promise((r) => setTimeout(r, 350 * attemptIndex));
      if (phase.aborted || remainingModelTime(phase) < 2500) break;
      const retry = await runOne(primary, remainingModelTime(phase), undefined, true);
      if (retry.ok) return retry.value;
      retryError = retry.error;
    }
    if (retryError && retryError !== primaryError) throw retryError;
    throw pairError;
  } finally {
    clearTimeout(backupTimer);
    phase.removeEventListener("abort", onPhaseAbort);
  }
}
