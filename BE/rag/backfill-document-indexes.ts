import { db, rows } from "../db";
import { storeTuitionRows, tuitionTableDocument } from "./tuition-index";
import { storeDocumentPages } from "./document-pages";
import { officialSchedule, storeScheduleIndex } from "./schedule-index";
import { normalize, type SourcePage } from "./parser";

export async function backfillDocumentIndexes() {
  const items = await rows<{ id: string; title: string; scope: string; has_pages: number; has_schedule: number; has_tuition: number }>(
    `SELECT r.id,r.title_snapshot title,r.scope_snapshot scope,
       CASE WHEN EXISTS (SELECT 1 FROM document_pages p WHERE p.revision_id=r.id) THEN 1 ELSE 0 END has_pages,
       CASE WHEN EXISTS (SELECT 1 FROM exam_schedule_indexes i WHERE i.revision_id=r.id) THEN 1 ELSE 0 END has_schedule,
       CASE WHEN EXISTS (SELECT 1 FROM tuition_table_rows t WHERE t.revision_id=r.id) THEN 1 ELSE 0 END has_tuition
     FROM revisions r JOIN documents d ON d.id=r.document_id AND d.active_revision=r.id
     WHERE r.status='published' AND r.pages_json IS NOT NULL AND d.deleted_at IS NULL`,
  );
  let pageIndexes = 0;
  let scheduleIndexes = 0;
  let tuitionIndexes = 0;
  let failed = 0;
  for (const item of items) {
    const needSchedule = !item.has_schedule && officialSchedule.test(normalize(item.title));
    const needTuition = !item.has_tuition && tuitionTableDocument(item.title, item.scope);
    if (item.has_pages && !needSchedule && !needTuition) continue;
    try {
      const added = await db().transaction(async () => {
        const current = await db().prepare(
          `SELECT r.pages_json FROM revisions r JOIN documents d ON d.id=r.document_id
           WHERE r.id=? AND r.status='published' AND d.active_revision=r.id AND d.deleted_at IS NULL`,
        ).get(item.id) as { pages_json: string | null } | undefined;
        if (!current?.pages_json) return;
        const pages = JSON.parse(current.pages_json) as SourcePage[];
        if (!Array.isArray(pages) || !pages.every(page => Number.isSafeInteger(page?.page) && typeof page.text === "string"))
          throw new Error("Invalid published page snapshot");
        if (!item.has_pages) await storeDocumentPages(item.id, pages);
        if (needSchedule) await storeScheduleIndex(item, pages);
        let tuition = false;
        if (needTuition) {
          const chunks = await rows<{ id: string; text: string }>("SELECT id,text FROM chunks WHERE revision_id=?", item.id);
          tuition = (await storeTuitionRows(item, chunks)) > 0;
        }
        return { pages: !item.has_pages, schedule: needSchedule, tuition };
      })();
      if (added?.pages) pageIndexes++;
      if (added?.schedule) scheduleIndexes++;
      if (added?.tuition) tuitionIndexes++;
    } catch {
      failed++;
    }
  }
  return { pageIndexes, scheduleIndexes, tuitionIndexes, failed };
}
