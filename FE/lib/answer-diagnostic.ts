import type { UiLanguage } from "./language";

const labels = {
  source_missing: ["Chưa tìm thấy nguồn phù hợp", "No matching source found", "उपयुक्त स्रोत नहीं मिला", "해당 자료를 찾지 못함", "未找到适用来源"],
  source_gap: ["Nguồn chưa đủ thông tin", "Source lacks the requested detail", "स्रोत में पर्याप्त जानकारी नहीं है", "자료에 필요한 정보가 부족함", "来源缺少所问信息"],
  not_listed: ["Chưa thấy trong lịch đã kiểm tra", "Not found in the checked schedule", "जाँची गई सूची में नहीं मिला", "확인한 일정에 없음", "已核对的日程中未找到"],
  partial: ["Trả lời được một phần", "Partially answered", "आंशिक उत्तर", "일부 답변", "已回答部分问题"],
  needs_detail: ["Cần thêm chi tiết", "More detail needed", "अधिक विवरण चाहिए", "추가 정보 필요", "需要更多细节"],
  lookup_failed: ["Tra cứu bị gián đoạn", "Source lookup interrupted", "स्रोत खोज बाधित", "자료 조회 중단", "来源查询中断"],
  ai_unavailable: ["Dịch vụ AI tạm lỗi", "AI service temporarily unavailable", "AI सेवा अस्थायी रूप से अनुपलब्ध", "AI 서비스 일시 중단", "AI 服务暂不可用"],
  answer_unverified: ["Bản nháp chưa qua kiểm chứng", "Draft did not pass verification", "प्रारूप सत्यापन में सफल नहीं हुआ", "초안 검증 미통과", "草稿未通过核验"],
  processing_failed: ["Xử lý bị gián đoạn", "Processing interrupted", "प्रक्रिया बाधित", "처리 중단", "处理已中断"],
} as const;

export type AnswerDiagnosticKind = keyof typeof labels;
export type AnswerDiagnostic = { kind: AnswerDiagnosticKind; scope?: string; missing?: string };
export const diagnosticKinds = Object.keys(labels) as AnswerDiagnosticKind[];
const languageIndex = { vi: 0, en: 1, hi: 2, ko: 3, zh: 4 } as const;

export function diagnosticLabel(kind: AnswerDiagnosticKind, language: UiLanguage = "vi") {
  return labels[kind][languageIndex[language] ?? 0];
}
