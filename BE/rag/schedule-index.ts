import { db, rows } from "../db";
import { examRowDetails } from "./exam-query";
import { normalize, type SourcePage } from "./parser";

export type ExamEntry = NonNullable<ReturnType<typeof examRowDetails>> & {
  course: string; groups: string[]; page: number; evidence: string;
  sheet?: string; row?: number;
};
export const officialSchedule = /\b(?:lich thi|danh sach thi|exam schedule)\b/;

function courseCode(value: string) {
  return /^((?:[a-z]+-)*[a-z]+)\s*(\d{3})$/i.exec(value.trim())?.slice(1).join(" ").toUpperCase();
}

function tableFields(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
}

export function parseSchedule(pages: SourcePage[]) {
  const entries: ExamEntry[] = [];
  const complete = pages.length > 0 && pages.every((page, index) => page.page === index + 1);
  let incomplete = !complete;
  for (const page of pages) {
    let headers: string[] = [];
    let parsed = 0;
    for (const line of page.text.split(/\r?\n/)) {
      let fields: [string, string][] = [];
      const locator = /^\[Sheet (.+?) \| Hàng (\d+)\]/.exec(line);
      if (locator) {
        fields = line.replace(/^\[Sheet .+? \| Hàng \d+\]\s*/, "").split(" | ").flatMap(part => {
          const match = /^(.+?)\s*\([A-Z]+\d+\):\s*(.+)$/i.exec(part);
          return match ? [[normalize(match[1]), match[2]]] : [];
        });
        if (!fields.some(([name, value]) => /^(ma mon|ma hoc phan|gio thi|khoi thi)$/.test(name)
          || (name === "ngay thi" && /^\d/.test(value))
          || (/^(stt|tt)$/.test(name) && /^\d+$/.test(value)))) continue;
      } else if (line.includes("|")) {
        const cells = tableFields(line);
        const names = cells.map(normalize);
        if (names.some(name => /^(ma mon|ma hoc phan)$/.test(name)) && names.some(name => /^(ngay thi|ngay)$/.test(name))) {
          headers = names;
          continue;
        }
        if (headers.length && !cells.every(cell => /^:?-+:?$/.test(cell))) {
          if (cells.length !== headers.length) incomplete = true;
          fields = headers.map((name, index) => [name, cells[index] || ""]);
        }
      }
      if (!fields.length) {
        if (headers.length && /\b\d{1,2}[/.-]\d{1,2}[/.-]20\d{2}\b/.test(line)) incomplete = true;
        continue;
      }
      const values = new Map(fields);
      const rawCode = values.get("ma mon") || values.get("ma hoc phan") || "";
      if (/^(?:ma mon|ma hoc phan|ma hp)$/i.test(normalize(rawCode))) continue;
      const course = courseCode(rawCode);
      const details = examRowDetails(fields.map(([name, value], index) => {
        const examField = name === "ngay" ? "ngay thi" : name === "gio" ? "gio thi" : name;
        return `${examField} (A${index + 1}): ${value}`;
      }).join(" | "));
      if (!course || !details) {
        incomplete = true;
        continue;
      }
      const group = values.get("khoi thi") || values.get("lop thi") || values.get("lop") || values.get("khoi") || "";
      const groups = (group.match(/\(([^)]+)\)/)?.[1] || group)
        .toUpperCase().split(/[-,\s]+/).filter(value => /^[A-Z][A-Z0-9]*$/.test(value) && !["LOP", "KHỐI"].includes(value));
      entries.push({ ...details, course, groups, page: page.page, evidence: line.trim(),
        ...(locator ? { sheet: locator[1], row: Number(locator[2]) } : {}) });
      parsed++;
    }
    if (!parsed || page.ocr) incomplete = true;
  }
  return { entries, complete: !incomplete };
}


export type ScheduleIndex = ReturnType<typeof parseSchedule> & { pageCount: number };

export async function storeScheduleIndex(revision: { id: string; title: string }, pages: SourcePage[]) {
  if (!officialSchedule.test(normalize(revision.title))) return;
  const { complete, entries } = parseSchedule(pages);
  await db().prepare("DELETE FROM exam_schedule_indexes WHERE revision_id=?").run(revision.id);
  await db().prepare("INSERT INTO exam_schedule_indexes(revision_id,complete,page_count) VALUES (?,?,?)")
    .run(revision.id, complete ? 1 : 0, pages.length);
  // Keep atomic rows and original locators. This runs in the revision indexing transaction.
  for (let offset = 0; offset < entries.length; offset += 100) {
    const batch = entries.slice(offset, offset + 100);
    await db().prepare(
      `INSERT INTO exam_schedule_rows(revision_id,row_number,course,entry_json) VALUES ${batch.map(() => "(?,?,?,?)").join(",")}`,
    ).run(...batch.flatMap((entry, index) => [revision.id, offset + index, entry.course, JSON.stringify(entry)]));
  }
}

export async function indexedSchedules(revisions: string[], course: string) {
  const params = revisions.map(() => "?").join(",");
  const records = await rows<{ revision_id: string; complete: number; page_count: number; entry_json: string | null }>(
    `SELECT i.revision_id,i.complete,i.page_count,t.entry_json
     FROM exam_schedule_indexes i
     LEFT JOIN exam_schedule_rows t ON t.course=? AND t.revision_id=i.revision_id
     WHERE i.revision_id IN (${params}) ORDER BY i.revision_id,t.row_number`,
    course, ...revisions,
  );
  const result = new Map<string, ScheduleIndex>();
  for (const record of records) {
    let item = result.get(record.revision_id);
    if (!item) {
      item = { entries: [], complete: record.complete === 1, pageCount: record.page_count };
      result.set(record.revision_id, item);
    }
    if (record.entry_json) item.entries.push(JSON.parse(record.entry_json) as ExamEntry);
  }
  return result;
}
