import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chunkPages } from "../rag/parser";
import { extractPdfPages } from "../ocr";
import ExcelJS from "exceljs";

const dir = await mkdtemp(path.join(tmpdir(), "dtu-ocr-retrieval-"));
process.env.APP_DATA_DIR = dir;
delete process.env.DATABASE_URL;
const { xlsxMime } = await import("../document-format");
const { db, row } = await import("../db");
const { queueReindex, publishRevision, runNextJob, saveRevision } = await import("../knowledge");
const { exactTuitionEvidence, retrieve } = await import("../rag/retrieve");
const dbx = db();

test("đoạn OCR được chia, lưu và truy xuất kèm đúng phiên bản và trang", async () => {
  const parser = { getText: async () => ({ total: 1, pages: [{ num: 4, text: "" }] }), getImage: async () => ({ pages: [] }), getScreenshot: async () => ({ pages: [{ data: new Uint8Array([1]) }] }) };
  const pages = await extractPdfPages(parser as never, async () => "Digital Marketing | 402 | 123456 đồng mỗi tín chỉ");
  const chunks = await chunkPages(pages, "Học phí", "K29", "revision");
  await dbx.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run("doc","Học phí","Học phí","upload","revision","2026","2026");
  await dbx.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,pages_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run("revision","doc",1,"hash","sources/test.pdf","application/pdf","Học phí","K29","published","2026",JSON.stringify(pages));
  for (const c of chunks) await dbx.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)").run(c.id,"revision","doc",c.page,c.pageEnd,c.section,c.text,c.searchText,"{}");
  const found = await exactTuitionEvidence("Học phí ngành 402 là bao nhiêu?");
  assert.ok(found.some(e => e.revisionId === "revision" && e.page === 4 && e.text.includes("123456")));
});

test("Markdown cũng được chia đoạn và truy xuất cùng nguồn đã công bố", async () => {
  const pages = [{page: 1, text: "# Học phí Digital Marketing\n\nDigital Marketing | 402 | 654321 đồng mỗi tín chỉ"}];
  const chunks = await chunkPages(pages, "Học phí Markdown", "K29", "md-revision");
  await dbx.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run("md-doc","Học phí Markdown","Học phí","upload","md-revision","2026","2026");
  await dbx.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,pages_json) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run("md-revision","md-doc",1,"md-hash","sources/test.md","text/markdown","Học phí Markdown","K29","published","2026",JSON.stringify(pages));
  for (const c of chunks) await dbx.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)").run(c.id,"md-revision","md-doc",c.page,c.pageEnd,c.section,c.text,c.searchText,"{}");
  const found = await exactTuitionEvidence("Học phí ngành 402 là bao nhiêu?");
  assert.ok(found.some(e => e.revisionId === "md-revision" && e.text.includes("654321")));
});

test("bảng Markdown giữ tiêu đề cột và nguyên hàng khi chia đoạn theo trang", async () => {
  const pages = [{ page: 5, text: "## Học phí\n\n| Ngành | Học phí |\n| --- | --- |\n| CMU | 500000 |\n| PSU | 600000 |" }];
  const chunks = (await chunkPages(pages, "Bảng phí", "", "table-rev"))
    .filter((chunk) => chunk.text.includes("| Ngành |"));
  assert.equal(chunks.length, 2);
  assert.ok(chunks.every((chunk) => chunk.page === 5 && chunk.section === "Học phí"));
  assert.match(chunks[0].text, /Ngành[\s\S]*CMU \| 500000/);
  assert.doesNotMatch(chunks[0].text, /PSU/);
});

test("worker lập chỉ mục nhiều lô và chỉ tra cứu hàng Excel sau khi xuất bản", async (t) => {
  const prior = process.env.RAG_LEXICAL_ONLY;
  process.env.RAG_LEXICAL_ONLY = "true";
  t.after(() => {
    if (prior === undefined) delete process.env.RAG_LEXICAL_ONLY;
    else process.env.RAG_LEXICAL_ONLY = prior;
  });
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Hồ sơ");
  sheet.addRow(["STT", "Mục", "Số liệu"]);
  for (let n = 1; n <= 104; n++) sheet.addRow([n, "Danh mục thông thường", n]);
  sheet.addRow([105, "Tuyển sinh Emerald", 424242]);
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  const question = "Tra tuyển sinh Emerald";
  const created = await saveRevision({
    title: "Bảng tham chiếu nội bộ", topic: "Học vụ", scope: "Dữ liệu thử",
    filename: "test.xlsx", kind: "upload", bytes, mime: xlsxMime,
  }, "test-admin");
  assert.equal(await runNextJob(), true);
  const ready = await row<{ status: string; chunk_count: number; pages_json: string }>(
    "SELECT status,chunk_count,pages_json FROM revisions WHERE id=?", created.revisionId,
  );
  assert.equal(ready?.status, "ready");
  assert.ok(ready.chunk_count > 100);
  assert.match(ready.pages_json, /## Bảng tính/);
  assert.ok(!(await retrieve(question)).some((source) => source.revisionId === created.revisionId));
  await publishRevision(created.revisionId, "test-admin");
  const found = (await retrieve(question)).find((source) => source.revisionId === created.revisionId);
  assert.ok(found);
  assert.equal(found.section, "Sheet Hồ sơ");
  assert.match(found.text, /Hàng 106[\s\S]*424242/);
  assert.doesNotMatch(found.text, /Danh mục thông thường/);
  // Mô phỏng nguồn cũ có chỉ mục không chứa tên tài liệu.
  await dbx.prepare("UPDATE chunks_fts SET text='legacy' WHERE id IN (SELECT id FROM chunks WHERE revision_id=?)").run(created.revisionId);
  const byTitle = await retrieve("Bảng tham chiếu nội bộ");
  assert.equal(byTitle[0]?.revisionId, created.revisionId);
});

test("lập chỉ mục lại PDF tạo bản chờ duyệt và chạy OCR lại", async () => {
  await queueReindex("revision", "test-admin");
  const newRevision = await row<{ pages_json: string | null; status: string }>("SELECT pages_json,status FROM revisions WHERE document_id=? AND version=2", "doc");
  assert.equal(newRevision?.pages_json, null);
  assert.notEqual(newRevision?.status, "published");
  const active = await row<{active_revision:string}>("SELECT active_revision FROM documents WHERE id=?", "doc");
  assert.equal(active?.active_revision, "revision");
});
test.after(async () => { await dbx.close(); await rm(dir,{recursive:true,force:true}); });
