import { normalize } from "./parser";

export function examQuery(question: string) {
  const q = normalize(question);
  if (!/\b(?:lich thi|thi mon|ngay thi|exam)\b/.test(q)) return null;
  const match = q.match(/\b((?:[a-z]+-)*[a-z]{2,})\s*(\d{3})\s*([a-z]+)?\b/);
  if (!match) return null;
  const explicitClass = q.match(/\b(?:lop|khoi)\s+([a-z]+)\b/)?.[1];
  return { course: `${match[1]} ${match[2]}`.toUpperCase(), group: (explicitClass || match[3] || "").toUpperCase() };
}

export function matchesExamRow(text: string, query: NonNullable<ReturnType<typeof examQuery>>) {
  const course = text.match(/Mã môn \([A-Z]+\d+\):\s*([^|]+)/i)?.[1].trim().toUpperCase();
  if (course !== query.course) return false;
  if (!query.group) return true;
  const groups = text.match(/Khối thi \([A-Z]+\d+\):[^|]*?\(([^)]+)\)/i)?.[1];
  return !!groups?.split(/[-,\s]+/).includes(query.group);
}
