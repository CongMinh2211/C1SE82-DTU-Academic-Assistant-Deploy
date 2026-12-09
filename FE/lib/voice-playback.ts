// Làm gọn văn bản trước khi đọc; số trích dẫn và URL vẫn còn nguyên trên màn hình.
export function speechText(content: string): string {
  return content.replace(/https?:\/\/[^\s<>]+/g, " ")
    .replace(/\[\d+\]/g, " ").replace(/[*_#`]/g, " ")
    .replace(/\s+/g, " ").trim();
}

// Nhận diện cả dấu tiếng Việt tổ hợp lẫn ký tự Unicode dựng sẵn.
export function speechLanguage(content: string, fallback: string): string {
  if (/[\u0900-\u097f]/.test(content)) return "hi-IN";
  if (/[đĐ]|[a-z][\u0300-\u0303\u0306\u0309\u031b\u0323\u0302]/i.test(content.normalize("NFD"))) return "vi-VN";
  return fallback === "vi" ? "vi-VN" : fallback === "hi" ? "hi-IN" : "en-US";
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
    typeof voice.name === "string" && /natural|neural|online|google|hoaimy|namminh|microsoft/i.test(voice.name),
  ) ?? candidates[0];
}

// Chia đoạn văn bản đọc theo câu/cụm tự nhiên để tránh trình duyệt cắt âm khi đọc câu dài.
export function splitSpeechChunks(text: string, maxLength = 220): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const limit = Math.max(40, maxLength);
  const segments = clean.split(/(?<=[.!?…;:\n])\s+/).filter(Boolean);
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
    const subParts = segment.split(/(?<=,)\s+/).filter(Boolean);
    for (const part of subParts) {
      if (part.length <= limit) {
        pushPiece(part);
        continue;
      }
      for (const word of part.split(/\s+/)) {
        if (word.length > limit) {
          if (current) {
            chunks.push(current);
            current = "";
          }
          chunks.push(word);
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
