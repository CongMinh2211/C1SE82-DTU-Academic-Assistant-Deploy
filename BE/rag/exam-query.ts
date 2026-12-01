import { normalize } from "./parser";

export function examQuery(question: string) {
  const q = normalize(question);
  if (!/\b(?:lich thi|thi mon|ngay thi|exam)\b/.test(q)) return null;
  const match = q.match(/\b((?:[a-z]+-)*[a-z]{2,})\s*(\d{3})([a-z]+)?\b/);
  if (!match) return null;
  const explicitClass = q.match(/\b(?:lop|khoi)\s+([a-z]+)\b/)?.[1];
  return { course: `${match[1]} ${match[2]}`.toUpperCase(), group: (explicitClass || match[3] || "").toUpperCase() };
}

// Chỉ nối lượt trả lời ngắn về lớp với chủ đề lịch thi gần nhất.
// Một câu hỏi mới về chủ đề khác chấm dứt ngữ cảnh lịch thi.
export function resolveExamQuestion(question: string, history: { role: string; content: string }[]): string | null {
  if (examQuery(question)) return question;
  const q = normalize(question).trim().replace(/[?.!]+$/, "");
  const shortGroup = q.match(/^(?:(?:lop|khoi)(?: thi)?\s+)?([a-z]{1,5})$/)?.[1];
  const bareCourse = /^(?:[a-z]+-)*[a-z]{2,}\s*\d{3}[a-z]*$/i.test(q);
  if (!shortGroup && !bareCourse) return null;
  for (const turn of [...history].reverse()) {
    if (turn.role !== "user") continue;
    const previous = examQuery(turn.content);
    if (previous) return bareCourse ? `lịch thi ${question}` : `lịch thi ${previous.course} lớp ${shortGroup}`;
    if (!/^(?:(?:lop|khoi)(?: thi)?\s+)?[a-z]{1,5}[?.!]?$/i.test(normalize(turn.content).trim())) break;
  }
  return null;
}

export function matchesExamRow(text: string, query: NonNullable<ReturnType<typeof examQuery>>) {
  const course = text.match(/Mã môn \([A-Z]+\d+\):\s*([^|]+)/i)?.[1].trim().toUpperCase();
  if (course !== query.course) return false;
  if (!query.group) return true;
  const groups = text.match(/Khối thi \([A-Z]+\d+\):[^|]*?\(([^)]+)\)/i)?.[1];
  return !!groups?.split(/[-,\s]+/).includes(query.group);
}
