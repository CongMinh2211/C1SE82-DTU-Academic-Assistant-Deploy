import { rows } from "../db";
import type { Answer } from "./answer";
import { timeChatStage } from "./chat-timing";
import { normalize } from "./parser";

type SchedulePage = {
  documentId: string;
  revisionId: string;
  chunkId: string;
  title: string;
  scope: string;
  version: number;
  page: number;
  text: string;
  url: string | null;
};

const scheduleRow = /^([A-Z][A-Z0-9]*\.[A-Z0-9]+)\s+\d+\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(Sáng|Chiều|Tối)\s+([A-Z0-9.-]+)(?=\s|$)/iu;

export async function indexedCapstoneSchedule(question: string): Promise<Answer | null> {
  const q = normalize(question);
  const project = /\bcapstone\s*([12])\b/.exec(q)?.[1];
  const period = /\b(?:thang\s+)?(0?[1-9]|1[0-2])\s*(?:[/.-]|\s+nam\s+)\s*(20\d{2})\b/.exec(q);
  const scheduleIntent = /\b(?:lich|khi nao|ngay nao|buoi nao|phong nao)\b/.test(q);
  if (!project || !period || !scheduleIntent || !/\bbao ve\b/.test(q) ||
      !/\bcmu\b/.test(q) || /https?:\/\/|\b(?:web|website|internet|moi nhat|cap nhat|hien tai|dieu kien|thu tuc|le phi|tai lieu nop|so sanh|soan|viet|may gio|gio nao|khung gio|bat dau luc|ket thuc luc)\b/.test(q)) return null;
  const groups = [...new Set(q.match(/\b[a-z][a-z0-9]*\.[a-z0-9]+\b/g) ?? [])];
  if (groups.length > 1) return null;
  const group = groups[0]?.toUpperCase();
  const [, month, year] = period;

  const pages = await timeChatStage("search", "indexed_capstone_schedule", () => rows<SchedulePage>(
    'SELECT d.id AS "documentId",r.id AS "revisionId",d.title,d.scope,r.version,p.page,p.text,d.source_url AS url,' +
    ' (SELECT MIN(c.id) FROM chunks c WHERE c.revision_id=r.id AND c.page=p.page) AS "chunkId"' +
    " FROM documents d JOIN revisions r ON r.id=d.active_revision AND r.document_id=d.id" +
    " JOIN document_pages p ON p.revision_id=r.id" +
    " WHERE d.deleted_at IS NULL AND r.status='published' AND r.mime='application/pdf'" +
    " AND LOWER(d.title) LIKE '%capstone%' AND LOWER(p.text) LIKE '%capstone%' AND p.ocr=0" +
    " ORDER BY r.id,p.page LIMIT 121",
  ));
  if (pages.length > 120) return null;
  const matching = await timeChatStage("verify", "indexed_schedule_rows", async () => pages.flatMap(page => {
    const heading = page.text.split("\n").slice(0, 8).map(normalize).join(" ");
    if (!page.chunkId || !new RegExp("\\bcapstone\\s*" + project + "\\b").test(heading) ||
        !/\bcmu\b/.test(heading)) return [];
    return page.text.split("\n").flatMap(line => {
      const match = scheduleRow.exec(line.trim());
      if (!match) return [];
      const [, code, day, rowMonth, rowYear, shift, room] = match;
      if (Number(rowMonth) !== Number(month) || rowYear !== year || (group && code.toUpperCase() !== group)) return [];
      const date = day.padStart(2, "0") + "/" + rowMonth.padStart(2, "0") + "/" + year;
      return [{ page, code: code.toUpperCase(), date, shift, room, quote: match[0] }];
    });
  }));
  const unique = [...new Map(matching.map(row => [[row.page.revisionId, row.code, row.date, row.shift, row.room].join("|"), row])).values()];
  if (!unique.length || new Set(unique.map(row => row.page.revisionId)).size !== 1 || (group && unique.length !== 1)) return null;
  unique.sort((a, b) => a.date.localeCompare(b.date));
  const first = unique[0];
  const last = unique[unique.length - 1];
  const cited = group || first.date === last.date ? [first] : [first, last];
  const content = group
    ? "Nhóm **" + first.code + "** bảo vệ Capstone " + project + " chương trình CMU vào **" + first.shift.toLowerCase() + " ngày " + first.date + "**, tại phòng **" + first.room + "**. [1]"
    : first.date === last.date
      ? "Lịch ghi nhận ca bảo vệ Capstone " + project + " chương trình CMU vào **" + first.date + "**. [1]"
      : "Theo các ca trong lịch, Capstone " + project + " chương trình CMU diễn ra từ **" + first.date + "** [1] đến **" + last.date + "** [2]. Ngày, buổi và phòng cụ thể tùy nhóm.";
  return {
    content, status: "answered", reason: "indexed_capstone_schedule", webStatus: "not_needed",
    citations: cited.map(({ page, quote }, index) => ({
      id: String(index + 1), chunkId: page.chunkId, documentId: page.documentId, revisionId: page.revisionId,
      title: page.title, version: page.version, page: page.page, pageEnd: page.page, scope: page.scope,
      section: "Lịch bảo vệ Capstone " + project, quote, ...(page.url ? { url: page.url } : {}),
    })),
    retrieval: cited.map(({ page }) => ({ chunkId: page.chunkId, score: 1 })),
  };
}
