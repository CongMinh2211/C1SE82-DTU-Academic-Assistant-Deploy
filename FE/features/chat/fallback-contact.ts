import type { Message } from "@/lib/contracts";
import type { UiLanguage } from "@/lib/language";

export type FallbackDepartment = {
  key: string;
  name: string;
  phone: string;
  tel: string;
  url: string;
  wordBoundary?: boolean;
};

export type FallbackContactLocale = "vi" | "en" | "th" | "ja" | "lo" | "ko" | "zh" | "hi";

const departments: FallbackDepartment[] = [
  { key: "khoa dao tao quoc te", name: "Khoa Đào tạo Quốc tế", phone: "0236 710 9922 (máy lẻ 137)", tel: "02367109922", url: "https://is.duytan.edu.vn/contact" },
  { key: "khoa duoc", name: "Khoa Dược", phone: "0236 710 9922 (máy lẻ 302)", tel: "02367109922", url: "https://cmp.duytan.edu.vn/khoa-duoc-1ea/gioi-thieu-khoa-duoc-x2s" },
  { key: "khoa kien truc", name: "Khoa Kiến trúc", phone: "0236 382 7111 (máy lẻ 203)", tel: "02363827111", url: "https://kkientruc.duytan.edu.vn/lien-he/" },
  { key: "khoa kinh te tai chinh", name: "Khoa Kinh tế - Tài chính", phone: "0236 365 0403 (máy lẻ 129/405)", tel: "02363650403", url: "https://kkttc.duytan.edu.vn/contact" },
  { key: "khoa quan tri kinh doanh", name: "Khoa Quản trị Kinh doanh", phone: "0236 365 0403 (máy lẻ 128)", tel: "02363650403", url: "https://kqtkd.duytan.edu.vn/lien-he" },
  { key: "khoa tieng trung", name: "Khoa Tiếng Trung", phone: "0236 365 0403 (máy lẻ 621)", tel: "02363650403", url: "https://ktiengtrung.duytan.edu.vn/contact" },
  { key: "khoa my thuat ung dung", name: "Khoa Mỹ thuật Ứng dụng", phone: "0236 710 9922 (máy lẻ 142)", tel: "02367109922", url: "https://khoamtud.duytan.edu.vn/lien-he" },
  { key: "khoa y", name: "Khoa Y", phone: "0236 382 7111 (máy lẻ 402)", tel: "02363827111", url: "https://med.duytan.edu.vn/tong-quan-j57/khoa-y-truong-dai-hoc-duy-tanbht9i", wordBoundary: true },
  { key: "khoa rang ham mat", name: "Khoa Răng - Hàm - Mặt", phone: "0236 382 7111 (máy lẻ 412)", tel: "02363827111", url: "https://cmp.duytan.edu.vn/khoa-rang-ham-mat-32m/gioi-thieu-ve-khoa-rang-ham-mat-truong-dai-ho" },
];

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .replace(/[-–—]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// Chỉ gợi ý khoa khi người dùng nêu rõ tên khoa; không đoán từ tên giảng viên.
export function detectFallbackDepartment(question: string): FallbackDepartment | null {
  const normalized = normalizeText(question);
  const matched = departments.filter((item) => {
    if (!item.wordBoundary) return normalized.includes(item.key);
    return new RegExp(`(?:^|\\s)${item.key}(?:\\s|$|[.,?!:;])`).test(normalized);
  });
  return matched.length === 1 ? matched[0] : null;
}

export function detectFallbackContactLocale(
  question: string,
  displayContent: string,
  uiLanguage: UiLanguage = "vi",
): FallbackContactLocale {
  const sample = `${displayContent} ${question}`;
  if (/[\u0E00-\u0E7F]/.test(sample)) return "th";
  if (/[\u0E80-\u0EFF]/.test(sample)) return "lo";
  if (/[\u3040-\u30FF]/.test(sample)) return "ja";
  if (/[\uAC00-\uD7AF]/.test(sample)) return "ko";
  if (/[\u4E00-\u9FFF]/.test(sample)) return "zh";
  if (/[\u0900-\u097F]/.test(sample)) return "hi";

  const hasViDiacritics = /[àáạảãâăèéẹẻẽêìíịỉĩòóọỏõôơùúụủũưỳýỵỷỹđ]/i.test(sample);
  if (hasViDiacritics) return "vi";

  const normalized = normalizeText(question);
  const english =
    !/\b(?:ban|minh|em|toi|hoc|giup|khoa|nam hoc|diem)\b/.test(normalized) &&
    /\b(?:what|how|can|when|where|is|are|tuition|graduation|please|my|help|do|exam|schedule|credit|fee|course|student|lecturer|teacher)\b/.test(normalized);
  if (english || uiLanguage === "en") return "en";

  return uiLanguage;
}

export function shouldShowFallbackContact(
  message: Pick<Message, "status" | "diagnostic" | "citations">,
  displayContent: string,
  documentOnly = false,
): boolean {
  if (message.status !== "insufficient" || documentOnly || message.citations.length > 0) {
    return false;
  }
  const kind = message.diagnostic?.kind;
  if (kind === "ai_unavailable" || kind === "processing_failed") {
    return false;
  }
  if (/0236\s*2\s*243\s*775|0236\s*224\s*3775|bandaotao@duytan\.edu\.vn|cố vấn học tập|academic advisor/i.test(displayContent)) {
    return false;
  }
  return true;
}
