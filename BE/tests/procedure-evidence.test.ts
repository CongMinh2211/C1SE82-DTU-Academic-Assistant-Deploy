import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Evidence } from "../rag/retrieve";

const testRoot = mkdtempSync(join(tmpdir(), "dtu-procedure-test-"));
process.env.APP_DATA_DIR = testRoot;
process.env.DATABASE_URL = "";

test.after(async () => {
  const { db } = await import("../db");
  await db().close();
  rmSync(testRoot, { recursive: true, force: true });
});

test("procedure retrieval opens neighbouring published PDF pages and keeps distinct citations", async () => {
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
});

test("section ranking favors the specific requested stage while preserving unrelated ordering", async () => {
  const { prioritizeQuestionSections } = await import("../rag/procedure");
  const items = [
    { id: "a", section: "1. Điều kiện tham gia tốt nghiệp" },
    { id: "b", section: "4. Xét công nhận tốt nghiệp và cấp bằng" },
    { id: "c", section: "Lịch học" },
  ] as Evidence[];
  assert.deepEqual(prioritizeQuestionSections(items, "Điều kiện xét công nhận tốt nghiệp là gì?").map(item => item.id), ["b", "a", "c"]);
  assert.deepEqual(prioritizeQuestionSections(items, "Xin chào").map(item => item.id), ["a", "b", "c"]);
});

test("procedure retrieval supports 54-chunk page=1 DOCX procedures without GROUP BY collapse or truncation", async () => {
  const { db } = await import("../db");
  const { storeDocumentPages } = await import("../rag/document-pages");
  const { procedureEvidence } = await import("../rag/procedure");
  const { focusedEvidenceText } = await import("../rag/retrieve");
  const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const title = "Quy trình nhận bằng tốt nghiệp và phụ lục văn bằng";
  const docId = "grad-diploma-proc";
  const revId = "grad-diploma-v1";
  const date = "2026-12-01";
  await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run(docId, title, "Tốt nghiệp", "upload", revId, date, date);
  await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run(revId, docId, 1, "sha-grad", "", docxMime, title, "Đại học chính quy", "published", date);

  const chunks = Array.from({ length: 54 }, (_, i) => {
    const idx = i + 1;
    const section = idx <= 10
      ? "I. Chuẩn bị hồ sơ nhận bằng"
      : idx <= 28
        ? "II. Quy trình kiểm tra thông tin và ký nhận"
        : idx <= 44
          ? "III. Hoàn tất và nhận bằng tốt nghiệp"
          : "IV. Phụ lục văn bằng và ủy quyền nhận thay";
    const text = idx === 1
      ? "Bước 1: Sinh viên kiểm tra danh sách đủ điều kiện công nhận tốt nghiệp và đối chiếu thông tin cá nhân trên myDTU."
      : idx === 54
        ? "Phụ lục 2: Trường hợp ủy quyền nhận bằng thay phải có giấy ủy quyền hợp lệ và CCCD bản sao công chứng."
        : `Mục chi tiết số ${idx} (${section}): Sinh viên thực hiện kiểm tra hồ sơ và xác nhận bước ${idx} theo quy định tại Phòng Đào tạo.`;
    return { id: `grad-c-${String(idx).padStart(2, "0")}`, section, text };
  });

  for (const chunk of chunks) {
    await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(chunk.id, revId, docId, 1, 1, chunk.section, chunk.text, chunk.text, "{}");
  }
  await storeDocumentPages(revId, [{ page: 1, text: chunks.map(c => c.text).join("\n\n") }]);

  const anchor: Evidence = {
    id: "E1",
    chunkId: chunks[20].id,
    documentId: docId,
    revisionId: revId,
    title,
    version: 1,
    page: 1,
    pageEnd: 1,
    section: chunks[20].section,
    text: chunks[20].text,
    scope: "Đại học chính quy",
    score: 0.08,
    mime: docxMime,
  };

  const expanded = await procedureEvidence([anchor], "Quy trình nhận bằng tốt nghiệp ở DTU như thế nào?", false);
  assert.ok(expanded.length >= 6 && expanded.length <= 12, `expected 6..12 ordered items, got ${expanded.length}`);
  assert.equal(new Set(expanded.map(item => item.id)).size, expanded.length, "unique evidence IDs");
  assert.ok(expanded.some(item => item.text.includes("Bước 1:")), "keeps opening step");
  assert.ok(expanded.some(item => item.text.includes("Phụ lục 2:")), "keeps closing appendix");
  assert.ok(expanded.every(item => item.text.length <= 2600 && focusedEvidenceText(item, "Quy trình nhận bằng tốt nghiệp").length === item.text.length), "no truncation");

  const continued = await procedureEvidence([anchor], "Sau khi ký nhận thì làm gì tiếp theo?", true);
  assert.ok(continued.length >= 2 && continued.length <= 6);
  assert.ok(continued.some(item => item.section.includes("II.") || item.section.includes("III.")));
});

test("procedureEvidence interleaves distinct-document chunks on compound 'A hoặc B' / 'A và B' queries", async () => {
  const { db } = await import("../db");
  const { storeDocumentPages } = await import("../rag/document-pages");
  const { procedureEvidence } = await import("../rag/procedure");
  const date = "2026-12-01";

  // Seed Doc A with 12 pages and Doc B with 2 pages
  await db().prepare("INSERT OR REPLACE INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run("comp-doc-a", "Hướng dẫn nộp hồ sơ A", "Học vụ", "upload", "comp-rev-a", date, date);
  await db().prepare("INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run("comp-rev-a", "comp-doc-a", 1, "sha-comp-a", "", "application/pdf", "Hướng dẫn nộp hồ sơ A", "", "published", date);
  const pagesA = Array.from({ length: 12 }, (_, i) => ({
    page: i + 1,
    text: `Bước ${i + 1}: Thực hiện thủ tục nộp hồ sơ A trang ${i + 1}.`,
  }));
  for (const p of pagesA) {
    await db().prepare("INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(`comp-a-p${p.page}`, "comp-rev-a", "comp-doc-a", p.page, p.page, "", p.text, p.text, "{}");
  }
  await storeDocumentPages("comp-rev-a", pagesA);

  await db().prepare("INSERT OR REPLACE INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run("comp-doc-b", "Hướng dẫn nhận kết quả B", "Học vụ", "upload", "comp-rev-b", date, date);
  await db().prepare("INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run("comp-rev-b", "comp-doc-b", 1, "sha-comp-b", "", "application/pdf", "Hướng dẫn nhận kết quả B", "", "published", date);
  const pagesB = [
    { page: 1, text: "Bước 1: Kiểm tra thông báo nhận kết quả B trực tuyến." },
    { page: 2, text: "Bước 2: Ký nhận kết quả B tại quầy." },
  ];
  for (const p of pagesB) {
    await db().prepare("INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(`comp-b-p${p.page}`, "comp-rev-b", "comp-doc-b", p.page, p.page, "", p.text, p.text, "{}");
  }
  await storeDocumentPages("comp-rev-b", pagesB);

  const anchorA: Evidence = {
    id: "E1", chunkId: "comp-a-p1", revisionId: "comp-rev-a", documentId: "comp-doc-a",
    title: "Hướng dẫn nộp hồ sơ A", version: 1, page: 1, pageEnd: 1, scope: "", section: "",
    score: 0.9, mime: "application/pdf", text: pagesA[0].text,
  };
  const anchorB: Evidence = {
    id: "E2", chunkId: "comp-b-p1", revisionId: "comp-rev-b", documentId: "comp-doc-b",
    title: "Hướng dẫn nhận kết quả B", version: 1, page: 1, pageEnd: 1, scope: "", section: "",
    score: 0.8, mime: "application/pdf", text: pagesB[0].text,
  };

  for (const query of [
    "Hướng dẫn nộp hồ sơ A hoặc nhận kết quả B như thế nào?",
    "Hướng dẫn nộp hồ sơ A và nhận kết quả B như thế nào?",
  ]) {
    const out = await procedureEvidence([anchorA, anchorB], query, false);
    const docBIdx = out.findIndex(item => item.documentId === "comp-doc-b");
    assert.ok(docBIdx >= 0, `expected comp-doc-b to be present for query "${query}"`);
    assert.ok(docBIdx < 8, `expected comp-doc-b interleaved early (idx=${docBIdx}), not pushed past 12 pages of comp-doc-a`);
  }
});
