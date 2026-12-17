import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-procedure-context-"));
process.env.DATABASE_URL = "";
const { db } = await import("../sqlite");
const { procedureEvidence } = await import("../rag/procedure");
const database = db();
database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES('d','Hướng dẫn nộp hồ sơ','QA','upload','r','2020','2020')").run();
database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES('r','d',1,'hash','test.pdf','application/pdf','Hướng dẫn nộp hồ sơ','QA','published','2020')").run();
const pages = [[1, "Mở danh mục và chọn hồ sơ cũ."], [9, "Hướng dẫn chuẩn bị hồ sơ."], [10, "Chọn hồ sơ cần nộp."], [11, "Nhập mã xác nhận rồi nhấn gửi."]] as const;
for (const [page, text] of pages) {
  database.prepare("INSERT INTO document_pages(revision_id,page,text,ocr) VALUES('r',?,?,0)").run(page,text);
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,'r','d',?,?,'',?,?,'{}')").run(`c${page}`,page,page,text,text);
}
test.after(async () => { database.close(); await rm(process.env.APP_DATA_DIR!, { recursive: true, force: true }); });

test("a continuation selects previously cited workflow pages over an earlier matching word", async () => {
  const base = { documentId:"d", revisionId:"r", title:"Hướng dẫn nộp hồ sơ", version:1, pageEnd:1, section:"", scope:"QA", mime:"application/pdf", score:0.1 };
  const result = await procedureEvidence([
    { ...base, id:"fresh", chunkId:"c1", page:1, text:pages[0][1] },
    { ...base, id:"P1", chunkId:"c10", page:10, pageEnd:10, text:pages[2][1] },
    { ...base, id:"P2", chunkId:"c11", page:11, pageEnd:11, text:pages[3][1] },
  ], "Sau khi chọn hồ sơ cần làm gì tiếp?", true);
  assert.ok(result.slice(0, 4).some(item => item.page === 11 && item.text.includes("mã xác nhận")));
  assert.notEqual(result[0].page, 1);
});

test("full-workflow multi-page PDF covers opening steps through closing appendices", async () => {
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES('d15','Quy trình nhận bằng tốt nghiệp','QA','upload','r15','2026','2026')").run();
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES('r15','d15',1,'hash15','proc.pdf','application/pdf','Quy trình nhận bằng tốt nghiệp','QA','published','2026')").run();
  for (let p = 1; p <= 15; p++) {
    const text = p === 1
      ? "Bước 1: Sinh viên kiểm tra thông tin tốt nghiệp trên cổng myDTU."
      : p === 15
        ? "Phụ lục 3: Mẫu giấy ủy quyền nhận bằng tốt nghiệp."
        : `Nội dung hướng dẫn nhận bằng tốt nghiệp trang ${p}.`;
    database.prepare("INSERT INTO document_pages(revision_id,page,text,ocr) VALUES('r15',?,?,0)").run(p, text);
    database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,'r15','d15',?,?,'',?,?,'{}')").run(`p15-${p}`, p, p, text, text);
  }
  const anchor = {
    id: "E1", chunkId: "p15-8", documentId: "d15", revisionId: "r15",
    title: "Quy trình nhận bằng tốt nghiệp", version: 1, page: 8, pageEnd: 8,
    section: "", scope: "QA", mime: "application/pdf", score: 0.1,
    text: "Nội dung hướng dẫn nhận bằng tốt nghiệp trang 8.",
  };
  const result = await procedureEvidence([anchor], "Quy trình nhận bằng tốt nghiệp ở DTU như thế nào?", false);
  assert.ok(result.some(item => item.page === 1 && item.text.includes("Bước 1:")), "includes opening step page 1");
  assert.ok(result.some(item => item.page === 15 && item.text.includes("Phụ lục 3:")), "includes closing appendix page 15");
});
