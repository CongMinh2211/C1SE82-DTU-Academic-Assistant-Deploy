import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("persisted schedule answers use the exact course, preserve the sheet row and obey publication state", async () => {
  process.env.APP_DATA_DIR = mkdtempSync(join(tmpdir(), "dtu-schedule-index-test-"));
  process.env.DATABASE_URL = "";
  const { db } = await import("../db");
  const { documentPages, storeDocumentPages } = await import("../rag/document-pages");
  const { examQuery } = await import("../rag/exam-query");
  const { scopedExamLookup } = await import("../rag/scoped-exam");
  const { indexedSchedules, storeScheduleIndex } = await import("../rag/schedule-index");
  const title = "Lịch thi học kỳ I năm học 2026–2027 giai đoạn 1";
  const url = "https://pdaotao.duytan.edu.vn/lich-thi";
  const stamp = "2026-12-01";
  await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run("dt", title, "Lịch thi", "upload", "v1", stamp, stamp);
  const line = (number: number, course: string) =>
    `[Sheet TS | Hàng ${number}] STT (A${number}): ${number} | Mã môn (B${number}): ${course} | Ngày thi (C${number}): 11/12/2026 | Giờ thi (D${number}): 08h30 | Khối thi (E${number}): TS`;
  const pages = [{ page: 1, text: [line(57, "IT 145"), line(58, "CMU-IT 145")].join("\n") }];
  await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,pages_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("v1", "dt", 1, "test", "", "text/plain", title, "", url, "published", JSON.stringify(pages), stamp);
  const message = "Lịch thi IT 145 khối TS học kỳ 1 năm học 2026–2027 giai đoạn 1";
  const query = examQuery(message)!;
  const previous = await scopedExamLookup(message, query, false);
  await db().transaction(async () => {
    await storeDocumentPages("v1", [...pages, { page: 2, text: "Other page" }]);
    await storeScheduleIndex({ id: "v1", title }, pages);
  })();
  const [snapshot] = (await indexedSchedules(["v1"], "IT 145")).values();
  assert.equal(snapshot.entries.length, 1);
  assert.equal(snapshot.entries[0].row, 57);
  // A valid index avoids reading the old serialized page snapshot.
  await db().prepare("UPDATE revisions SET pages_json=NULL WHERE id=?").run("v1");
  assert.equal((await documentPages([{ revisionId: "v1", first: 2, last: 2 }])).get("v1")?.[0].text, "Other page");
  assert.equal((await documentPages([{ revisionId: "v1", first: 3, last: 3 }])).has("v1"), false);
  const indexed = await scopedExamLookup(message, query, false);
  assert.equal(indexed.status, "answered");
  assert.equal(indexed.content, previous.content);
  assert.equal(indexed.citations[0].section, "TS · Hàng 57");
  assert.equal(indexed.citations[0].url, url);
  await db().prepare("UPDATE documents SET deleted_at=? WHERE id=?").run(stamp, "dt");
  assert.equal((await scopedExamLookup(message, query, false)).citations.length, 0);
  await db().close();
});
