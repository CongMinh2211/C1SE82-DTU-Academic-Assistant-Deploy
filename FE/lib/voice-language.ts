export const speechLanguages = {
  vi: { label: "Tiếng Việt", name: "Vietnamese", locale: "vi-VN" },
  en: { label: "English", name: "English", locale: "en-US" },
  hi: { label: "हिन्दी", name: "Hindi", locale: "hi-IN" },
  ko: { label: "한국어", name: "Korean", locale: "ko-KR" },
  zh: { label: "简体中文", name: "Mandarin Chinese (Simplified)", locale: "zh-CN" },
} as const;

export type VoiceLanguage = "auto" | keyof typeof speechLanguages;

export function isVoiceLanguage(value: unknown): value is VoiceLanguage {
  return typeof value === "string" &&
    (value === "auto" || Object.prototype.hasOwnProperty.call(speechLanguages, value));
}
