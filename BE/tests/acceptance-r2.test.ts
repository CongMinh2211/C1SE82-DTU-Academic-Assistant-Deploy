// Black-box acceptance tests for R2 (Automatic Continuation Reading).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-acceptance-r2-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const { storeDocumentPages } = await import("../rag/document-pages");
const { getRetrievalDiagnostics, withChatTiming } = await import("../rag/chat-timing");
const {
  classifyGuideFamily,
  detectMissingContinuation,
  mergeContinuationEvidence,
  readContinuationPages,
} = await import("../rag/continuation");
const { procedureEvidence } = await import("../rag/procedure");
const { normalize } = await import("../rag/parser");
import type { Evidence } from "../rag/retrieve";

const connection = db();

test.after(async () => {
  await connection.close();
  rmSync(tempDir, { recursive: true, force: true });
});

async function seedRevision(opts: {
  docId: string;
  revId: string;
  title: string;
  scope?: string;
  mime?: string;
  sha256?: string;
  status?: string;
  activeRevision?: string | null;
  deletedAt?: string | null;
  version?: number;
  pagesJson?: { page: number; text: string; ocr?: boolean }[] | null;
  storePagesTable?: boolean;
  createDoc?: boolean;
  chunks: { id: string; page: number; pageEnd?: number; section?: string; text: string }[];
}) {
  const date = "2026-12-01";
  const status = opts.status ?? "published";
  const activeRevision =
    opts.activeRevision !== undefined ? opts.activeRevision : status === "published" ? opts.revId : null;

  if (opts.createDoc !== false) {
    await connection
      .prepare(
        "INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,deleted_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(
        opts.docId,
        opts.title,
        "Học vụ",
        "upload",
        opts.scope ?? "Sinh viên DTU",
        activeRevision,
        opts.deletedAt ?? null,
        date,
        date,
      );
  }

  await connection
    .prepare(
      "INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,pages_json,created_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      opts.revId,
      opts.docId,
      opts.version ?? 1,
      opts.sha256 ?? `sha-${opts.revId}`,
      "",
      opts.mime ?? "application/pdf",
      opts.title,
      opts.scope ?? "Sinh viên DTU",
      status,
      opts.pagesJson ? JSON.stringify(opts.pagesJson) : null,
      date,
      status === "published" ? date : null,
    );

  for (const chunk of opts.chunks) {
    const searchText = normalize(`${opts.title}\n${chunk.section ?? ""}\n${chunk.text}`);
    await connection
      .prepare(
        "INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(
        chunk.id,
        opts.revId,
        opts.docId,
        chunk.page,
        chunk.pageEnd ?? chunk.page,
        chunk.section ?? "",
        chunk.text,
        searchText,
        "{}",
      );
  }

  if (opts.storePagesTable !== false && (opts.mime ?? "application/pdf") === "application/pdf") {
    const byPage = new Map<number, string>();
    for (const c of opts.chunks) {
      byPage.set(c.page, [byPage.get(c.page), c.text].filter(Boolean).join("\n\n"));
    }
    await storeDocumentPages(
      opts.revId,
      [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([page, text]) => ({ page, text })),
    );
  }
}

const makeEvidence = (overrides: Partial<Evidence> = {}): Evidence => ({
  id: "S1",
  chunkId: "c1",
  documentId: "d1",
  revisionId: "r1",
  title: "Hướng dẫn",
  version: 1,
  page: 1,
  pageEnd: 1,
  section: "",
  text: "Nội dung hướng dẫn.",
  scope: "Sinh viên DTU",
  mime: "application/pdf",
  score: 0.9,
  ...overrides,
});

// ============================================================================
// 1. Guide Family Classification & Tuition Rate vs Notice Isolation
// ============================================================================

test("R2 acceptance: classifyGuideFamily distinguishes myDTU, Zoom, Sakai, exam_review, tuition, general_procedure, and null", () => {
  const cases: { question: string; title: string; section?: string; expected: string | null }[] = [
    {
      question: "Đăng ký môn học trên myDTU thế nào?",
      title: "Hướng dẫn sử dụng myDTU cho sinh viên",
      expected: "mydtu",
    },
    {
      question: "Khai báo ngoại trú làm sao?",
      title: "Hướng dẫn sử dụng myDTU",
      expected: "mydtu",
    },
    {
      question: "Vào phòng học Zoom bị tắt mic thì bật ở đâu?",
      title: "Hướng dẫn sử dụng Zoom",
      expected: "zoom",
    },
    {
      question: "Nộp bài tập trên Sakai làm sao?",
      title: "Hướng dẫn sử dụng hệ thống LMS Sakai",
      expected: "sakai",
    },
    {
      question: "Thủ tục xem xét lại bài thi phúc khảo như thế nào?",
      title: "Quy trình phúc khảo bài thi kết thúc học phần",
      expected: "exam_review",
    },
    {
      question: "Thông báo nộp học phí học kỳ I chuyển khoản vào đâu?",
      title: "Thông báo nộp học phí HKI năm học 2026-2027",
      expected: "tuition",
    },
    {
      question: "Hướng dẫn xem hóa đơn học phí trên myDTU?",
      title: "Thông báo thu học phí học kỳ I năm học 2026-2027",
      expected: "tuition",
    },
    {
      question: "Thủ tục xin giấy xác nhận sinh viên gồm các bước nào?",
      title: "Quy trình cấp giấy xác nhận sinh viên",
      expected: "general_procedure",
    },
    {
      question: "Trường Đại học Duy Tân thành lập năm nào?",
      title: "Giới thiệu chung về trường",
      expected: null,
    },
  ];

  for (const tc of cases) {
    const ev = [makeEvidence({ title: tc.title, section: tc.section ?? "" })];
    assert.equal(classifyGuideFamily(tc.question, ev), tc.expected, tc.question);
  }
});

test("R2 acceptance: detectMissingContinuation isolates K27-K31 major-code rate lookups while expanding tuition notices", async () => {
  for (const cohort of ["K27", "K28", "K29", "K30", "K31"]) {
    const rateEv = [
      makeEvidence({
        id: "S1",
        documentId: `doc-rate-${cohort}`,
        revisionId: `rev-rate-${cohort}`,
        title: `Quy định mức thu học phí khóa ${cohort}`,
        page: 2,
        text: `STT | Ngành | Mã ngành | Học phí\n1 | Kỹ thuật phần mềm | 102 | 1.200.000`,
      }),
    ];
    const det = detectMissingContinuation(`Học phí ngành 102 ${cohort} bao nhiêu?`, rateEv);
    assert.equal(det.family, "tuition");
    assert.equal(det.missing, false, `isolated rate lookup for ${cohort} should not expand`);
  }

  // Explicit payment/exception question on tuition notice or table MUST expand even if major code appears
  await seedRevision({
    docId: "doc-r2-tuition-notice",
    revId: "rev-r2-tuition-notice",
    title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
    chunks: [
      { id: "tn-p1", page: 1, text: "STT | Hình thức | Đối tượng\n1 | Nộp trực tuyến | Toàn thể sinh viên" },
      { id: "tn-p2", page: 2, text: "Số tài khoản ngân hàng VietinBank: 1122334455. Hạn nộp: 15/09/2026." },
      { id: "tn-p3", page: 3, text: "Lưu ý và ngoại lệ miễn giảm học phí: Nộp hồ sơ tại Phòng CTSV trước hạn chót." },
    ],
  });

  const noticeAnchor = [
    makeEvidence({
      id: "S1",
      chunkId: "tn-p1",
      documentId: "doc-r2-tuition-notice",
      revisionId: "rev-r2-tuition-notice",
      title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
      page: 1,
      text: "STT | Hình thức | Đối tượng\n1 | Nộp trực tuyến | Toàn thể sinh viên",
    }),
  ];

  const detNotice = detectMissingContinuation(
    "Thông báo nộp học phí ngành 102 HKI chuyển khoản số tài khoản nào và có ngoại lệ miễn giảm không?",
    noticeAnchor,
  );
  assert.equal(detNotice.family, "tuition");
  assert.equal(detNotice.missing, true);
  assert.ok(detNotice.reasons.includes("missing_tabular_or_exceptions"));

  const added = await readContinuationPages(
    "rev-r2-tuition-notice",
    detNotice.targets[0].existingPages,
    detNotice.targets[0].existingChunkIds,
    detNotice.targets[0].direction,
    6,
  );
  assert.deepEqual(added.map((a) => a.page), [2, 3]);
  assert.match(added[0].text, /1122334455/);
  assert.match(added[1].text, /miễn giảm/i);
});

// ============================================================================
// 2. Missing Menu Path, Steps, Completion Indicators (figureText), & Appendices
// ============================================================================

test("R2 acceptance: detects and reads missing menu path (backward), gap steps, completion figureText, and appendices", async () => {
  // A. myDTU guide: starts mid-workflow at page 26 (Bước 3), missing page 24 (menu + Bước 1), page 25 (Bước 2), and page 27 (figureText)
  await seedRevision({
    docId: "doc-r2-mydtu",
    revId: "rev-r2-mydtu",
    title: "Hướng dẫn sử dụng myDTU cho sinh viên",
    sha256: "d1363edab387872a172252ef7369063f91db3c636dcd54a7ecb755d24b7f398c",
    chunks: [
      { id: "my-24", page: 24, text: "Bước 1: Đăng nhập myDTU, mở menu Học tập -> Đăng ký môn học." },
      { id: "my-25", page: 25, text: "Bước 2: Chọn học kỳ và bấm Chọn lớp học phần phù hợp." },
      { id: "my-26", page: 26, text: "Bước 3: Nhập mã xác nhận và nhấn nút Đăng ký bên dưới." },
      { id: "my-27", page: 27, text: "Minh họa màn hình kết quả sau khi nhấn đăng ký." },
    ],
  });

  const mydtuAnchor = [
    makeEvidence({
      id: "S1",
      chunkId: "my-26",
      documentId: "doc-r2-mydtu",
      revisionId: "rev-r2-mydtu",
      title: "Hướng dẫn sử dụng myDTU cho sinh viên",
      page: 26,
      text: "Bước 3: Nhập mã xác nhận và nhấn nút Đăng ký bên dưới.",
    }),
  ];
  const detMydtu = detectMissingContinuation("Cách đăng ký môn học trên myDTU và kiểm tra thành công?", mydtuAnchor);
  assert.equal(detMydtu.family, "mydtu");
  assert.equal(detMydtu.missing, true);
  assert.ok(detMydtu.reasons.includes("missing_menu_path"));
  assert.ok(detMydtu.reasons.includes("missing_completion_indicator"));
  assert.ok(detMydtu.targets[0].direction.includes("backward"));
  assert.ok(detMydtu.targets[0].direction.includes("forward"));

  await withChatTiming("req-r2-mydtu", async () => {
    const mydtuAdded = await readContinuationPages(
      "rev-r2-mydtu",
      detMydtu.targets[0].existingPages,
      detMydtu.targets[0].existingChunkIds,
      detMydtu.targets[0].direction,
      6,
    );
    assert.deepEqual(mydtuAdded.map((a) => a.page), [24, 25, 27]);
    const p27 = mydtuAdded.find((a) => a.page === 27);
    assert.equal(p27?.id, "K27");
    assert.match(p27?.figureText ?? "", /DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG/);
    assert.match(p27?.text ?? "", /DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG/);

    const diag = getRetrievalDiagnostics();
    const entry = diag?.fetchedPages?.find((f) => f.revisionId === "rev-r2-mydtu");
    assert.deepEqual(entry?.pages, [24, 25, 27]);
  });

  // B. Zoom guide with gap page (1 & 3 retrieved, missing page 2) + missing completion
  await seedRevision({
    docId: "doc-r2-zoom",
    revId: "rev-r2-zoom",
    title: "Hướng dẫn sử dụng Zoom học trực tuyến",
    chunks: [
      { id: "zm-1", page: 1, text: "Bước 1: Đăng nhập Zoom bằng email @dtu.edu.vn." },
      { id: "zm-2", page: 2, text: "Bước 2: Nhấn Join with Computer Audio để kết nối micro và loa." },
      { id: "zm-3", page: 3, text: "Bước 3: Kiểm tra mục Participants (xem trang sau để biết trạng thái)." },
      { id: "zm-4", page: 4, text: "Phụ lục: Biểu tượng micro hiển thị xanh xác nhận đã kết nối thành công." },
    ],
  });
  const zoomAnchor = [
    makeEvidence({
      id: "S1",
      chunkId: "zm-1",
      documentId: "doc-r2-zoom",
      revisionId: "rev-r2-zoom",
      title: "Hướng dẫn sử dụng Zoom học trực tuyến",
      page: 1,
      text: "Bước 1: Đăng nhập Zoom bằng email @dtu.edu.vn.",
    }),
    makeEvidence({
      id: "S2",
      chunkId: "zm-3",
      documentId: "doc-r2-zoom",
      revisionId: "rev-r2-zoom",
      title: "Hướng dẫn sử dụng Zoom học trực tuyến",
      page: 3,
      text: "Bước 3: Kiểm tra mục Participants (xem trang sau để biết trạng thái).",
    }),
  ];
  const detZoom = detectMissingContinuation("Bật mic Zoom khi học trực tuyến thế nào?", zoomAnchor);
  assert.equal(detZoom.family, "zoom");
  assert.equal(detZoom.missing, true);
  assert.ok(detZoom.reasons.includes("gap_pages"));
  assert.ok(detZoom.reasons.includes("missing_steps"));
  assert.ok(detZoom.reasons.includes("continuation_cue"));
  assert.ok(detZoom.reasons.includes("missing_completion_indicator"));
  const zoomAdded = await readContinuationPages(
    "rev-r2-zoom",
    detZoom.targets[0].existingPages,
    detZoom.targets[0].existingChunkIds,
    detZoom.targets[0].direction,
    6,
  );
  assert.deepEqual(zoomAdded.map((a) => a.page), [2, 4]);

  // C. Sakai guide missing submit & completion confirmation
  await seedRevision({
    docId: "doc-r2-sakai",
    revId: "rev-r2-sakai",
    title: "Hướng dẫn nộp bài trên Sakai",
    chunks: [
      { id: "sk-1", page: 1, text: "Bước 1: Vào môn học trên Sakai, chọn Assignments và tải tệp lên." },
      { id: "sk-2", page: 2, text: "Bước 2: Nhấn Submit để nộp bài và kiểm tra email xác nhận đã nộp thành công." },
    ],
  });
  const sakaiAnchor = [
    makeEvidence({
      id: "S1",
      chunkId: "sk-1",
      documentId: "doc-r2-sakai",
      revisionId: "rev-r2-sakai",
      title: "Hướng dẫn nộp bài trên Sakai",
      page: 1,
      text: "Bước 1: Vào môn học trên Sakai, chọn Assignments và tải tệp lên.",
    }),
  ];
  const detSakai = detectMissingContinuation("Nộp bài tập trên Sakai xong làm sao biết thành công?", sakaiAnchor);
  assert.equal(detSakai.family, "sakai");
  assert.equal(detSakai.missing, true);
  const sakaiAdded = await readContinuationPages("rev-r2-sakai", [1], ["sk-1"], detSakai.targets[0].direction, 6);
  assert.deepEqual(sakaiAdded.map((a) => a.page), [2]);

  // D. Exam review (phúc khảo) missing trailing steps & appendix
  await seedRevision({
    docId: "doc-r2-exam",
    revId: "rev-r2-exam",
    title: "Quy định phúc khảo xem xét lại bài thi",
    chunks: [
      { id: "ex-1", page: 1, text: "Bước 1: Sinh viên vào menu Học tập -> Đăng ký phúc khảo bài thi." },
      { id: "ex-2", page: 2, text: "Bước 2: Nộp lệ phí theo thông báo và bấm Gửi đơn." },
      { id: "ex-3", page: 3, text: "Phụ lục kết quả: Xem trạng thái xử lý thành công tại Lịch sử đơn phúc khảo." },
    ],
  });
  const examAnchor = [
    makeEvidence({
      id: "S1",
      chunkId: "ex-1",
      documentId: "doc-r2-exam",
      revisionId: "rev-r2-exam",
      title: "Quy định phúc khảo xem xét lại bài thi",
      page: 1,
      text: "Bước 1: Sinh viên vào menu Học tập -> Đăng ký phúc khảo bài thi.",
    }),
  ];
  const detExam = detectMissingContinuation("Quy trình phúc khảo bài thi thế nào?", examAnchor);
  assert.equal(detExam.family, "exam_review");
  assert.equal(detExam.missing, true);
  const examAdded = await readContinuationPages("rev-r2-exam", [1], ["ex-1"], detExam.targets[0].direction, 6);
  assert.deepEqual(examAdded.map((a) => a.page), [2, 3]);

  // E. Draft-forced trigger (partial / missing_documented_result_list)
  const draftPartial = detectMissingContinuation(
    "Thông tin chung về học vụ",
    [makeEvidence({ id: "S1", chunkId: "ex-1", documentId: "doc-r2-exam", revisionId: "rev-r2-exam", page: 1, text: "Nội dung đầy đủ Bước 1: menu Xác nhận thành công." })],
    { status: "partial", claims: [] },
    ["missing_documented_result_list"],
  );
  assert.equal(draftPartial.missing, true);
  assert.ok(draftPartial.reasons.includes("draft_incomplete"));
});

// ============================================================================
// 3. Revision Isolation, Non-PDF (DOCX) Chunk Cursor, Legacy pages_json & Merge
// ============================================================================

test("R2 acceptance: readContinuationPages never crosses revisions/documents and rejects unpublished/deleted/synthetic", async () => {
  await seedRevision({
    docId: "doc-r2-multi-rev",
    revId: "rev-active-1",
    title: "Hướng dẫn thủ tục X",
    version: 1,
    activeRevision: "rev-active-1",
    chunks: [
      { id: "mr-v1-p1", page: 1, text: "Bước 1 bản 1." },
      { id: "mr-v1-p2", page: 2, text: "Bước 2 bản 1." },
    ],
  });
  await seedRevision({
    docId: "doc-r2-multi-rev",
    revId: "rev-other-2",
    title: "Hướng dẫn thủ tục X (bản nháp v2)",
    version: 2,
    status: "ready",
    createDoc: false,
    chunks: [
      { id: "mr-v2-p3", page: 3, text: "Trang 3 của bản nháp v2 không được phép rò rỉ." },
    ],
  });
  await seedRevision({
    docId: "doc-r2-deleted",
    revId: "rev-deleted-1",
    title: "Tài liệu đã xóa",
    deletedAt: "2026-12-05T00:00:00Z",
    chunks: [
      { id: "del-p1", page: 1, text: "Trang 1" },
      { id: "del-p2", page: 2, text: "Trang 2 đã xóa" },
    ],
  });

  const activePages = await readContinuationPages("rev-active-1", [1], ["mr-v1-p1"], "all", 6);
  assert.deepEqual(activePages.map((p) => p.chunkId), ["mr-v1-p2"]);
  assert.ok(activePages.every((p) => p.revisionId === "rev-active-1"));

  assert.deepEqual(await readContinuationPages("rev-other-2", [1], [], "all", 6), []);
  assert.deepEqual(await readContinuationPages("rev-deleted-1", [1], ["del-p1"], "all", 6), []);
  assert.deepEqual(await readContinuationPages("web", [1], [], "all", 6), []);
  assert.deepEqual(await readContinuationPages("curated", [1], [], "all", 6), []);
});

test("R2 acceptance: DOCX single-page chunk cursor continuation, legacy pages_json fallback, and mergeContinuationEvidence", async () => {
  const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  await seedRevision({
    docId: "doc-r2-docx",
    revId: "rev-r2-docx",
    title: "Hướng dẫn thủ tục chuyển ngành (DOCX)",
    mime: docxMime,
    chunks: [
      { id: "docx-1", page: 1, section: "1. Điều kiện", text: "Bước 1: Đăng nhập myDTU chọn mục Chuyển ngành." },
      { id: "docx-2", page: 1, section: "2. Nộp hồ sơ", text: "Bước 2: Tải bảng điểm và nhấn Gửi đơn." },
      { id: "docx-3", page: 1, section: "3. Kết quả", text: "Bước 3: Theo dõi trạng thái duyệt thành công." },
      { id: "docx-4", page: 1, section: "4. Lưu ý", text: "Lưu ý ngoại lệ: Không áp dụng cho học kỳ cuối." },
    ],
  });

  const docxBackward = await readContinuationPages("rev-r2-docx", [1], ["docx-2"], "backward", 4);
  assert.deepEqual(docxBackward.map((c) => c.chunkId), ["docx-1"]);
  assert.deepEqual(docxBackward.map((c) => c.id), ["K1_1"]);

  const docxAll = await readContinuationPages("rev-r2-docx", [1], ["docx-2"], "all", 4);
  assert.deepEqual(docxAll.map((c) => c.chunkId), ["docx-1", "docx-3", "docx-4"]);
  assert.deepEqual(docxAll.map((c) => c.id), ["K1_1", "K1_3", "K1_4"]);

  // Legacy PDF without document_pages rows, relying on revisions.pages_json
  await seedRevision({
    docId: "doc-r2-legacy-json",
    revId: "rev-r2-legacy-json",
    title: "Hướng dẫn cũ từ pages_json",
    storePagesTable: false,
    pagesJson: [
      { page: 1, text: "Bước 1: Mở trang sinh viên." },
      { page: 2, text: "Bước 2: Bấm Xác nhận và xem thông báo thành công (nội dung pages_json)." },
    ],
    chunks: [
      { id: "lgj-1", page: 1, text: "chunk 1 tóm tắt" },
      { id: "lgj-2", page: 2, text: "chunk 2 tóm tắt" },
    ],
  });

  const legacyPages = await readContinuationPages("rev-r2-legacy-json", [1], ["lgj-1"], "forward", 4);
  assert.equal(legacyPages.length, 1);
  assert.equal(legacyPages[0].page, 2);
  assert.match(legacyPages[0].text, /nội dung pages_json/);

  // mergeContinuationEvidence deduplicates, avoids ID collision, and preserves page ordering per revision
  const existing: Evidence[] = [
    makeEvidence({ id: "S1", chunkId: "my-26", documentId: "doc-r2-mydtu", revisionId: "rev-r2-mydtu", page: 26 }),
    makeEvidence({ id: "K24", chunkId: "other-doc-chunk", documentId: "doc-other", revisionId: "rev-other", page: 2 }),
  ];
  const additions: Evidence[] = [
    makeEvidence({ id: "K24", chunkId: "my-24", documentId: "doc-r2-mydtu", revisionId: "rev-r2-mydtu", page: 24 }),
    makeEvidence({ id: "K26", chunkId: "my-26", documentId: "doc-r2-mydtu", revisionId: "rev-r2-mydtu", page: 26 }), // duplicate chunkId -> skipped
    makeEvidence({ id: "K27", chunkId: "my-27", documentId: "doc-r2-mydtu", revisionId: "rev-r2-mydtu", page: 27 }),
  ];
  const merged = mergeContinuationEvidence(existing, additions);
  const mydtuMerged = merged.filter((m) => m.revisionId === "rev-r2-mydtu");
  assert.deepEqual(mydtuMerged.map((m) => m.page), [24, 26, 27]);
  assert.equal(mydtuMerged[0].id, "K24_2"); // collision with existing K24 resolved safely
  assert.equal(mydtuMerged[2].id, "K27");
});

test("R2 acceptance: procedureEvidence records fetchedPages and returns contiguous pages for same revision", async () => {
  await withChatTiming("req-r2-proc", async () => {
    const out = await procedureEvidence(
      [
        makeEvidence({
          id: "S1",
          chunkId: "zm-1",
          documentId: "doc-r2-zoom",
          revisionId: "rev-r2-zoom",
          title: "Hướng dẫn sử dụng Zoom học trực tuyến",
          page: 1,
          text: "Bước 1: Đăng nhập Zoom bằng email @dtu.edu.vn.",
        }),
      ],
      "Cách bật mic Zoom khi vào lớp?",
      false,
    );
    assert.deepEqual(
      out.filter((item) => item.revisionId === "rev-r2-zoom").map((item) => item.page),
      [1, 2, 3, 4],
    );
    const diag = getRetrievalDiagnostics();
    const zoomEntry = diag?.fetchedPages?.find((f) => f.revisionId === "rev-r2-zoom");
    assert.deepEqual(zoomEntry?.pages, [1, 2, 3, 4]);
  });
});
