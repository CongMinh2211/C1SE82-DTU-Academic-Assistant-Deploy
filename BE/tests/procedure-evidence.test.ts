import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Evidence } from "../rag/retrieve";

test("procedure retrieval opens neighbouring published PDF pages and keeps distinct citations", async () => {
  process.env.APP_DATA_DIR = mkdtempSync(join(tmpdir(), "dtu-procedure-test-"));
  process.env.DATABASE_URL = "";
  const { db } = await import("../db");
  const { storeDocumentPages } = await import("../rag/document-pages");
  const { procedureEvidence, procedureQuestion, procedureRequest } = await import("../rag/procedure");
  assert.equal(procedureRequest("Đăng ký tài khoản bằng email như thế nào?"), true);
  assert.equal(procedureRequest("Nộp hồ sơ trực tuyến ra sao?"), true);
  assert.equal(procedureRequest("Cần thực hiện những bước nào?"), true);
  assert.equal(procedureRequest("Mức học phí bao nhiêu?"), false);
  const title = "Hướng dẫn mượn thiết bị học tập";
  const date = "2026-12-01";
  const anchor: Evidence = {
    id: "E1", chunkId: "p3", revisionId: "guide-v1", documentId: "guide",
    title, version: 1, page: 3, pageEnd: 3, scope: "", section: "", score: 1,
    mime: "application/pdf", text: "Bước 1: Điền phiếu mượn thiết bị và nhấn Gửi phiếu.",
  };
  const pages = [
    { page: 3, text: anchor.text },
    { page: 4, text: "Sau khi nhấn Gửi phiếu, mở email và xác nhận yêu cầu." },
    { page: 5, text: "Mang thông báo xác nhận tới quầy để nhận thiết bị." },
  ];
  await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run("guide", title, "Học vụ", "upload", "guide-v1", date, date);
  await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run("guide-v1", "guide", 1, "test", "", "application/pdf", title, "", "published", date);
  for (const {page, text} of pages) {
    await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run("p" + page, "guide-v1", "guide", page, page, "", text, text, "{}");
  }
  await storeDocumentPages("guide-v1", pages);
  const question = "Sau khi nhấn Gửi phiếu thì làm gì tiếp?";
  const resolved = procedureQuestion(question, [{ role: "user", content: title }]);
  assert.equal(resolved, title + "\n" + question);
  assert.equal(procedureQuestion(question, [{ role: "user", content: title }, { role: "user", content: "Học phí bao nhiêu?" }]), null);
  const expanded = await procedureEvidence([anchor], question, true);
  assert.deepEqual(expanded.map(item => [item.page, item.pageEnd, item.chunkId, item.text]), pages.map(p => [p.page, p.page, "p" + p.page, p.text]));
  const navigation = "Mượn thiết bị thì vào menu nào và kiểm tra ở đâu?";
  assert.equal(procedureRequest(navigation), true);
  const menuAnchor = { ...anchor, id: "M1" };
  const later = { ...anchor, id: "E2", page: 4, pageEnd: 4, chunkId: "p4", text: pages[1].text };
  const menuEvidence = await procedureEvidence([later, menuAnchor], navigation, false);
  assert.deepEqual(menuEvidence.map(item => item.page), [3, 4, 5]);
  const extended = [...pages, ...Array.from({ length: 7 }, (_, i) => ({ page: i + 6, text: `Tiếp tục quy trình phần ${i + 4}` }))];
  for (const { page, text } of extended.slice(3)) {
    await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run("p" + page, "guide-v1", "guide", page, page, "", text, text, "{}");
  }
  await storeDocumentPages("guide-v1", extended);
  const longEvidence = await procedureEvidence([menuAnchor], navigation, false);
  assert.deepEqual(longEvidence.map(item => item.page), extended.map(item => item.page));
  await db().prepare("UPDATE revisions SET status='ready' WHERE id=?").run("guide-v1");
  assert.deepEqual(await procedureEvidence([], question, true), []);
  assert.deepEqual(await procedureEvidence([anchor], question, true), [anchor]);
  await db().close();
});

test("section ranking favors the specific requested stage while preserving unrelated ordering", async () => {
  const { prioritizeQuestionSections } = await import("../rag/procedure");
  const items = [
    { id: "a", section: "1. Điều kiện tham gia tốt nghiệp" },
    { id: "b", section: "4. Xét công nhận tốt nghiệp và cấp bằng" },
    { id: "c", section: "Lịch học" },
  ] as any;
  assert.deepEqual(prioritizeQuestionSections(items, "Điều kiện xét công nhận tốt nghiệp là gì?").map((item: any) => item.id), ["b", "a", "c"]);
  assert.deepEqual(prioritizeQuestionSections(items, "Xin chào").map((item: any) => item.id), ["a", "b", "c"]);
});
