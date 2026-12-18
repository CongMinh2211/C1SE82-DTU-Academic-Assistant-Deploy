import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Evidence } from "../rag/retrieve";

const testRoot = mkdtempSync(join(tmpdir(), "dtu-continuation-test-"));
process.env.APP_DATA_DIR = testRoot;
process.env.DATABASE_URL = "";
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
const { mydtuGuideEvidence } = await import("../rag/mydtu-guide");
const { procedureEvidence } = await import("../rag/procedure");
const { groundAnswer } = await import("../rag/answer");
const { retrieve } = await import("../rag/retrieve");
const { normalize } = await import("../rag/parser");

test.after(async () => {
  await db().close();
  rmSync(testRoot, { recursive: true, force: true });
});

async function seedDocument(opts: {
  docId: string;
  revId: string;
  title: string;
  scope?: string;
  mime?: string;
  sha256?: string;
  status?: string;
  deletedAt?: string | null;
  pagesJson?: { page: number; text: string; ocr?: boolean }[] | null;
  storePagesTable?: boolean;
  chunks: { id: string; page: number; pageEnd?: number; section?: string; text: string }[];
}) {
  const date = "2026-12-01";
  const status = opts.status ?? "published";
  const activeRev = status === "published" ? opts.revId : null;
  await db()
    .prepare(
      "INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,deleted_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
    )
    .run(
      opts.docId,
      opts.title,
      "Học vụ",
      "upload",
      opts.scope ?? "Sinh viên DTU",
      activeRev,
      opts.deletedAt ?? null,
      date,
      date,
    );
  await db()
    .prepare(
      "INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,pages_json,created_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      opts.revId,
      opts.docId,
      1,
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
    await db()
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
    await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(chunk.id, searchText);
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

async function withMockProvider(responses: unknown[], run: (calls: () => number, requests: () => string[]) => Promise<void>) {
  let count = 0;
  const bodies: string[] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    bodies.push(Buffer.concat(chunks).toString("utf8"));
    const content = responses[count++] ?? null;
    if (content === null) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "fixture unavailable" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "cont-response",
        object: "chat.completion",
        created: 1,
        model: "cont-model",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: JSON.stringify(content) },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  const oldBase = process.env.SAVEGATE_BASE_URL;
  const oldKey = process.env.SAVEGATE_API_KEY;
  const oldHard = process.env.LLM_HARD_MODEL;
  process.env.SAVEGATE_API_KEY = "cont-local-key";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
  delete process.env.LLM_HARD_MODEL;
  try {
    await run(() => count, () => bodies);
  } finally {
    if (oldBase === undefined) delete process.env.SAVEGATE_BASE_URL;
    else process.env.SAVEGATE_BASE_URL = oldBase;
    if (oldKey === undefined) delete process.env.SAVEGATE_API_KEY;
    else process.env.SAVEGATE_API_KEY = oldKey;
    if (oldHard !== undefined) process.env.LLM_HARD_MODEL = oldHard;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("classifyGuideFamily identifies all 5 guide families plus general_procedure and null", () => {
  const mk = (title: string): Evidence[] => [
    { id: "S1", chunkId: "c1", documentId: "d1", revisionId: "r1", title, version: 1, page: 1, pageEnd: 1, section: "", text: title, scope: "", score: 1 },
  ];
  assert.equal(classifyGuideFamily("Đăng ký môn trên myDTU như thế nào?", mk("Hướng dẫn sử dụng myDTU")), "mydtu");
  assert.equal(classifyGuideFamily("Vào lớp rồi bật mic Zoom sao?", mk("Hướng dẫn sử dụng Zoom")), "zoom");
  assert.equal(classifyGuideFamily("Nộp bài tập trên Sakai như thế nào?", mk("Hướng dẫn sử dụng LMS Sakai")), "sakai");
  assert.equal(classifyGuideFamily("Thủ tục phúc khảo xem xét lại bài thi?", mk("Quy trình phúc khảo bài thi")), "exam_review");
  assert.equal(classifyGuideFamily("Thông báo nộp học phí HKI chuyển khoản tài khoản nào?", mk("Thông báo nộp học phí HKI")), "tuition");
  assert.equal(classifyGuideFamily("Quy trình xin giấy xác nhận sinh viên?", mk("Hướng dẫn xin giấy xác nhận")), "general_procedure");
  assert.equal(classifyGuideFamily("Xin chào", mk("Giới thiệu chung")), null);
});

test("continuation detects missing backward menu, gap pages, and completion figure across myDTU, Zoom, Sakai, and Exam Review", async () => {
  // 1. myDTU guide with registrationFigure SHA-256 on page 27
  await seedDocument({
    docId: "doc-mydtu-cont",
    revId: "rev-mydtu-cont",
    title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
    sha256: "d1363edab387872a172252ef7369063f91db3c636dcd54a7ecb755d24b7f398c",
    chunks: [
      { id: "m24", page: 24, text: "Bước 1: Đăng nhập myDTU, vào Học tập -> Đăng ký môn học." },
      { id: "m25", page: 25, text: "Bước 2: Chọn năm học và học kỳ, bấm Chọn lớp học phần." },
      { id: "m26", page: 26, text: "Bước 3: Nhập mã xác nhận (CAPTCHA) và nhấn nút Đăng ký ở bên dưới." },
      { id: "m27", page: 27, text: "Màn hình kết quả sau khi nhấn đăng ký." },
    ],
  });

  // Missing page 24 (menu/Step 1) and page 27 (completion figure), plus gap page 25
  const partialMydtu: Evidence[] = [
    {
      id: "S1",
      chunkId: "m26",
      documentId: "doc-mydtu-cont",
      revisionId: "rev-mydtu-cont",
      title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
      version: 1,
      page: 26,
      pageEnd: 26,
      section: "",
      text: "Bước 3: Nhập mã xác nhận (CAPTCHA) và nhấn nút Đăng ký ở bên dưới.",
      scope: "",
      mime: "application/pdf",
      score: 0.9,
    },
  ];
  const detMydtu = detectMissingContinuation("Đăng ký môn học trên myDTU và kiểm tra thành công ở đâu?", partialMydtu);
  assert.equal(detMydtu.family, "mydtu");
  assert.equal(detMydtu.missing, true);
  assert.ok(detMydtu.reasons.includes("missing_menu_path"));
  assert.ok(detMydtu.reasons.includes("missing_completion_indicator"));

  await withChatTiming("req-mydtu-cont", async () => {
    const added = await readContinuationPages("rev-mydtu-cont", [26], ["m26"], detMydtu.targets[0].direction, 6);
    assert.deepEqual(added.map((a) => a.page), [24, 25, 27]);
    assert.equal(added[2].id, "K27");
    assert.match(added[2].figureText ?? "", /DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG/);
    assert.match(added[2].text, /DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG/);
    const diag = getRetrievalDiagnostics();
    assert.ok(diag?.fetchedPages?.some((f) => f.revisionId === "rev-mydtu-cont" && f.pages.includes(27)));
  });

  // 2. Zoom guide missing forward & completion pages
  await seedDocument({
    docId: "doc-zoom-cont",
    revId: "rev-zoom-cont",
    title: "Hướng dẫn sử dụng Zoom học trực tuyến",
    chunks: [
      { id: "z1", page: 1, text: "Bước 1: Mở ứng dụng Zoom và đăng nhập bằng email trường @dtu.edu.vn." },
      { id: "z2", page: 2, text: "Bước 2: Nhấn Join with Computer Audio để bật mic khi vào phòng họp (xem trang sau)." },
      { id: "z3", page: 3, text: "Bước 3: Biểu tượng micro chuyển xanh và hiển thị trạng thái kết nối âm thanh thành công." },
    ],
  });
  const partialZoom: Evidence[] = [
    {
      id: "S1", chunkId: "z1", documentId: "doc-zoom-cont", revisionId: "rev-zoom-cont",
      title: "Hướng dẫn sử dụng Zoom học trực tuyến", version: 1, page: 1, pageEnd: 1, section: "",
      text: "Bước 1: Mở ứng dụng Zoom và đăng nhập bằng email trường @dtu.edu.vn.", scope: "", mime: "application/pdf", score: 0.8,
    },
  ];
  const detZoom = detectMissingContinuation("Bật mic Zoom khi vào lớp như thế nào?", partialZoom);
  assert.equal(detZoom.family, "zoom");
  assert.equal(detZoom.missing, true);
  const zoomAdded = await readContinuationPages("rev-zoom-cont", [1], ["z1"], detZoom.targets[0].direction, 6);
  assert.deepEqual(zoomAdded.map((a) => a.page), [2, 3]);

  // 3. Sakai guide missing submission confirmation page
  await seedDocument({
    docId: "doc-sakai-cont",
    revId: "rev-sakai-cont",
    title: "Hướng dẫn sử dụng hệ thống Sakai",
    chunks: [
      { id: "sk1", page: 1, text: "Bước 1: Đăng nhập Sakai, chọn môn học và vào mục Assignments." },
      { id: "sk2", page: 2, text: "Bước 2: Tải tệp bài làm lên và nhấn Submit; hệ thống gửi email phản hồi xác nhận đã nộp thành công." },
    ],
  });
  const partialSakai: Evidence[] = [
    {
      id: "S1", chunkId: "sk1", documentId: "doc-sakai-cont", revisionId: "rev-sakai-cont",
      title: "Hướng dẫn sử dụng hệ thống Sakai", version: 1, page: 1, pageEnd: 1, section: "",
      text: "Bước 1: Đăng nhập Sakai, chọn môn học và vào mục Assignments.", scope: "", mime: "application/pdf", score: 0.8,
    },
  ];
  const detSakai = detectMissingContinuation("Nộp bài tập trên Sakai làm thế nào?", partialSakai);
  assert.equal(detSakai.family, "sakai");
  assert.equal(detSakai.missing, true);
  const sakaiAdded = await readContinuationPages("rev-sakai-cont", [1], ["sk1"], detSakai.targets[0].direction, 6);
  assert.deepEqual(sakaiAdded.map((a) => a.page), [2]);

  // 4. Exam review (phúc khảo / xem xét lại bài thi) missing appendix/notes on later pages
  await seedDocument({
    docId: "doc-exam-rev",
    revId: "rev-exam-rev",
    title: "Quy trình xem xét lại bài thi (phúc khảo)",
    chunks: [
      { id: "ex1", page: 1, text: "Bước 1: Vào myDTU -> Học tập -> Đăng ký xem xét lại bài thi." },
      { id: "ex2", page: 2, text: "Bước 2: Chọn học phần cần phúc khảo và nhấn Gửi yêu cầu. Lưu ý: lệ phí phúc khảo và hạn nộp trong 07 ngày." },
      { id: "ex3", page: 3, text: "Kiểm tra trạng thái kết quả phúc khảo ở mục Lịch sử đơn đã gửi thành công." },
    ],
  });
  const partialExam: Evidence[] = [
    {
      id: "S1", chunkId: "ex1", documentId: "doc-exam-rev", revisionId: "rev-exam-rev",
      title: "Quy trình xem xét lại bài thi (phúc khảo)", version: 1, page: 1, pageEnd: 1, section: "",
      text: "Bước 1: Vào myDTU -> Học tập -> Đăng ký xem xét lại bài thi.", scope: "", mime: "application/pdf", score: 0.8,
    },
  ];
  const detExam = detectMissingContinuation("Thủ tục phúc khảo bài thi như thế nào?", partialExam);
  assert.equal(detExam.family, "exam_review");
  assert.equal(detExam.missing, true);
  const examAdded = await readContinuationPages("rev-exam-rev", [1], ["ex1"], detExam.targets[0].direction, 6);
  assert.deepEqual(examAdded.map((a) => a.page), [2, 3]);
});

test("tuition payment notice expands bank/deadline appendix while isolated major-code rate table stays isolated", async () => {
  await seedDocument({
    docId: "doc-tuition-notice",
    revId: "rev-tuition-notice",
    title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
    scope: "Học kỳ I năm học 2026–2027",
    chunks: [
      { id: "tn1", page: 1, text: "STT | Hình thức | Kênh thu\n1 | Chuyển khoản | Ngân hàng đối tác" },
      { id: "tn2", page: 2, text: "Tài khoản VietinBank: 1122334455. Hạn nộp học phí đến hết 15/09/2026." },
      { id: "tn3", page: 3, text: "Lưu ý & Ngoại lệ: Sinh viên thuộc diện miễn giảm nộp hồ sơ tại Phòng Công tác Sinh viên." },
    ],
  });

  const noticeAnchor: Evidence[] = [
    {
      id: "S1", chunkId: "tn1", documentId: "doc-tuition-notice", revisionId: "rev-tuition-notice",
      title: "Thông báo nộp học phí học kỳ I năm học 2026–2027", version: 1, page: 1, pageEnd: 1, section: "",
      text: "STT | Hình thức | Kênh thu\n1 | Chuyển khoản | Ngân hàng đối tác", scope: "", mime: "application/pdf", score: 0.9,
    },
  ];
  const detNotice = detectMissingContinuation("Thông báo nộp học phí HKI 2026-2027 tài khoản nào, hạn nộp và miễn giảm ra sao?", noticeAnchor);
  assert.equal(detNotice.family, "tuition");
  assert.equal(detNotice.missing, true);
  const noticeAdded = await readContinuationPages("rev-tuition-notice", [1], ["tn1"], detNotice.targets[0].direction, 6);
  assert.deepEqual(noticeAdded.map((a) => a.page), [2, 3]);

  // Isolated K31 major-code rate row should NOT trigger continuation expansion
  const isolatedRate: Evidence[] = [
    {
      id: "S1", chunkId: "rate-102", documentId: "doc-k31-rates", revisionId: "rev-k31-rates",
      title: "Quy định học phí khóa K31 - Năm học 2026-2027", version: 1, page: 2, pageEnd: 2, section: "I",
      text: "STT | Chuyên ngành | Mã chuyên ngành | Học phí\n1 | Công nghệ Phần mềm | 102 | 1.150.000", scope: "K31", mime: "application/pdf", score: 1,
    },
  ];
  const detRate = detectMissingContinuation("Học phí ngành 102 K31 bao nhiêu?", isolatedRate);
  assert.equal(detRate.family, "tuition");
  assert.equal(detRate.missing, false);
});

test("supports non-PDF single-page DOCX chunk cursors, legacy pages_json/chunk fallbacks, and strict revision isolation", async () => {
  // 1. Non-PDF DOCX where chunks share page=1 ordered by rowid
  const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  await seedDocument({
    docId: "doc-docx-cont",
    revId: "rev-docx-cont",
    title: "Hướng dẫn xét duyệt hồ sơ trực tuyến (DOCX)",
    mime: docxMime,
    chunks: [
      { id: "dx1", page: 1, section: "I. Mở đầu", text: "Bước 1: Đăng nhập cổng thông tin và chọn mục Hồ sơ trực tuyến." },
      { id: "dx2", page: 1, section: "II. Nộp hồ sơ", text: "Bước 2: Đính kèm minh chứng PDF và nhấn Gửi hồ sơ." },
      { id: "dx3", page: 1, section: "III. Kết quả", text: "Kiểm tra trạng thái đã xử lý thành công tại mục Lịch sử yêu cầu." },
      { id: "dx4", page: 1, section: "IV. Phụ lục", text: "Lưu ý ngoại lệ: Sinh viên bảo lưu nộp trực tiếp tại quầy." },
    ],
  });
  const dxAdded = await readContinuationPages("rev-docx-cont", [1], ["dx2"], "all", 6);
  assert.deepEqual(dxAdded.map((a) => a.chunkId), ["dx1", "dx3", "dx4"]);
  assert.deepEqual(dxAdded.map((a) => a.id), ["K1_1", "K1_3", "K1_4"]);

  // 2. Legacy PDF with pages_json and NO document_pages rows
  await seedDocument({
    docId: "doc-legacy-pagesjson",
    revId: "rev-legacy-pagesjson",
    title: "Hướng dẫn legacy pages_json",
    storePagesTable: false,
    pagesJson: [
      { page: 1, text: "Bước 1: Mở mục Học tập." },
      { page: 2, text: "Bước 2: Hoàn tất và kiểm tra danh sách đăng ký thành công (từ pages_json)." },
    ],
    chunks: [
      { id: "lp1", page: 1, text: "chunk 1" },
      { id: "lp2", page: 2, text: "chunk 2" },
    ],
  });
  const lpAdded = await readContinuationPages("rev-legacy-pagesjson", [1], ["lp1"], "forward", 4);
  assert.equal(lpAdded.length, 1);
  assert.match(lpAdded[0].text, /từ pages_json/);

  // 3. Legacy PDF with neither document_pages nor pages_json (chunk fallback)
  await seedDocument({
    docId: "doc-legacy-chunks",
    revId: "rev-legacy-chunks",
    title: "Hướng dẫn legacy chunks only",
    storePagesTable: false,
    pagesJson: null,
    chunks: [
      { id: "lc1", page: 1, text: "Bước 1: Đăng nhập hệ thống." },
      { id: "lc2", page: 2, text: "Bước 2: Xác nhận hoàn tất (từ chunks)." },
    ],
  });
  const lcAdded = await readContinuationPages("rev-legacy-chunks", [1], ["lc1"], "forward", 4);
  assert.equal(lcAdded.length, 1);
  assert.match(lcAdded[0].text, /từ chunks/);

  // 4. Unpublished revision must return []
  await seedDocument({
    docId: "doc-unpub-cont",
    revId: "rev-unpub-cont",
    title: "Hướng dẫn chưa xuất bản",
    status: "ready",
    chunks: [
      { id: "u1", page: 1, text: "Trang 1" },
      { id: "u2", page: 2, text: "Trang 2 bí mật chưa xuất bản" },
    ],
  });
  assert.deepEqual(await readContinuationPages("rev-unpub-cont", [1], ["u1"], "all", 4), []);
});

test("diagnostics aggregate fetchedPages across retrieve, procedureEvidence, mydtuGuideEvidence, and continuation", async () => {
  await withChatTiming("req-agg-pages", async () => {
    await retrieve("Thông báo nộp học phí học kỳ I năm học 2026–2027", "lexical");
    await mydtuGuideEvidence("đăng ký môn trong myDTU");
    await procedureEvidence(
      [
        {
          id: "S1", chunkId: "z1", documentId: "doc-zoom-cont", revisionId: "rev-zoom-cont",
          title: "Hướng dẫn sử dụng Zoom học trực tuyến", version: 1, page: 1, pageEnd: 1,
          section: "", text: "Bước 1", scope: "", mime: "application/pdf", score: 0.9,
        },
      ],
      "Cách bật mic Zoom như thế nào?",
      false,
    );
    const diag = getRetrievalDiagnostics();
    const mydtuFetched = diag?.fetchedPages?.find((entry) => entry.revisionId === "rev-mydtu-cont");
    assert.ok(mydtuFetched, "mydtu guide pages recorded");
    assert.deepEqual(mydtuFetched?.pages, [24, 25, 26, 27]);
    const zoomFetched = diag?.fetchedPages?.find((entry) => entry.revisionId === "rev-zoom-cont");
    assert.ok(zoomFetched && zoomFetched.pages.includes(3), "procedure pages recorded");
  });
});

test("groundAnswer window protection preserves K* continuation order and prevents eviction past 16 items", async () => {
  // 15 long unrelated items + 3 K* tuition notice pages (isProcedure = false!)
  const filler: Evidence[] = Array.from({ length: 15 }, (_, i) => ({
    id: `S${i + 1}`,
    chunkId: `fill-${i + 1}`,
    documentId: `doc-fill-${i + 1}`,
    revisionId: `rev-fill-${i + 1}`,
    title: `Tài liệu phụ ${i + 1}`,
    version: 1,
    page: 1,
    pageEnd: 1,
    section: i === 0 ? "Tài khoản" : "Thông tin khác",
    text: `Nội dung phụ trợ thứ ${i + 1}. ` + "Thông tin nền tảng chung. ".repeat(45),
    scope: "",
    mime: "application/pdf",
    score: 0.5 - i * 0.01,
  }));
  const kPages: Evidence[] = [
    {
      id: "K2", chunkId: "tn2", documentId: "doc-tuition-notice", revisionId: "rev-tuition-notice",
      title: "Thông báo nộp học phí học kỳ I năm học 2026–2027", version: 1, page: 2, pageEnd: 2,
      section: "", text: "Tài khoản VietinBank: 1122334455. Hạn nộp học phí đến hết 15/09/2026.", scope: "", mime: "application/pdf", score: 0.052,
    },
    {
      id: "K3", chunkId: "tn3", documentId: "doc-tuition-notice", revisionId: "rev-tuition-notice",
      title: "Thông báo nộp học phí học kỳ I năm học 2026–2027", version: 1, page: 3, pageEnd: 3,
      section: "Lưu ý & Ngoại lệ", text: "Lưu ý & Ngoại lệ: Sinh viên thuộc diện miễn giảm nộp hồ sơ tại Phòng Công tác Sinh viên.", scope: "", mime: "application/pdf", score: 0.052,
    },
  ];
  const combined = mergeContinuationEvidence(filler, kPages);
  assert.equal(combined.length, 17);

  await withMockProvider(
    [
      {
        status: "answered",
        claims: [
          {
            text: "Sinh viên chuyển khoản vào tài khoản VietinBank 1122334455 trước ngày 15/09/2026; trường hợp miễn giảm nộp hồ sơ tại Phòng Công tác Sinh viên.",
            evidence: [{ sourceId: "K2", passage: true }, { sourceId: "K3", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "tài khoản, hạn nộp và ngoại lệ miễn giảm", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported by K2 and K3" }],
      },
    ],
    async (calls, requests) => {
      const answer = await groundAnswer(
        "Số tài khoản ngân hàng, hạn nộp và miễn giảm học phí HKI 2026-2027?",
        [],
        combined,
      );
      assert.equal(calls(), 2);
      assert.equal(answer.status, "answered");
      const firstReqBody = JSON.parse(requests()[0]) as { messages: { role: string; content: string }[] };
      const firstPayload = JSON.parse(firstReqBody.messages.findLast((m) => m.role === "user")!.content) as {
        EVIDENCE: { id: string }[];
      };
      const sentIds = firstPayload.EVIDENCE.map((item) => item.id);
      assert.ok(sentIds.includes("K2"), "K2 must not be evicted past maxChunks");
      assert.ok(sentIds.includes("K3"), "K3 must not be evicted past maxChunks");
      assert.ok(sentIds.indexOf("K2") < sentIds.indexOf("K3"), "K2 must precede K3 in source order");
    },
  );
});

test("groundAnswer post-attempt-1 continuation retries once (even with maxAttempts=1) when unread pages exist, and skips retry when none exist", async () => {
  // Seed a revision where attempt 1 starts with page 1 only (in-memory only? No, DB has page 1 & page 2!)
  // Wait: pre-grounding continuation runs before attempt 1! To test post-attempt-1 continuation specifically,
  // we use a general document (family=null before draft partial, or a multi-page notice without family cues until draft partial).
  await seedDocument({
    docId: "doc-post-retry",
    revId: "rev-post-retry",
    title: "Kế hoạch tổ chức tuần sinh hoạt công dân 2026",
    chunks: [
      { id: "pr1", page: 1, text: "Tuần sinh hoạt công dân tổ chức cho sinh viên các khóa theo lịch của khoa." },
      { id: "pr2", page: 2, text: "Nội dung sinh hoạt gồm các chuyên đề định hướng đầu năm học." },
      { id: "pr3", page: 3, text: "Phụ lục lịch thi đánh giá: Sinh viên làm bài kiểm tra trực tuyến vào ngày 20/09/2026." },
    ],
  });

  const initialEvidence: Evidence[] = [
    {
      id: "S1",
      chunkId: "pr1",
      documentId: "doc-post-retry",
      revisionId: "rev-post-retry",
      title: "Kế hoạch tổ chức tuần sinh hoạt công dân 2026",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "",
      text: "Tuần sinh hoạt công dân tổ chức cho sinh viên các khóa theo lịch của khoa.",
      scope: "",
      mime: "application/pdf",
      score: 0.9,
    },
  ];

  // Case 1: Unread page 3 exists in DB (after adjacentQualificationEvidence reads page 2) -> attempt 1 returns partial -> post-attempt-1 loads K3, rebuilds state, retries even with maxAttempts=1
  await withMockProvider(
    [
      { status: "partial", claims: [], followUp: "Chưa thấy ngày thi đánh giá." },
      {
        status: "answered",
        claims: [
          {
            text: "Sinh viên làm bài kiểm tra trực tuyến tuần sinh hoạt công dân vào ngày 20/09/2026.",
            evidence: [{ sourceId: "K3", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [],
        checks: [{ index: 0, supported: true, reason: "Supported by K3" }],
      },
    ],
    async (calls, requests) => {
      const answer = await groundAnswer("Ngày thi đánh giá tuần sinh hoạt công dân 2026 là khi nào?", [], initialEvidence, {
        maxAttempts: 1,
      });
      assert.equal(calls(), 3);
      assert.equal(answer.status, "answered");
      assert.equal(answer.citations[0]?.page, 3);
      assert.ok(answer.retrieval.some((item) => item.chunkId === "pr3"), "retrieval rebuilt with K3");
      const retryReqBody = JSON.parse(requests()[1]) as { messages: { role: string; content: string }[] };
      const retryPayload = JSON.parse(retryReqBody.messages.findLast((m) => m.role === "user")!.content) as {
        EVIDENCE: { id: string }[];
      };
      assert.ok(retryPayload.EVIDENCE.some((item) => item.id === "K3"), "rebuilt modelEvidence includes K3");
    },
  );

  // Case 2: No unread pages exist (all 3 pages already loaded) -> must NOT retry (calls() === 1)
  const fullEvidence: Evidence[] = [
    ...initialEvidence,
    {
      ...initialEvidence[0],
      id: "S2",
      chunkId: "pr2",
      page: 2,
      pageEnd: 2,
      text: "Nội dung sinh hoạt gồm các chuyên đề định hướng đầu năm học.",
    },
    {
      ...initialEvidence[0],
      id: "S3",
      chunkId: "pr3",
      page: 3,
      pageEnd: 3,
      text: "Phụ lục lịch thi đánh giá: Sinh viên làm bài kiểm tra trực tuyến vào ngày 20/09/2026.",
    },
  ];
  await withMockProvider(
    [{ status: "partial", claims: [], followUp: "Vẫn thiếu thông tin chi tiết." }],
    async (calls) => {
      const answer = await groundAnswer("Ngày thi đánh giá tuần sinh hoạt công dân 2026 là khi nào?", [], fullEvidence, {
        maxAttempts: 1,
      });
      assert.equal(calls(), 1);
      assert.equal(answer.status, "insufficient");
    },
  );
});

test("regression: 14-page ~2350-char/page procedural doc preserves K13 and K14 without eviction by minChunks", async () => {
  // 42-page procedural PDF in DB so procedureEvidence reads pages 1..12 (~2350+ chars each)
  // and pre-grounding continuation reads pages 13..14 (K13, K14) with completion confirmation.
  const pad = "Hướng dẫn thao tác chi tiết trên hệ thống đào tạo trực tuyến dành cho sinh viên. ".repeat(28); // ~2296 chars
  const chunks = Array.from({ length: 42 }, (_, i) => {
    const page = i + 1;
    const text =
      page === 1
        ? `Bước 1: Đăng nhập cổng thông tin và mở mục Đăng ký học phần. ${pad}`
        : page === 13
          ? `Bước 13: Nhấn Xác nhận gửi yêu cầu đăng ký. ${pad}`
          : page === 14
            ? `Bước 14: Kiểm tra trạng thái đã đăng ký thành công tại Danh sách lớp đã đăng ký. ${pad}`
            : `Bước ${page}: Thực hiện kiểm tra thông tin học phần trang ${page}. ${pad}`;
    return { id: `p42-${page}`, page, text };
  });
  await seedDocument({
    docId: "doc-proc-42",
    revId: "rev-proc-42",
    title: "Hướng dẫn quy trình đăng ký học phần 42 trang",
    chunks,
  });

  const anchor: Evidence[] = [
    {
      id: "S1",
      chunkId: "p42-1",
      documentId: "doc-proc-42",
      revisionId: "rev-proc-42",
      title: "Hướng dẫn quy trình đăng ký học phần 42 trang",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "",
      text: chunks[0].text,
      scope: "",
      mime: "application/pdf",
      score: 0.95,
    },
  ];

  await withMockProvider(
    [
      {
        status: "answered",
        claims: [
          {
            text: "Sinh viên thực hiện theo quy trình và kiểm tra trạng thái đã đăng ký thành công tại Danh sách lớp đã đăng ký.",
            evidence: [{ sourceId: "K13", passage: true }, { sourceId: "K14", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "nơi kiểm tra trạng thái thành công", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported by K13 and K14" }],
      },
    ],
    async (calls, requests) => {
      const answer = await groundAnswer(
        "Quy trình đăng ký học phần gồm những bước nào và kiểm tra thành công ở đâu?",
        [],
        anchor,
      );
      assert.equal(calls(), 2);
      assert.equal(answer.status, "answered");
      const firstReqBody = JSON.parse(requests()[0]) as { messages: { role: string; content: string }[] };
      const firstPayload = JSON.parse(firstReqBody.messages.findLast((m) => m.role === "user")!.content) as {
        EVIDENCE: { id: string; page: number }[];
      };
      const sentIds = firstPayload.EVIDENCE.map((item) => item.id);
      assert.ok(sentIds.includes("K13"), `expected K13 preserved in EVIDENCE, got ${sentIds.join(",")}`);
      assert.ok(sentIds.includes("K14"), `expected K14 preserved in EVIDENCE, got ${sentIds.join(",")}`);
      assert.ok(sentIds.indexOf("K13") < sentIds.indexOf("K14"), "K13 precedes K14");
    },
  );
});

test("regression: mergeContinuationEvidence sorts page=1 backward K1_* before anchor and forward K1_* after", async () => {
  const docxMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  await seedDocument({
    docId: "doc-docx-order",
    revId: "rev-docx-order",
    title: "Hướng dẫn quy trình nộp đơn (DOCX)",
    mime: docxMime,
    chunks: [
      { id: "ord-1", page: 1, section: "1. Mở đầu", text: "Bước 1: Mở cổng thông tin." },
      { id: "ord-2", page: 1, section: "2. Điền đơn", text: "Bước 2: Điền biểu mẫu." },
      { id: "ord-3", page: 1, section: "3. Nộp đơn", text: "Bước 3: Nhấn Gửi đơn." },
      { id: "ord-4", page: 1, section: "4. Kết quả", text: "Kiểm tra trạng thái thành công." },
    ],
  });

  const existing: Evidence[] = [
    {
      id: "S1",
      chunkId: "ord-2",
      documentId: "doc-docx-order",
      revisionId: "rev-docx-order",
      title: "Hướng dẫn quy trình nộp đơn (DOCX)",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "2. Điền đơn",
      text: "Bước 2: Điền biểu mẫu.",
      scope: "",
      mime: docxMime,
      score: 0.9,
    },
  ];

  const additions = await readContinuationPages("rev-docx-order", [1], ["ord-2"], "all", 6);
  const merged = mergeContinuationEvidence(existing, additions);
  assert.deepEqual(merged.map((m) => m.chunkId), ["ord-1", "ord-2", "ord-3", "ord-4"]);
  assert.deepEqual(merged.map((m) => m.id), ["K1_1", "S1", "K1_3", "K1_4"]);
});

test("regression: Case C verifier incomplete triggers continuation retry with gap signal, and throwing retry does not grant extra repair", async () => {
  const docEvidence: Evidence[] = [
    {
      id: "S1",
      chunkId: "pr1",
      documentId: "doc-post-retry",
      revisionId: "rev-post-retry",
      title: "Kế hoạch tổ chức tuần sinh hoạt công dân 2026",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "",
      text: "Tuần sinh hoạt công dân tổ chức cho sinh viên các khóa theo lịch của khoa.",
      scope: "",
      mime: "application/pdf",
      score: 0.9,
    },
  ];

  // Case C: attempt 1 answered with claims, verifier says complete=false -> tryContinuationRetry loads K3 and retries
  await withMockProvider(
    [
      {
        status: "answered",
        claims: [{ text: "Sinh hoạt công dân theo lịch khoa.", evidence: [{ sourceId: "S1", passage: true }] }],
        followUp: "",
      },
      {
        complete: false,
        followUpSafe: true,
        requirements: [{ requirement: "ngày thi đánh giá", addressed: false }],
        checks: [{ index: 0, supported: true, reason: "Missing assessment date" }],
      },
      {
        status: "answered",
        claims: [
          {
            text: "Sinh viên làm bài kiểm tra trực tuyến vào ngày 20/09/2026.",
            evidence: [{ sourceId: "K3", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "ngày thi đánh giá", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported by K3" }],
      },
    ],
    async (calls) => {
      const answer = await groundAnswer("Ngày thi đánh giá tuần sinh hoạt công dân 2026?", [], docEvidence, {
        maxAttempts: 1,
      });
      assert.equal(calls(), 4);
      assert.equal(answer.status, "answered");
      assert.equal(answer.citations[0]?.page, 3);
    },
  );

  // When continuation generate throws (503 across primary + fallback provider) under maxAttempts=1,
  // effectiveMaxAttempts must NOT bump to grant an unintended extra repair pass (4th response must stay unused).
  await withMockProvider(
    [
      {
        status: "answered",
        claims: [
          {
            text: "Tài liệu chưa nêu ngày thi đánh giá.",
            evidence: [{ sourceId: "S1", passage: true }],
          },
        ],
        followUp: "",
      },
      null,
      null,
      {
        status: "answered",
        claims: [
          {
            text: "Unintended extra repair pass should never run.",
            evidence: [{ sourceId: "S1", passage: true }],
          },
        ],
        followUp: "",
      },
    ],
    async (calls) => {
      const answer = await groundAnswer("Ngày thi đánh giá tuần sinh hoạt công dân 2026 là ngày nào?", [], docEvidence, {
        maxAttempts: 1,
      });
      assert.equal(calls(), 3);
      assert.equal(answer.status, "insufficient");
    },
  );
});

test("regression: 14-page and 42-page ~2350-char/page workflows preserve entry J1, K* gaps, and tail J13/J14 or J41/J42", async () => {
  const pad = "Hướng dẫn thao tác quy trình học vụ trực tuyến chi tiết cho sinh viên DTU. ".repeat(30); // ~2280 chars

  // Part A: 14-page procedural PDF in DB (procedureEvidence fullDocumentWorkflow=true loads tail J13, J14 + continuation loads K* gaps)
  const chunks14 = Array.from({ length: 14 }, (_, i) => {
    const page = i + 1;
    const text =
      page === 1
        ? `Bước 1: Đăng nhập myDTU và chọn mục Đăng ký học phần. ${pad}`
        : page === 13
          ? `Bước 13: Nhấn nút Gửi đăng ký để lưu kết quả. ${pad}`
          : page === 14
            ? `Bước 14: Kiểm tra trạng thái đã đăng ký thành công tại Danh sách lớp đã đăng ký. ${pad}`
            : `Bước ${page}: Tiếp tục thao tác ở trang ${page}. ${pad}`;
    return { id: `p14-${page}`, page, text };
  });
  await seedDocument({
    docId: "doc-proc-14-tail",
    revId: "rev-proc-14-tail",
    title: "Hướng dẫn quy trình đăng ký học phần 14 trang",
    chunks: chunks14,
  });

  await withMockProvider(
    [
      {
        status: "answered",
        claims: [
          {
            text: "Đăng nhập myDTU chọn Đăng ký học phần và kiểm tra trạng thái đã đăng ký thành công tại Danh sách lớp đã đăng ký.",
            evidence: [{ sourceId: "J1", passage: true }, { sourceId: "J14", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "bước đầu và nơi kiểm tra thành công", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported by J1 and J14" }],
      },
    ],
    async (calls, requests) => {
      const answer = await groundAnswer(
        "Quy trình đăng ký học phần gồm những bước nào và kiểm tra thành công ở đâu?",
        [],
        [
          {
            id: "S1",
            chunkId: "p14-1",
            documentId: "doc-proc-14-tail",
            revisionId: "rev-proc-14-tail",
            title: "Hướng dẫn quy trình đăng ký học phần 14 trang",
            version: 1,
            page: 1,
            pageEnd: 1,
            section: "",
            text: chunks14[0].text,
            scope: "",
            mime: "application/pdf",
            score: 0.95,
          },
        ],
      );
      assert.equal(calls(), 2);
      assert.equal(answer.status, "answered");
      const reqBody = JSON.parse(requests()[0]) as { messages: { role: string; content: string }[] };
      const payload = JSON.parse(reqBody.messages.findLast((m) => m.role === "user")!.content) as {
        EVIDENCE: { id: string; page: number }[];
      };
      const sentIds = payload.EVIDENCE.map((item) => item.id);
      assert.ok(sentIds.includes("J1"), `expected J1 entry page, got ${sentIds.join(",")}`);
      assert.ok(sentIds.some((id) => /^K\d/.test(id)), `expected K* gap page preserved, got ${sentIds.join(",")}`);
      assert.ok(sentIds.includes("J13"), `expected J13 tail page preserved, got ${sentIds.join(",")}`);
      assert.ok(sentIds.includes("J14"), `expected J14 completion page preserved, got ${sentIds.join(",")}`);
    },
  );

  // Part B: Direct J1..J10 + K11..K12 + J13..J14 (and 42-page J1..J10 + K13..K14 + J41..J42) window protection
  const makePage = (id: string, page: number, text: string): Evidence => ({
    id,
    chunkId: `virt-${id}`,
    documentId: "doc-virt-42",
    revisionId: "rev-virt-42",
    title: "Hướng dẫn quy trình 42 trang",
    version: 1,
    page,
    pageEnd: page,
    section: "",
    text: `${text} ${pad}`,
    scope: "",
    mime: "application/pdf",
    score: 0.9,
  });
  const directPool: Evidence[] = [
    ...Array.from({ length: 10 }, (_, i) =>
      makePage(`J${i + 1}`, i + 1, i === 0 ? "Bước 1: Mở menu Học tập -> Đăng ký." : `Bước ${i + 1}: Thao tác trung gian.`),
    ),
    makePage("K11", 11, "Bước 11: Nhấn nút Xác nhận gửi."),
    makePage("K12", 12, "Bước 12: Hệ thống xử lý yêu cầu."),
    makePage("J13", 41, "Phụ lục 1: Trường hợp ngoại lệ nộp hồ sơ bổ sung."),
    makePage("J14", 42, "Kiểm tra trạng thái đã đăng ký thành công tại Danh sách đã nộp."),
  ];

  await withMockProvider(
    [
      {
        status: "answered",
        claims: [
          {
            text: "Mở menu Học tập -> Đăng ký, nhấn Xác nhận gửi và kiểm tra trạng thái đã đăng ký thành công tại Danh sách đã nộp.",
            evidence: [
              { sourceId: "J1", passage: true },
              { sourceId: "K11", passage: true },
              { sourceId: "J14", passage: true },
            ],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "đầy đủ các bước và kiểm tra thành công", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported by J1, K11, J14" }],
      },
    ],
    async (calls, requests) => {
      const answer = await groundAnswer(
        "Quy trình đăng ký và kiểm tra thành công như thế nào?",
        [],
        directPool,
      );
      assert.equal(calls(), 2);
      assert.equal(answer.status, "answered");
      const reqBody = JSON.parse(requests()[0]) as { messages: { role: string; content: string }[] };
      const payload = JSON.parse(reqBody.messages.findLast((m) => m.role === "user")!.content) as {
        EVIDENCE: { id: string; page: number }[];
      };
      const sentIds = payload.EVIDENCE.map((item) => item.id);
      for (const expectedId of ["J1", "K11", "K12", "J13", "J14"]) {
        assert.ok(sentIds.includes(expectedId), `expected ${expectedId} preserved in EVIDENCE, got ${sentIds.join(",")}`);
      }
    },
  );
});
