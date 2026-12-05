import courses from "./reviewed-course-sources.json";
import type { Answer } from "./answer";
import { normalize } from "./parser";

const catalog = Object.values(courses).flatMap(course => "catalog" in course ? [course.catalog] : []);
const words = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, " ").trim();
const genericWords = new Set(words("hai học phần môn đồ án so sánh đối chiếu và với khác nhau giống điểm gì nào giữa của ngành chương trình chuẩn ở tại DTU có em mình giúp cho nội dung mã số tín chỉ điều kiện tiên quyết về").split(" "));

// Only a comparison fully covered by catalog fields can skip generation. Extra criteria
// (dates, a particular class, tuition, etc.) go through normal retrieval and verification.
export function courseComparison(question: string): Answer | undefined {
  const query = " " + words(question) + " ";
  if (!/ (?:so sanh|doi chieu|khac nhau|giong nhau) /.test(query)) return;
  const rows = catalog.filter(row => [row.name, row.code].some(name => query.includes(" " + words(name) + " ")));
  if (rows.length < 2 || new Set(rows.map(row => row.program)).size !== 1) return;
  const program = rows[0].program;
  // Insist on the programme or exact course codes to avoid assuming a student's major.
  if (!query.includes(words(program).replace(" chuan", "")) && !query.includes(words(program))
      && !rows.every(row => query.includes(" " + words(row.code) + " "))) return;
  const supported = new Set([...genericWords, ...words(program).split(" "), ...rows.flatMap(row => words(row.name + " " + row.code).split(" "))]);
  if (query.trim().split(" ").some(token => !supported.has(token))) return;
  const citations = rows.map((row, i) => ({
    id: String(i+1), chunkId: "web:" + row.url, documentId: "web", revisionId: "web", version: 1,
    title: row.name + " · " + program, section: row.code, page: 1, pageEnd: 1, url: row.url,
    scope: program, quote: row.excerpt, sourceTier: "official" as const,
  }));
  const details = rows.map((row, i) => {
    const requirement = row.prerequisite ? "Học phần tiên quyết là " + row.prerequisite + "." : "Chương trình không ghi học phần tiên quyết.";
    return "**" + row.name + " (" + row.code + ")** · " + row.credits + " tín chỉ. " + row.description + " " + requirement + " [" + (i+1) + "]";
  });
  return { content: ["Theo chương trình " + program + " của DTU,", ...details].join("\n\n"),
    status: "answered", reason: "reviewed_course_comparison", citations, retrieval: [], webStatus: "not_needed" };
}
