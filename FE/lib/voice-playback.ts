// Làm gọn và chuẩn hóa văn bản trước khi đọc; số trích dẫn và URL vẫn còn nguyên trên màn hình.
export function speechText(content: string, targetLanguage?: string): string {
  let cleaned = content
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\s]+\)/g, "$1")
    .replace(/https?:\/\/[^\s<>)]+/g, " ")
    .replace(/\[\d+\]/g, " ")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*$/gm, " ")
    .replace(/\|/g, ", ")
    .replace(/\r?\n\s*[•*-]\s+/g, ". ")
    .replace(/^\s*[•*-]\s+/gm, "")
    .replace(/\s*·\s*/g, ", ")
    .replace(/[*_#`~↗↘▸▾▶⏸■]/g, " ");

  if (targetLanguage === "vi-VN") {
    cleaned = cleaned
      .replace(/(\d)\s*đ\s*\/\s*(ngày|tháng|năm|học kỳ|tín chỉ)/giu, "$1 đồng mỗi $2")
      .replace(/(?<![\p{L}\p{M}])đồng\s*\/\s*(học kỳ|tín chỉ|ngày|tháng|năm)(?![\p{L}\p{M}])/giu, "đồng mỗi $1")
      .replace(/(\d{1,2}\/\d{1,2}\/\d{4})\s*[–—-]\s*(\d{1,2}\/\d{1,2}\/\d{4})/g, "từ ngày $1 đến ngày $2")
      .replace(/\b(20\d{2})\s*[–—-]\s*(20\d{2})\b/g, "$1 đến $2")
      .replace(/(?<![\p{L}\p{M}])GDQP-AN(?![\p{L}\p{M}])/gu, "Giáo dục quốc phòng an ninh")
      .replace(/(?<![\p{L}\p{M}])GDTC(?![\p{L}\p{M}])/gu, "Giáo dục thể chất")
      .replace(/(?<![\p{L}\p{M}])BHYT(?![\p{L}\p{M}])/gu, "Bảo hiểm y tế")
      .replace(/(?<![\p{L}\p{M}])NVQS(?![\p{L}\p{M}])/gu, "Nghĩa vụ quân sự")
      .replace(/(?<![\p{L}\p{M}])ĐKHP(?![\p{L}\p{M}])/gu, "Đăng ký học phần")
      .replace(/(?<![\p{L}\p{M}])KLTN(?![\p{L}\p{M}])/gu, "Khóa luận tốt nghiệp")
      .replace(/(?<![\p{L}\p{M}])ĐATN(?![\p{L}\p{M}])/gu, "Đồ án tốt nghiệp")
      .replace(/(?<![\p{L}\p{M}])MSSV(?![\p{L}\p{M}])/gu, "Mã số sinh viên")
      .replace(/(?<![\p{L}\p{M}])SĐT(?![\p{L}\p{M}])/gu, "Số điện thoại")
      .replace(/\bHK\s*II\b/g, "học kỳ 2")
      .replace(/\bHK\s*I\b/g, "học kỳ 1")
      .replace(/\bP\.\s*(\d+[A-Z]?)\b/g, "phòng $1")
      .replace(/\b(0\d{2,3})[.\s-](\d{3})[.\s-](\d{3,4})\b/g, (_, a: string, b: string, c: string) =>
        `${a.split("").join(" ")}, ${b.split("").join(" ")}, ${c.split("").join(" ")}`);
  } else if (targetLanguage === "en-US" || targetLanguage === "en-GB" || targetLanguage === "en-AU") {
    cleaned = cleaned
      .replace(/\bVND\s*\/\s*semester\b/gi, "VND per semester")
      .replace(/\bVND\s*\/\s*credit\b/gi, "VND per credit");
  }

  return cleaned
    .replace(/:\s*\.\s*/g, ": ")
    .replace(/\s*,\s*(?:,\s*)+/g, ", ")
    .replace(/\s*\.\s*(?:\.\s*)+/g, ". ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^\s*[.,;:]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const LOCALE_LABELS: Record<string, string> = {
  "vi-VN": "Tiếng Việt",
  "en-US": "English",
  "en-GB": "English (UK)",
  "en-AU": "English (Australia)",
  "th-TH": "ไทย",
  "ja-JP": "日本語",
  "lo-LA": "ລາວ",
  "ko-KR": "한국어",
  "zh-CN": "简体中文",
  "hi-IN": "हिन्दी",
};

export function speechLanguageLabel(locale: string): string {
  return LOCALE_LABELS[locale] || locale;
}

// Nhận diện ngôn ngữ đọc chính xác cho 5 ngôn ngữ (Việt, Anh, Hàn, Trung, Hindi),
// tránh bị tên ngành/tài liệu tiếng Việt trong câu trả lời Anh/Hàn/Trung làm lệch giọng đọc.
export function speechLanguage(content: string, fallback: string): string {
  const sample = content
    .replace(/https?:\/\/[^\s<>)]+/g, " ")
    .replace(/\[\d+\]/g, " ")
    .replace(/[*_#`~]/g, " ");

  const hangulCount = (sample.match(/\p{Script=Hangul}/gu) || []).length;
  if (hangulCount >= 2) return "ko-KR";

  const kanaCount = (sample.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu) || []).length;
  if (kanaCount >= 2) return "ja-JP";

  const thaiCount = (sample.match(/\p{Script=Thai}/gu) || []).length;
  if (thaiCount >= 2) return "th-TH";

  const laoCount = (sample.match(/\p{Script=Lao}/gu) || []).length;
  if (laoCount >= 2) return "lo-LA";

  const hanCount = (sample.match(/\p{Script=Han}/gu) || []).length;
  if (hanCount >= 2 && !/[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample)) {
    return "zh-CN";
  }

  if (/[\u0900-\u097f]/.test(sample)) return "hi-IN";

  const prose = sample
    .replace(/[“"][^”"]{1,80}[”"]/g, " ")
    .replace(/(?:Công nghệ Phần mềm|Khoa học Máy tính|Hệ thống Thông tin|An toàn Thông tin|Quản trị Kinh doanh|Trí tuệ Nhân tạo|Đại học Duy Tân|Thông báo|Quy định|Quyết định|Sổ tay|Hướng dẫn|Kế hoạch|Danh sách|Học phí trình độ đại học|chuẩn CMU|chuẩn PSU|chuẩn PNU)/giu, " ");
  const englishWords = (prose.match(/\b(?:the|and|or|to|of|in|for|with|from|per|is|are|be|you|your|please|according|tuition|semester|credit|credits|academic|year|open|sign|register|registration|course|courses|student|students|notice|guide|portal|study|program|programme|cohort|major|check|submit|deadline|exam|grade|where|when|how|what|can|must|should|below|matching|rows|sources?|document|documents)\b/gi) || []).length;
  const proseViDiacritics = (prose.normalize("NFD").match(/[đĐ]|[a-z][\u0300-\u0303\u0306\u0309\u031b\u0323\u0302]/gi) || []).length;
  if (englishWords >= 3 && englishWords > proseViDiacritics) {
    if (fallback === "en-GB" || fallback === "en-AU") return fallback;
    return "en-US";
  }

  if (/[đĐ]|[a-z][\u0300-\u0303\u0306\u0309\u031b\u0323\u0302]/i.test(sample.normalize("NFD"))) return "vi-VN";

  const fallbackMap: Record<string, string> = {
    vi: "vi-VN",
    en: "en-US",
    "en-GB": "en-GB",
    "en-AU": "en-AU",
    th: "th-TH",
    ja: "ja-JP",
    lo: "lo-LA",
    ko: "ko-KR",
    zh: "zh-CN",
    hi: "hi-IN",
  };
  return fallbackMap[fallback] || "en-US";
}

export function matchingVoice<T extends { lang: string; name?: string }>(voices: T[], language: string): T | undefined {
  const normalized = language.toLowerCase().replaceAll("_", "-");
  const code = normalized.split("-")[0];
  const exactMatches = voices.filter((voice) => voice.lang.toLowerCase().replaceAll("_", "-") === normalized);
  const candidates = exactMatches.length
    ? exactMatches
    : voices.filter((voice) => voice.lang.toLowerCase().split(/[-_]/)[0] === code);
  if (!candidates.length) return undefined;
  return candidates.find((voice) =>
    typeof voice.name === "string" && /natural|neural|online|google|hoaimy|namminh|sunhi|injoon|xiaoxiao|yunxi|swara|madhur|aria|jenny|nanami|keita|premwadee|niwat|chinda|keomany|natasha|william|libby|sonia|ryan|microsoft/i.test(voice.name),
  ) ?? candidates[0];
}

// Chia đoạn văn bản đọc theo câu/cụm tự nhiên (hỗ trợ cả dấu câu CJK/Hindi) để tránh trình duyệt cắt âm khi đọc câu dài.
export function splitSpeechChunks(text: string, maxLength = 220): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const limit = Math.max(40, maxLength);
  const segments = clean.split(/(?<=[.!?…;:\n])\s+|(?<=[。！？；।])\s*/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  const pushPiece = (piece: string) => {
    const trimmed = piece.trim();
    if (!trimmed) return;
    if (!current) {
      current = trimmed;
    } else if (current.length + 1 + trimmed.length <= limit) {
      current = `${current} ${trimmed}`;
    } else {
      chunks.push(current);
      current = trimmed;
    }
  };

  for (const segment of segments) {
    if (segment.length <= limit) {
      pushPiece(segment);
      continue;
    }
    const subParts = segment.split(/(?<=,)\s+|(?<=[，、])\s*/).filter(Boolean);
    for (const part of subParts) {
      if (part.length <= limit) {
        pushPiece(part);
        continue;
      }
      const words = part.split(/\s+/);
      for (const word of words) {
        if (word.length > limit) {
          if (current) {
            chunks.push(current);
            current = "";
          }
          for (let i = 0; i < word.length; i += limit) {
            chunks.push(word.slice(i, i + limit));
          }
        } else {
          pushPiece(word);
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// Chỉ phát lượt voice đã gửi; không tự đọc lại nội dung hội thoại cũ khi mở trang.
export function shouldAutoPlay(enabled: boolean, busy: boolean, requestId: string | null, answerId?: string, status?: string): boolean {
  return enabled && !busy && !!requestId && answerId === requestId && status !== "processing";
}
