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
const database = db();

test("published older guide with unknown validity keeps actual source text and a freshness caveat", async () => {
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,'2020','2020')").run("guide", "Hướng dẫn myDTU", "Hướng dẫn", "guide-v1");
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,scope_key) VALUES(?,?,1,?,'guide.pdf','application/pdf',?,?,'published','2020',?)").run("guide-v1", "guide", "sha", "Hướng dẫn sử dụng myDTU cho sinh viên - 2021", "Hướng dẫn sinh viên", "mydtu-guide");
  const content = "Học tập - Đăng ký môn học. Vào mục HỌC TẬP, chọn ĐĂNG KÝ MÔN HỌC.";
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,24,24,'',?,?,'{}')").run("chunk24", "guide-v1", "guide", content, content);
  const evidence = await mydtuGuideEvidence("đăng ký môn trong myDTU");
  assert.equal(evidence[0]?.text, content);
  assert.match(evidence[0]?.scope ?? "", /2021.*có thể đã thay đổi/);
  assert.equal(evidence[0]?.page, 24);
});
test.after(async () => { database.close(); await rm(dir, { recursive: true, force: true }); });
