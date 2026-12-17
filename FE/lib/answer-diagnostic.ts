import type { UiLanguage } from "./language";

const labels = {
  source_missing: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  source_gap: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  not_listed: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  partial: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  needs_detail: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  lookup_failed: ["Lỗi hệ thống", "System error", "सिस्टम त्रुटि", "시스템 오류", "系统错误"],
  ai_unavailable: ["Lỗi hệ thống", "System error", "सिस्टम त्रुटि", "시스템 오류", "系统错误"],
  answer_unverified: ["Không có nguồn", "No source", "कोई स्रोत नहीं", "자료 없음", "无来源"],
  processing_failed: ["Lỗi hệ thống", "System error", "सिस्टम त्रुटि", "시스템 오류", "系统错误"],
} as const;

export type AnswerDiagnosticKind = keyof typeof labels;
export type AnswerDiagnostic = { kind: AnswerDiagnosticKind; scope?: string; missing?: string };
export const diagnosticKinds = Object.keys(labels) as AnswerDiagnosticKind[];
const languageIndex = { vi: 0, en: 1, hi: 2, ko: 3, zh: 4 } as const;

export function diagnosticLabel(kind: AnswerDiagnosticKind, language: UiLanguage = "vi") {
  return labels[kind][languageIndex[language] ?? 0];
}
