export const speechLanguages = {
  vi: { label: "Tiếng Việt", name: "Vietnamese", locale: "vi-VN" },
  en: { label: "English", name: "English", locale: "en-US" },
  "en-GB": { label: "English (UK)", name: "British English", locale: "en-GB" },
  "en-AU": { label: "English (Australia)", name: "Australian English", locale: "en-AU" },
  th: { label: "ไทย", name: "Thai", locale: "th-TH" },
  ja: { label: "日本語", name: "Japanese", locale: "ja-JP" },
  lo: { label: "ລາວ", name: "Lao", locale: "lo-LA" },
  hi: { label: "हिन्दी", name: "Hindi", locale: "hi-IN" },
  ko: { label: "한국어", name: "Korean", locale: "ko-KR" },
  zh: { label: "简体中文", name: "Mandarin Chinese (Simplified)", locale: "zh-CN" },
} as const;

export type VoiceLanguage = "auto" | keyof typeof speechLanguages;

export function isVoiceLanguage(value: unknown): value is VoiceLanguage {
  return typeof value === "string" &&
    (value === "auto" || Object.prototype.hasOwnProperty.call(speechLanguages, value));
}
