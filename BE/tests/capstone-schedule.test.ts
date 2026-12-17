import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const tempDir = mkdtempSync(join(tmpdir(), "dtu-capstone-schedule-test-"));
process.env.APP_DATA_DIR = tempDir;
process.env.DATABASE_URL = "";

const { db } = await import("../db");
const { storeDocumentPages } = await import("../rag/document-pages");
const { indexedCapstoneSchedule } = await import("../rag/capstone-schedule");

function insertPublishedPdf(docId: string, revisionId: string, title: string, url: string) {
  const date = "2026-12-01";
  db().prepare("INSERT INTO documents(id,title,topic,source_kind,source_url,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, title, "Capstone", "upload", url, revisionId, date, date);
  db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run(revisionId, docId, 1, revisionId, "", "application/pdf", title, "CMU", url, "published", date);
}

async function seedPages(docId: string, revisionId: string, pages: { page: number; text: string }[]) {
  for (const { page, text } of pages) {
    await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(`${revisionId}-p${page}`, revisionId, docId, page, page, "", text, text, "{}");
  }
  await storeDocumentPages(revisionId, pages);
}

test.after(async () => {
  await db().close();
  rmSync(tempDir, { recursive: true, force: true });
});

test("indexedCapstoneSchedule summarizes compound Capstone 1 and 2 in both single PDF and split-revision PDFs", async () => {
  const combinedUrl = "https://is.duytan.edu.vn/capstone-1-2.pdf";
  insertPublishedPdf("doc-both", "rev-both", "Danh sách hội đồng bảo vệ Capstone 1 & 2 tháng 12/2026", combinedUrl);
  await seedPages("doc-both", "rev-both", [
    {
      page: 1,
      text: "LỊCH BẢO VỆ ĐỒ ÁN CAPSTONE 2 CHƯƠNG TRÌNH CMU\nC2SE.01 1 13/12/2026 Tối G501\nC2SE.02 2 14/12/2026 Chiều G502",
    },
    {
      page: 4,
      text: "LỊCH BẢO VỆ ĐỒ ÁN CAPSTONE 1 CHƯƠNG TRÌNH CMU\nC1SE.11 1 14/12/2026 Chiều 505G\nC1SE.12 2 20/12/2026 Sáng 506G",
    },
  ]);

  for (const query of [
    "Lịch bảo vệ đồ án Capstone 1 và 2 chuẩn CMU đợt tháng 12/2026 như thế nào?",
    "Lịch bảo vệ Capstone 1 & 2 chuẩn CMU tháng 12/2026?",
    "Lịch bảo vệ Cap 1, 2 chuẩn CMU tháng 12/2026",
    "Lịch bảo vệ Capstone 1/2 chuẩn CMU tháng 12/2026",
  ]) {
    const both = await indexedCapstoneSchedule(query);
    assert.ok(both, query);
    assert.equal(both.status, "answered");
    assert.match(both.content, /Capstone 1.*14\/12\/2026.*20\/12\/2026/);
    assert.match(both.content, /Capstone 2.*13\/12\/2026.*14\/12\/2026/);
    assert.equal(both.citations.length, 4);
  }

  const single = await indexedCapstoneSchedule("Lịch bảo vệ đồ án Capstone 1 chuẩn CMU tháng 12/2026?");
  assert.ok(single);
  assert.match(single.content, /Capstone 1.*14\/12\/2026.*20\/12\/2026/);
  assert.doesNotMatch(single.content, /Capstone 2/);

  const groupAnswer = await indexedCapstoneSchedule("Nhóm C2SE.01 bảo vệ đồ án Capstone 1 và 2 chuẩn CMU tháng 12/2026 khi nào?");
  assert.ok(groupAnswer);
  assert.match(groupAnswer.content, /C2SE\.01.*Capstone 2.*tối ngày 13\/12\/2026.*G501/);

  // Now move Capstone 1 and Capstone 2 into two separate published PDFs (distinct revisionIds).
  await db().prepare("UPDATE revisions SET status='superseded' WHERE id=?").run("rev-both");
  insertPublishedPdf("doc-cap1", "rev-cap1", "Lịch bảo vệ Capstone 1 chuẩn CMU 12/2026", "https://is.duytan.edu.vn/cap1.pdf");
  await seedPages("doc-cap1", "rev-cap1", [
    { page: 1, text: "HỘI ĐỒNG CAPSTONE 1 CMU\nC1SE.11 1 14/12/2026 Chiều 505G\nC1SE.12 2 20/12/2026 Sáng 506G" },
  ]);
  insertPublishedPdf("doc-cap2", "rev-cap2", "Lịch bảo vệ Capstone 2 chuẩn CMU 12/2026", "https://is.duytan.edu.vn/cap2.pdf");
  await seedPages("doc-cap2", "rev-cap2", [
    { page: 1, text: "HỘI ĐỒNG CAPSTONE 2 CMU\nC2SE.01 1 13/12/2026 Tối G501\nC2SE.02 2 14/12/2026 Chiều G502" },
  ]);

  const splitBoth = await indexedCapstoneSchedule("Lịch bảo vệ đồ án Capstone 1 và 2 chuẩn CMU đợt tháng 12/2026 như thế nào?");
  assert.ok(splitBoth);
  assert.match(splitBoth.content, /Capstone 1.*14\/12\/2026.*20\/12\/2026/);
  assert.match(splitBoth.content, /Capstone 2.*13\/12\/2026.*14\/12\/2026/);
  assert.deepEqual([...new Set(splitBoth.citations.map(c => c.revisionId))].sort(), ["rev-cap1", "rev-cap2"]);

  // If one requested project is missing from indexed PDFs, return null cleanly so general retrieval handles it.
  await db().prepare("UPDATE revisions SET status='ready' WHERE id=?").run("rev-cap2");
  const partialMissing = await indexedCapstoneSchedule("Lịch bảo vệ đồ án Capstone 1 và 2 chuẩn CMU đợt tháng 12/2026 như thế nào?");
  assert.equal(partialMissing, null);
});
