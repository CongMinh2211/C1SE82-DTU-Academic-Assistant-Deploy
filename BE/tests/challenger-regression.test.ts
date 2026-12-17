import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Turn } from "../rag/dialogue";
import type { Evidence } from "../rag/retrieve";

const tempDir = mkdtempSync(join(tmpdir(), "dtu-challenger-regression-"));
process.env.APP_DATA_DIR = tempDir;
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const { normalize } = await import("../rag/parser");
const { storeDocumentPages } = await import("../rag/document-pages");
const { capstoneLevels, matchesCapstone, retrieve } = await import("../rag/retrieve");
const { procedureEvidence } = await import("../rag/procedure");
const { draftValidationIssues } = await import("../rag/answer");
const { rewriteAcademicFollowUp } = await import("../rag/context");
const { extractActiveContext } = await import("../rag/conversation-memory");

test.after(async () => {
  await db().close();
  rmSync(tempDir, { recursive: true, force: true });
});

async function publishDoc(
  id: string,
  title: string,
  mime: string,
  pages: { page: number; section?: string; text: string }[],
) {
  const date = "2026-12-01";
  await db()
    .prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run(id, title, "Học vụ", "upload", id, date, date);
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run(id, id, 1, id, "", mime, title, "Đại học Duy Tân", "published", date);
  for (const [idx, item] of pages.entries()) {
    const chunkId = `${id}-c${idx + 1}`;
    const section = item.section ?? "";
    const searchText = normalize(`${title}\n${section}\n${item.text}`);
    await db()
      .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(chunkId, id, id, item.page, item.page, section, item.text, searchText, "{}");
    await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, searchText);
  }
  await storeDocumentPages(
    id,
    pages.map((p) => ({ page: p.page, text: p.text })),
  );
}

test("REGRESSION BUG 1: short 1-content-word queries like 'DTU ở đâu?' and 'BHYT là gì?' must not be dropped by minLexicalHits=2", async () => {
  await publishDoc("dtu-campus-reg", "Thông tin liên hệ và địa chỉ các cơ sở Đại học Duy Tân (DTU)", "application/pdf", [
    {
      page: 1,
      section: "Địa chỉ cơ sở",
      text: "Trụ sở chính DTU đặt tại số 254 Nguyễn Văn Linh, quận Thanh Khê, thành phố Đà Nẵng. Các cơ sở khác gồm 03 Quang Trung và 120 Hoàng Minh Thảo.",
    },
  ]);
  await publishDoc("bhyt-reg", "Thông báo đóng bảo hiểm y tế sinh viên năm học 2026-2027", "application/pdf", [
    {
      page: 1,
      section: "Bảo hiểm y tế",
      text: "Sinh viên tham gia BHYT bắt buộc hàng năm theo mức thu quy định tại cổng thanh toán DTU.",
    },
  ]);

  const dtuHits = await retrieve("DTU ở đâu?", "lexical");
  assert.ok(
    dtuHits.some((hit) => hit.documentId === "dtu-campus-reg"),
    `Expected 'DTU ở đâu?' to retrieve published DTU campus doc, got ${dtuHits.length} hits`,
  );

  const bhytHits = await retrieve("BHYT là gì?", "lexical");
  assert.ok(
    bhytHits.some((hit) => hit.documentId === "bhyt-reg"),
    `Expected 'BHYT là gì?' to retrieve published BHYT doc even without 'BHYT' in title, got ${bhytHits.length} hits`,
  );
});

test("REGRESSION BUG 2: 25-page PDF procedure retrieval must include closing appendix within the 16-chunk grounding window", async () => {
  const pages = Array.from({ length: 25 }, (_, i) => {
    const page = i + 1;
    const text =
      page === 1
        ? "I. MỞ ĐẦU QUY TRÌNH NHẬN BẰNG TỐT NGHIỆP\nBước 1: Sinh viên tra cứu danh sách tốt nghiệp trên myDTU."
        : page === 25
          ? "IV. PHỤ LỤC 2: ỦY QUYỀN NHẬN BẰNG THAY\nTrường hợp ủy quyền nhận bằng thay phải nộp giấy ủy quyền có công chứng."
          : `Trang ${page}: Hướng dẫn quy trình nhận bằng tốt nghiệp phần ${page}.`;
    return { page, text };
  });
  await publishDoc("pdf25-reg", "Quy trình nhận bằng tốt nghiệp bản PDF 25 trang", "application/pdf", pages);

  const singleAnchor: Evidence = {
    id: "S1",
    chunkId: "pdf25-reg-c1",
    documentId: "pdf25-reg",
    revisionId: "pdf25-reg",
    title: "Quy trình nhận bằng tốt nghiệp bản PDF 25 trang",
    version: 1,
    page: 1,
    pageEnd: 1,
    section: "",
    text: pages[0].text,
    scope: "Đại học Duy Tân",
    score: 1,
    mime: "application/pdf",
  };
  const fromSingleAnchor = await procedureEvidence([singleAnchor], "Quy trình nhận bằng tốt nghiệp như thế nào?", false);
  assert.ok(
    fromSingleAnchor.slice(0, 16).some((item) => item.page === 25),
    `Expected page 25 appendix within first 16 evidence items from page-1 anchor, got pages [${fromSingleAnchor.map((e) => e.page).join(", ")}]`,
  );

  const retrieved = await retrieve("Quy trình nhận bằng tốt nghiệp bản PDF 25 trang như thế nào?", "lexical");
  const expanded = await procedureEvidence(retrieved, "Quy trình nhận bằng tốt nghiệp bản PDF 25 trang như thế nào?", false);
  const window16 = expanded.slice(0, 16);
  assert.ok(
    window16.some((item) => item.page === 1) && window16.some((item) => item.page === 25),
    `Expected both opening page 1 and appendix page 25 inside groundAnswer's 16-chunk window, got pages [${window16.map((e) => e.page).join(", ")}]`,
  );
});

test("boundary guards: Capstone compound/false-positive levels, broad overview caveats, and elliptical context switches", () => {
  assert.deepEqual(capstoneLevels("Capstone 1 và 2").sort(), ["1", "2"]);
  assert.deepEqual(capstoneLevels("Capstone 1 & 2").sort(), ["1", "2"]);
  assert.deepEqual(capstoneLevels("Capstone 2 và 1").sort(), ["1", "2"]);
  assert.deepEqual(capstoneLevels("cấp 1 và 2"), []);
  assert.deepEqual(capstoneLevels("Capstone 10"), []);
  assert.equal(matchesCapstone("cấp 1 và 2", "Lịch bảo vệ Capstone 1"), true);
  assert.equal(matchesCapstone("Capstone 10", "Lịch bảo vệ Capstone 1"), true);

  const src: Evidence[] = [
    {
      id: "S1",
      chunkId: "c1",
      documentId: "d1",
      revisionId: "r1",
      title: "Đơn đề nghị hoãn thi và thi ghép học phần",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "Biểu mẫu",
      scope: "Học phần thường",
      text: "ĐƠN ĐỀ NGHỊ HOÃN THI VÀ THI GHÉP HỌC PHẦN. Sinh viên điền thông tin và nộp tại Phòng Tổng hợp.",
      score: 1,
    },
  ];
  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        followUp: "",
        claims: [
          {
            text: "Sinh viên điền đầy đủ thông tin vào mẫu đơn và nộp tại Phòng Tổng hợp.",
            evidence: [{ sourceId: "S1", passage: true }],
          },
          {
            text: "Biểu mẫu áp dụng cho học phần thường và chưa nêu mức lệ phí.",
            evidence: [{ sourceId: "S1", passage: true }],
          },
        ],
      },
      src,
      "Thủ tục hoãn thi hoặc thi ghép như thế nào?",
    ),
    [],
  );

  const tuitionHistory: Turn[] = [
    { role: "user", content: "Học phí K29 ngành KTPM chuẩn CMU năm 2026-2027 bao nhiêu?" },
    { role: "assistant", status: "answered", content: "Mức phí CMU... [1]" },
  ];
  const programSwitch = rewriteAcademicFollowUp("còn hệ chuẩn?", tuitionHistory);
  assert.ok(programSwitch && !/\bcmu\b/i.test(programSwitch));
  assert.equal(extractActiveContext(tuitionHistory, "còn hệ chuẩn?").program, "hệ chuẩn");
  assert.equal(rewriteAcademicFollowUp("Thủ tục hoãn thi Giáo dục thể chất", tuitionHistory), null);
});
