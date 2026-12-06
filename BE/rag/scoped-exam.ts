import { universityDate } from "./date";
import type { Answer } from "./answer";
import { rows } from "../db";
import { searchUniversityWeb } from "../web-search";
import { sourceAssessment } from "../web-sources";
import { normalize, type SourcePage } from "./parser";
import { examQuery, examScope } from "./exam-query";
import { indexedSchedules, officialSchedule, parseSchedule, type ExamEntry, type ScheduleIndex } from "./schedule-index";
import { timeChatStage } from "./chat-timing";
import type { Citation } from "@/lib/contracts";

type Query = NonNullable<ReturnType<typeof examQuery>>;
type Schedule = {
  document_id: string; revision_id: string; title: string; scope: string; url: string;
  version: number; mime: string; scope_key?: string | null; issued_on?: string | null;
  pages: SourcePage[];
  index?: ScheduleIndex;
};
function inRequestedTerm(doc: Pick<Schedule, "title" | "scope" | "url">, query: Query) {
  if (!URL.canParse(doc.url) || sourceAssessment(doc.url).tier !== "official" || !officialSchedule.test(normalize(doc.title))
      || /\b(?:du kien|ban nhap)\b/.test(normalize(doc.title))) return false;
  const scope = examScope(doc.title + " " + doc.scope);
  return scope.semester === query.semester && scope.year === query.year;
}

function citation(doc: Schedule, id: number, entry?: ExamEntry): Citation {
  return {
    id: String(id), chunkId: `${doc.revision_id}:exam:${entry?.page ?? 1}`, documentId: doc.document_id,
    revisionId: doc.revision_id, title: doc.title, version: doc.version, scope: doc.scope, url: doc.url,
    sourceTier: "official", page: entry?.page ?? 1, pageEnd: entry?.page ?? Math.max(1, doc.index?.pageCount ?? doc.pages.length),
    section: entry?.sheet ? `${entry.sheet} · Hàng ${entry.row}` : "Lịch thi", quote: entry?.evidence || doc.title,
  };
}

export function answerScopedExam(query: Query, schedules: Schedule[], webUnavailable = false, today = universityDate()): Answer {
  const { semester, year, phase, weeks, course, group, elapsed } = query;
  const term = `học kỳ ${semester} năm học ${year}`;
  const request = `${course}${group ? `, lớp/khối ${group}` : ""}`;
  const filtered = schedules.filter(doc => inRequestedTerm(doc, query))
    .sort((a, b) => (b.issued_on || "").localeCompare(a.issued_on || "") || b.version - a.version);
  const docs = filtered.filter((doc, idx) => !doc.scope_key || !filtered.slice(0, idx).some(other =>
    other.scope_key === doc.scope_key && examScope(other.title + " " + other.scope).phase === examScope(doc.title + " " + doc.scope).phase
    && Boolean(other.issued_on && other.issued_on > (doc.issued_on ?? ""))));
  const parsed = docs.map(doc => ({ doc, ...examScope(doc.title + " " + doc.scope), ...(doc.index ?? parseSchedule(doc.pages)) }));
  const primary = parsed.filter(item => (!phase || item.phase === phase) && (!weeks || item.weeks === weeks));
  const checked = primary.filter(item => item.complete && (!group ||
    item.entries.filter(entry => entry.course === course).every(entry => entry.groups.length > 0)));
  const incomplete = primary.filter(item => !checked.includes(item));
  const knownPhases = new Set(primary.map(item => item.phase).filter(Boolean));
  const missingPhases = phase
    ? !primary.length ? [phase] : phase === "2" && checked.length && !parsed.some(item => item.phase === "1") ? ["1"] : []
    : ["1", "2"].filter(item => !knownPhases.has(item));
  const missing = weeks
    ? primary.length ? undefined : `Lịch thi chính thức ${term}, tuần ${weeks}.`
    : missingPhases.length ? `Lịch thi chính thức ${term}, giai đoạn ${missingPhases.join(" và ")}.` : undefined;
  const matches = (items: typeof parsed) => items.flatMap(({ doc, phase, weeks, entries }) => entries
    .filter(entry => entry.course === course && (!group || entry.groups.includes(group)))
    .map(entry => ({ doc, phase, weeks, entry })));
  const selected = matches(primary);
  const alternatives = !selected.length && (phase || weeks) ? matches(parsed.filter(item => !primary.includes(item))) : [];
  const output: Answer = { status: "insufficient", content: "", reason: "exam_schedule_scoped",
    webStatus: "not_needed", citations: [], retrieval: [] };

  const addSchedules = (items: typeof parsed) => items.slice(0, 5).map(({ doc }) => {
    const id = output.citations.length + 1;
    output.citations.push(citation(doc, id));
    return `[${id}]`;
  }).join("");
  const addMatches = (items: typeof selected) => {
    const distinct = new Map<string, (typeof items)[number]>();
    for (const item of items) {
      const e = item.entry;
      const key = JSON.stringify([item.phase, e.day, e.time, e.room, e.location, [...e.groups].sort()]);
      if (!distinct.has(key)) distinct.set(key, item);
    }
    return [...distinct.values()].slice(0, 8).map(({ doc, phase: slotPhase, weeks: slotWeeks, entry }) => {
      const id = output.citations.length + 1;
      output.citations.push(citation(doc, id, entry));
      const context = [slotPhase ? `giai đoạn ${slotPhase}` : phase && "bảng chưa ghi giai đoạn",
        slotWeeks && `tuần ${slotWeeks}`,
        entry.groups.length && `khối ${entry.groups.join(", ")}`].filter(Boolean).join(", ");
      const rooms = entry.room && (/\d\s*[-,–/]\s*\d|\d{3}\s*,|toa nha.*toa nha/.test(normalize(entry.room))
        ? "danh sách phòng theo bảng nguồn, xem MyDTU để xác định phòng cá nhân" : `phòng ${entry.room}`);
      const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})$/.exec(entry.day);
      const examDay = parts ? [parts[3], parts[2].padStart(2, "0"), parts[1].padStart(2, "0")].join("-") : "";
      const timing = elapsed && examDay
        ? examDay < today ? "**Ngày thi theo lịch đã qua** · " : examDay > today ? "**Ca thi còn sắp tới** · " : "**Lịch ghi thi hôm nay** · "
        : "";
      return `• ${timing}${entry.day}, ${entry.time}${context ? ` (${context})` : ""}${rooms ? `, ${rooms}` : ""}${entry.location ? `, ${entry.location}` : ""} [${id}]`;
    }).join("\n");
  };
  if (selected.length) {
    const slots = addMatches(selected);
    const conflicting = new Set(selected.map(({ entry }) => `${entry.day}:${entry.time}`)).size > 1 && Boolean(group);
    return { ...output, status: conflicting ? "insufficient" : "answered",
      diagnostic: conflicting ? { kind: "answer_unverified", scope: term, missing: "Các nguồn đang ghi ca thi khác nhau cho cùng lớp. Kiểm tra thông báo điều chỉnh đúng lớp." } : undefined,
      content: `Lịch thi ${request} · ${term}.\n\n${slots}${conflicting ? "\n\nCác lịch trên ghi ca khác nhau. Cần đối chiếu thông báo điều chỉnh đúng lớp trước khi chọn ca." : ""}${elapsed ? "\n\nLịch công bố cho biết ca được xếp. Bạn có thể kiểm tra tình trạng dự thi hoặc điểm của mình trên myDTU." : ""}` };
  }
  const period = [phase && `giai đoạn ${phase}`, weeks && `tuần ${weeks}`].filter(Boolean).join(", ");
  const scope = period ? `${term}, ${period}` : term;
  const statements: string[] = [];
  if (checked.length)
    statements.push(`Mình chưa thấy ${request} trong ${period ? `lịch ${period}` : "các lịch đã kiểm tra"} của ${term} ${addSchedules(checked)}.`);
  if (incomplete.length)
    statements.push(`Một số lịch của ${scope} chưa có đủ nội dung bảng hoặc thông tin lớp để đối chiếu ${request} ${addSchedules(incomplete)}.`);
  if (alternatives.length) {
    const alternativeLabel = phase && alternatives.every(item => item.phase)
      ? "Lịch ở giai đoạn khác trong cùng học kỳ ghi" : "Các bảng lịch cùng học kỳ có ghi";
    statements.push(`${alternativeLabel}:\n${addMatches(alternatives)}`);
  }
  if (missing)
    statements.push(alternatives.length && phase
      ? `Bảng trên cho biết ca được xếp. Mình chưa tìm thấy tài liệu xác nhận tên đợt “giai đoạn ${phase}” cho câu hỏi này.`
      : `Để đối chiếu ${request}, mình còn thiếu ${missing.charAt(0).toLowerCase() + missing.slice(1)}`);
  if (webUnavailable) statements.push("Tra cứu web đang gián đoạn.");
  if (!statements.length) statements.push(`Mình chưa tìm thấy lịch phù hợp cho ${request} trong ${scope}.`);
  const kind = alternatives.length ? "partial" :
    incomplete.length ? "lookup_failed" :
    (phase || weeks) && checked.length ? "not_listed" :
    webUnavailable && missing ? "lookup_failed" :
    missing ? "source_missing" : "not_listed";
  return { ...output, content: statements.join("\n\n"), diagnostic: { kind, scope: `${request} · ${scope}`, missing } };
}

export async function scopedExamLookup(question: string, query: Query, useWeb: boolean, signal?: AbortSignal): Promise<Answer> {
  if (!query.semester || !query.year) return {
    status: "clarification", reason: "exam_term_required", webStatus: "not_needed",
    content: `Bạn cho mình ${query.semester ? "năm học" : query.year ? "học kỳ" : "học kỳ và năm học"} của lịch thi ${query.course} để mình đối chiếu đúng giai đoạn.`,
    diagnostic: { kind: "needs_detail" }, citations: [], retrieval: [],
  };
  const candidates = await timeChatStage("search", "official_exam_schedules", async () => {
    const active = await rows<Omit<Schedule, "pages">>(`SELECT d.id document_id,r.id revision_id,r.title_snapshot title,
        r.scope_snapshot scope,r.source_url url,r.version,r.mime,r.scope_key,r.issued_on
      FROM documents d JOIN revisions r ON r.id=d.active_revision
      WHERE d.deleted_at IS NULL AND r.status='published' AND r.source_url IS NOT NULL`);
    const eligible = active.filter(doc => inRequestedTerm(doc, query));
    if (!eligible.length) return [];
    const indexes = await timeChatStage("search", "exact_exam_sql", () =>
      indexedSchedules(eligible.map(doc => doc.revision_id), query.course));
    const legacy = eligible.filter(doc => !indexes.has(doc.revision_id));
    const stored = legacy.length ? await rows<{ id: string; pages_json: string | null }>(
      `SELECT id,pages_json FROM revisions WHERE id IN (${legacy.map(() => "?").join(",")})`, ...legacy.map(doc => doc.revision_id)) : [];
    const pages = new Map(stored.map(row => [row.id, JSON.parse(row.pages_json || "[]") as SourcePage[]]));
    return eligible.map(doc => ({ ...doc, index: indexes.get(doc.revision_id), pages: pages.get(doc.revision_id) || [] }));
  });
  const local = answerScopedExam(query, candidates);
  if (!useWeb || local.status === "answered" || !local.diagnostic?.missing ||
      (query.elapsed && local.diagnostic.kind === "partial")) return local;
  const result = await timeChatStage("search", "web_exam_schedules", () =>
    searchUniversityWeb(question, signal).catch(() => null));
  signal?.throwIfAborted();
  const web = (result?.sources ?? []).filter(source => source.official && !candidates.some(doc => doc.url === source.url))
    .filter(source => inRequestedTerm({ title: source.title, scope: "", url: source.url }, query))
    .map((source): Schedule => ({
      document_id: "web", revision_id: "web", title: source.title, scope: "", url: source.url, mime: "", version: 1,
      pages: [{ page: source.page || 1, text: source.text, ocr: true }],
    }));
  return answerScopedExam(query, [...candidates, ...web], !result);
}
