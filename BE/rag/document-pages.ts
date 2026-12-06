import { db, rows } from "../db";
import type { SourcePage } from "./parser";

// Called inside the same transaction that commits the revision's chunks.
export async function storeDocumentPages(revisionId: string, pages: SourcePage[]) {
  await db().prepare("DELETE FROM document_pages WHERE revision_id=?").run(revisionId);
  for (let offset = 0; offset < pages.length; offset += 100) {
    const batch = pages.slice(offset, offset + 100);
    await db().prepare(
      `INSERT INTO document_pages(revision_id,page,text,ocr) VALUES ${batch.map(() => "(?,?,?,?)").join(",")}`,
    ).run(...batch.flatMap(page => [revisionId, page.page, page.text, page.ocr ? 1 : 0]));
  }
}

export async function documentPages(ranges: { revisionId: string; first: number; last: number }[]) {
  const result = new Map<string, SourcePage[]>();
  if (!ranges.length) return result;
  const indexed = await rows<{ revision_id: string; page: number | null; text: string | null; ocr: number | null; has_index: number }>(
    `WITH requested(revision_id,first_page,last_page) AS (
       VALUES ${ranges.map(() => "(CAST(? AS TEXT),CAST(? AS INTEGER),CAST(? AS INTEGER))").join(",")})
     SELECT DISTINCT q.revision_id,p.page,p.text,p.ocr,
       CASE WHEN EXISTS (SELECT 1 FROM document_pages i WHERE i.revision_id=q.revision_id) THEN 1 ELSE 0 END AS has_index
     FROM requested q LEFT JOIN document_pages p
       ON p.revision_id=q.revision_id AND p.page BETWEEN q.first_page AND q.last_page
     ORDER BY q.revision_id,p.page`,
    ...ranges.flatMap(({ revisionId, first, last }) => [revisionId, first, last]),
  );
  const legacy = new Set<string>();
  for (const { revision_id, page, text, ocr, has_index: stored } of indexed) {
    if (!stored) legacy.add(revision_id);
    if (page === null || text === null) continue;
    const pages = result.get(revision_id) ?? [];
    pages.push({ page, text, ocr: Boolean(ocr) });
    result.set(revision_id, pages);
  }
  if (legacy.size) {
    const snapshots = await rows<{ id: string; pages_json: string | null }>(
      `SELECT id,pages_json FROM revisions WHERE id IN (${[...legacy].map(() => "?").join(",")})`, ...legacy,
    );
    for (const item of snapshots) {
      const windows = ranges.filter(range => range.revisionId === item.id);
      const pages = (JSON.parse(item.pages_json || "[]") as SourcePage[]).filter(page =>
        windows.some(window => page.page >= window.first && page.page <= window.last));
      result.set(item.id, pages);
    }
  }
  return result;
}
