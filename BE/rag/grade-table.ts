import { citationFromEvidence } from "./citations";
import type { ActiveContext } from "./conversation-memory";
import { normalize } from "./parser";
import type { Evidence } from "./retrieve";
import type { Answer } from "./answer";
import published3197 from "./grade-conversion-3197.json";

export const publishedGradeTable: Evidence = {
  id: "GRADE3197", chunkId: `web:${published3197.url}#page=${published3197.page}`,
  documentId: "web", revisionId: "dtu-3197-2021", version: 1, score: 1, sourceTier: "official",
  title: "Quy định 3197 về đào tạo theo tín chỉ – DTU", section: "Điều 5 · Bảng quy đổi các thang điểm",
  page: published3197.page, pageEnd: published3197.page, url: published3197.url,
  scope: "Chỉ áp dụng cho khóa và chương trình thuộc phạm vi Quyết định 3197 năm 2021.",
  text: published3197.rows.join("\n"),
};

// The three numeric columns and letter must come from a single source row.
export function gradeBands(text: string) {
  const bands = [];
  for (const row of text.split(/\r?\n/)) {
    const match = /(?:^|\s)(\d{1,2}(?:[.,]\d+)?)\s*(?:[|–—-]\s*|\s+)(\d{1,2}(?:[.,]\d+)?)\s*(?:\|\s*|\s+)([A-DF][+-]?)\s*(?:\|\s*|\s+)([0-4](?:[.,]\d+)?)(?:\s*\|)?\s*$/i.exec(row);
    if (!match) continue;
    const value = (raw: string) => Number(raw.replace(",", "."));
    const [, low, high, letter, points] = match;
    const min = value(low), max = value(high), grade = value(points);
    if (min <= max && max <= 10 && grade <= 4) bands.push({ min, max, letter: letter.toUpperCase(), grade, row });
  }
  return bands;
}

export function conversionTableAnswer(evidence: Evidence[], context: ActiveContext, full: boolean): Answer | null {
  const tables = new Map<string, Map<number, ReturnType<typeof gradeBands>[number] & { source: Evidence }>>();
  const tableRevisions = new Set(evidence.filter(source => /\b(?:quy doi (?:cac )?thang diem|bang quy doi|thang diem 10)\b/.test(normalize(source.text + " " + source.section))).map(source => source.revisionId));
  for (const source of evidence) {
    if (!tableRevisions.has(source.revisionId)) continue;
    const group = tables.get(source.revisionId);
    const bands = gradeBands(source.text);
    if (!bands.length) continue;
    const existing = group ?? new Map();
    for (const band of bands) {
      const prior = existing.get(band.min);
      if (prior && (prior.max !== band.max || prior.letter !== band.letter || prior.grade !== band.grade)) return null;
      if (!prior) existing.set(band.min, { ...band, source });
    }
    tables.set(source.revisionId, existing);
  }
  if (tables.size !== 1) return null;
  const bands = [...tables.values()][0];
  const ordered = [...bands.values()].sort((a, b) => a.min - b.min);
  if (ordered[0].min !== 0 || ordered.at(-1)?.max !== 10 ||
      ordered.some((row, i) => i > 0 && Math.round((row.min - ordered[i - 1].max) * 10) !== 1)) return null;
  const score = context.scale10Score === undefined ? undefined : Number(context.scale10Score);
  const selected = score === undefined ? undefined : ordered.find(b => b.min <= score && score <= b.max);
  if (score !== undefined && !selected) return null;
  const sources = [...new Map((full ? ordered : selected ? [selected] : ordered).map(b => [b.source.page, b.source])).values()];
  const citations = sources.map((source, i) => citationFromEvidence(source, String(i + 1)));
  const cite = (page: number) => "[" + citations.find(c => c.page === page)?.id + "]";
  const decimal = (n: number, digits: number) => n.toFixed(digits).replace(".", ",");
  const heading = "Theo bảng trong **" + sources[0].title + "**, áp dụng nếu khóa và chương trình của bạn thuộc văn bản này.";
  const result = selected ? "**" + String(score).replace(".", ",") + "/10 → " + selected.letter + " → " + decimal(selected.grade, 2) + "/4**. " + cite(selected.source.page) : "";
  const table = full || !selected ? [
    "| Điểm hệ 10 | Điểm chữ | Điểm hệ 4 | Nguồn |",
    "| --- | --- | --- | --- |",
    ...ordered.slice().reverse().map(row => `| ${decimal(row.min, 1)}–${decimal(row.max, 1)} | ${row.letter} | ${decimal(row.grade, 2)} | ${cite(row.source.page)} |`),
  ].join("\n") : "";
  return { status: "answered", content: [heading, result, table].filter(Boolean).join("\n\n"), citations,
    retrieval: sources.map(source => ({ chunkId: source.chunkId, score: source.score })),
    reason: "structured_grade_conversion", webStatus: "not_needed" };
}
