import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "dtu-guide-source-"));
process.env.APP_DATA_DIR = dir;
process.env.DATABASE_URL = "";
const { db } = await import("../sqlite");
const { mydtuGuideEvidence } = await import("../rag/mydtu-guide");
const { adjacentQualificationEvidence } = await import("../rag/procedure");
const database = db();

test("published older guide with unknown validity keeps actual source text and a freshness caveat", async () => {
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,'2020','2020')").run("guide", "Hướng dẫn myDTU", "Hướng dẫn", "guide-v1");
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,scope_key) VALUES(?,?,1,?,'guide.pdf','application/pdf',?,?,'published','2020',?)").run("guide-v1", "guide", "sha", "Hướng dẫn sử dụng myDTU cho sinh viên - 2021", "Hướng dẫn sinh viên", "mydtu-guide");
  const content = "Học tập - Đăng ký môn học. Vào mục HỌC TẬP, chọn ĐĂNG KÝ MÔN HỌC.";
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,24,24,'',?,?,'{}')").run("chunk24", "guide-v1", "guide", content, content);
  for (const [page, text] of [[25, "Chọn năm học và học kỳ."], [26, "Chọn lớp đang mở."], [27, "Nhập mã xác nhận và nhấn đăng ký."]] as const) {
    database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,'',?,?,'{}')").run(`chunk${page}`, "guide-v1", "guide", page, page, text, text);
  }
  const evidence = await mydtuGuideEvidence("đăng ký môn trong myDTU");
  assert.equal(evidence[0]?.text, content);
  assert.match(evidence[0]?.scope ?? "", /2021.*có thể đã thay đổi/);
  assert.equal(evidence[0]?.page, 24);
  assert.deepEqual(evidence.map(item => item.page), [24, 25, 26, 27]);
  assert.equal(evidence[3].figureText, undefined);
  database.prepare("UPDATE revisions SET sha256=? WHERE id=?").run("d1363edab387872a172252ef7369063f91db3c636dcd54a7ecb755d24b7f398c", "guide-v1");
  const withYear = await mydtuGuideEvidence("Hướng dẫn đăng ký môn myDTU học kỳ II năm học 2026–2027");
  assert.deepEqual(withYear.map(item => item.page), [24, 25, 26, 27]);
  assert.match(withYear[3].text, /DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG/);
});
test("a condition on the next page remains a separate citation with its own chunk", async () => {
  const text = "Điều kiện riêng cho một chương trình nằm ở trang tiếp theo.";
  database.prepare("INSERT INTO document_pages(revision_id,page,text,ocr) VALUES(?,?,?,0)").run("guide-v1", 25, text);
  const [anchor] = await mydtuGuideEvidence("đăng ký môn trong myDTU");
  const result = await adjacentQualificationEvidence([anchor]);
  assert.equal(result[1]?.page, 25);
  assert.equal(result[1]?.pageEnd, 25);
  assert.equal(result[1]?.chunkId, "chunk25");
  assert.equal(result[1]?.text, text);
});
test.after(async () => { database.close(); await rm(dir, { recursive: true, force: true }); });
