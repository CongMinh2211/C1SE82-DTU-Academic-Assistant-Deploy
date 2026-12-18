// Black-box acceptance tests for R1 (Citation-Passage & DTU URL Binding) and R4a (Admin Failure Diagnosis).
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tempDir = await mkdtemp(path.join(tmpdir(), "dtu-acceptance-r1-r4a-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const {
  buildVerificationPayload,
  draftSchema,
  draftValidationIssues,
  groundAnswer,
  validateDraft,
} = await import("../rag/answer");
const { resetProviderHealthForTests } = await import("../rag/model");
const { adminAuditPage, reviewAnswer } = await import("../admin-audit");
const {
  buildFailureDiagnosis,
  diagnoseAnswer,
  parseTraceReasonMarkers,
  traceWithDiagnostic,
} = await import("../answer-diagnostic");
const {
  qualitySnapshot,
  recordRetrievalDiagnostics,
  timeChatStage,
  withChatTiming,
} = await import("../rag/chat-timing");
const { failureCauseLabels } = await import("../../FE/lib/chat-quality");
import type { Evidence } from "../rag/retrieve";

const connection = db();

const makeEvidence = (overrides: Partial<Evidence> = {}): Evidence => ({
  id: "S1",
  chunkId: "chunk-1",
  documentId: "doc-1",
  revisionId: "rev-1",
  title: "Quy định học vụ DTU",
  version: 1,
  page: 1,
  pageEnd: 1,
  section: "Mục 1",
  text: "Sinh viên theo dõi thông báo học vụ tại trường Đại học Duy Tân.",
  scope: "Sinh viên DTU",
  score: 0.9,
  ...overrides,
});

// ============================================================================
// R1: Strict Citation-Passage & DTU URL Binding
// ============================================================================

test("R1 acceptance: draftValidationIssues enforces strict same-doc/revision DTU URL binding across table cases", () => {
  const doc1Rev1P1 = makeEvidence({
    id: "S1",
    chunkId: "d1-r1-p1",
    documentId: "doc-1",
    revisionId: "rev-1",
    page: 1,
    url: "https://files01.duytan.edu.vn/doc1-v1.pdf",
    text: "Hướng dẫn đăng ký học phần theo quy định hiện hành.",
  });
  const doc1Rev1P2 = makeEvidence({
    id: "S2",
    chunkId: "d1-r1-p2",
    documentId: "doc-1",
    revisionId: "rev-1",
    page: 2,
    url: "https://files01.duytan.edu.vn/doc1-v1.pdf",
    text: "Biểu mẫu trực tuyến mở tại http://portal.duytan.edu.vn/bieu-mau và truy cập sakai.duytan.edu.vn để nộp bài.",
  });
  const doc1Rev2P1 = makeEvidence({
    id: "S3",
    chunkId: "d1-r2-p1",
    documentId: "doc-1",
    revisionId: "rev-2",
    page: 1,
    url: "https://files01.duytan.edu.vn/doc1-v2.pdf",
    text: "Phiên bản mới dùng cổng https://mydtu.duytan.edu.vn/v2.",
  });
  const doc2Rev9 = makeEvidence({
    id: "S4",
    chunkId: "d2-r9-p1",
    documentId: "doc-2",
    revisionId: "rev-9",
    page: 1,
    url: "https://khaothi.duytan.edu.vn/lich-thi",
    text: "Xem lịch thi tại https://khaothi.duytan.edu.vn/lich-thi.",
  });
  const web1 = makeEvidence({
    id: "W1",
    chunkId: "web:1",
    documentId: "web",
    revisionId: "web",
    url: "https://duytan.edu.vn/tin-tuc-1",
    text: "Tin tức tuyển sinh 1.",
  });
  const web2 = makeEvidence({
    id: "W2",
    chunkId: "web:2",
    documentId: "web",
    revisionId: "web",
    url: "https://duytan.edu.vn/tin-tuc-2",
    text: "Tin tức tuyển sinh 2.",
  });
  const curated1 = makeEvidence({
    id: "C1",
    chunkId: "curated:1",
    documentId: "curated",
    revisionId: "curated",
    url: "https://duytan.edu.vn/curated-a",
    text: "Nội dung tổng hợp A.",
  });
  const curated2 = makeEvidence({
    id: "C2",
    chunkId: "curated:2",
    documentId: "curated",
    revisionId: "curated",
    url: "https://duytan.edu.vn/curated-b",
    text: "Nội dung tổng hợp B.",
  });

  const pool = [doc1Rev1P1, doc1Rev1P2, doc1Rev2P1, doc2Rev9, web1, web2, curated1, curated2];

  const cases: {
    name: string;
    claimText: string;
    citedId: string;
    followUp?: string;
    status?: "answered" | "partial";
    expectedIssues: string[];
  }[] = [
    {
      name: "uncited different-doc DTU URL is rejected (no official host bypass)",
      claimText: "Tra cứu thêm tại https://khaothi.duytan.edu.vn/lich-thi để biết chi tiết.",
      citedId: "S1",
      expectedIssues: ["claim_0:url_not_in_cited_sources"],
    },
    {
      name: "same documentId but different revisionId DTU URL is rejected",
      claimText: "Đăng nhập https://mydtu.duytan.edu.vn/v2 theo bản mới.",
      citedId: "S1",
      expectedIssues: ["claim_0:url_not_in_cited_sources"],
    },
    {
      name: "same documentId and same revisionId embedded http URL canonicalizes to https and passes",
      claimText: "Nộp biểu mẫu tại https://portal.duytan.edu.vn/bieu-mau.",
      citedId: "S1",
      expectedIssues: [],
    },
    {
      name: "same documentId and same revisionId bare domain verbatim allows https URL",
      claimText: "Truy cập https://sakai.duytan.edu.vn để nộp bài.",
      citedId: "S1",
      expectedIssues: [],
    },
    {
      name: "synthetic web revisionId cannot cross-share URLs between W1 and W2",
      claimText: "Đọc bài tại https://duytan.edu.vn/tin-tuc-2.",
      citedId: "W1",
      expectedIssues: ["claim_0:url_not_in_cited_sources"],
    },
    {
      name: "synthetic curated revisionId cannot cross-share URLs between C1 and C2",
      claimText: "Xem thêm tại https://duytan.edu.vn/curated-b.",
      citedId: "C1",
      expectedIssues: ["claim_0:url_not_in_cited_sources"],
    },
    {
      name: "answered followUp with uncited different-doc DTU URL is rejected",
      claimText: "Sinh viên thực hiện theo hướng dẫn học vụ.",
      citedId: "S1",
      followUp: "Xem thêm tại https://khaothi.duytan.edu.vn/lich-thi.",
      expectedIssues: ["followUp_url_not_in_cited_sources"],
    },
    {
      name: "answered followUp with same-doc/revision source URL is allowed",
      claimText: "Sinh viên thực hiện theo hướng dẫn học vụ.",
      citedId: "S1",
      followUp: "Tải biểu mẫu tại https://portal.duytan.edu.vn/bieu-mau.",
      expectedIssues: [],
    },
    {
      name: "partial status with URL in followUp is rejected",
      claimText: "Sinh viên thực hiện theo hướng dẫn học vụ.",
      citedId: "S1",
      status: "partial",
      followUp: "Xem thêm tại https://files01.duytan.edu.vn/doc1-v1.pdf.",
      expectedIssues: ["partial_without_safe_gap"],
    },
  ];

  for (const tc of cases) {
    const draft = draftSchema.parse({
      status: tc.status ?? "answered",
      claims: [{ text: tc.claimText, evidence: [{ sourceId: tc.citedId, passage: true }] }],
      followUp: tc.followUp ?? "",
    });
    assert.deepEqual(draftValidationIssues(draft, pool), tc.expectedIssues, tc.name);
    assert.equal(validateDraft(draft, pool), tc.expectedIssues.length === 0, tc.name);
  }
});

test("R1 acceptance: passage-level automatic-effect check rejects claims unsupported by their cited excerpt", () => {
  const s1 = makeEvidence({
    id: "S1",
    documentId: "doc-1",
    revisionId: "rev-1",
    text: "Sinh viên nhấn Nộp đơn để hoàn tất yêu cầu.",
  });
  const s2 = makeEvidence({
    id: "S2",
    chunkId: "chunk-2",
    documentId: "doc-1",
    revisionId: "rev-1",
    page: 2,
    text: "Hệ thống tự động gửi email xác nhận sau khi duyệt.",
  });

  const unsupported = draftSchema.parse({
    status: "answered",
    claims: [
      {
        text: "Sau khi nhấn Nộp đơn, hệ thống tự động gửi email xác nhận.",
        evidence: [{ sourceId: "S1", passage: true }],
      },
    ],
    followUp: "",
  });
  assert.deepEqual(draftValidationIssues(unsupported, [s1, s2]), [
    "claim_0:automatic_effect_not_in_cited_passage",
  ]);

  const supported = draftSchema.parse({
    status: "answered",
    claims: [
      {
        text: "Sau khi nhấn Nộp đơn, hệ thống tự động gửi email xác nhận.",
        evidence: [
          { sourceId: "S1", passage: true },
          { sourceId: "S2", passage: true },
        ],
      },
    ],
    followUp: "",
  });
  assert.deepEqual(draftValidationIssues(supported, [s1, s2]), []);
});

test("R1 acceptance: buildVerificationPayload surfaces citedUrls and scoped urls only when URLs are claimed", () => {
  const cited = makeEvidence({
    id: "S1",
    documentId: "doc-1",
    revisionId: "rev-1",
    url: "https://mydtu.duytan.edu.vn/dang-ky",
    text: "Đăng ký tại https://mydtu.duytan.edu.vn/dang-ky trước hạn chót.",
  });
  const sameDocUncited = makeEvidence({
    id: "S2",
    chunkId: "chunk-2",
    documentId: "doc-1",
    revisionId: "rev-1",
    page: 2,
    url: "https://files01.duytan.edu.vn/guide.pdf",
    text: "Hướng dẫn chi tiết ở trang 2.",
  });
  const otherDocUncited = makeEvidence({
    id: "S3",
    chunkId: "chunk-3",
    documentId: "doc-2",
    revisionId: "rev-2",
    url: "https://other.duytan.edu.vn/khac",
    text: "Tài liệu khác không liên quan.",
  });
  const webUncited = makeEvidence({
    id: "W1",
    chunkId: "web:1",
    documentId: "web",
    revisionId: "web",
    url: "https://duytan.edu.vn/news",
    text: "Trang tin tức chung.",
  });
  const windows = new Map([
    [cited.id, cited.text],
    [sameDocUncited.id, sameDocUncited.text],
    [otherDocUncited.id, otherDocUncited.text],
    [webUncited.id, webUncited.text],
  ]);

  const noUrlPayload = buildVerificationPayload(
    {
      status: "answered",
      claims: [{ text: "Sinh viên cần đăng ký trước hạn chót.", evidence: [{ sourceId: "S1", passage: true }] }],
      followUp: "",
    },
    [cited, sameDocUncited, otherDocUncited],
    windows,
    "Đăng ký khi nào?",
    "Đăng ký khi nào?",
  );
  for (const ev of noUrlPayload.ALL_EVIDENCE) {
    assert.equal("url" in ev, false, `non-web source ${ev.id} should omit url when no URL is claimed`);
  }
  assert.equal("citedUrls" in noUrlPayload.claims[0], false);

  const urlPayload = buildVerificationPayload(
    {
      status: "answered",
      claims: [
        {
          text: "Sinh viên đăng ký tại (http://mydtu.duytan.edu.vn/dang-ky).",
          evidence: [{ sourceId: "S1", passage: true }],
        },
        {
          text: "Không có đường dẫn trong ý này.",
          evidence: [{ sourceId: "S1", passage: true }],
        },
      ],
      followUp: "",
    },
    [cited, sameDocUncited, otherDocUncited, webUncited],
    windows,
    "Đăng ký ở đâu?",
    "Đăng ký ở đâu?",
  );

  const byId = new Map(urlPayload.ALL_EVIDENCE.map((item) => [item.id, item]));
  assert.equal(byId.get("S1")?.url, "https://mydtu.duytan.edu.vn/dang-ky");
  assert.equal(byId.get("S2")?.url, "https://files01.duytan.edu.vn/guide.pdf");
  assert.equal("url" in (byId.get("S3") ?? {}), false);
  assert.deepEqual((urlPayload.claims[0] as { citedUrls?: string[] }).citedUrls, [
    "https://mydtu.duytan.edu.vn/dang-ky",
  ]);
  assert.equal("citedUrls" in urlPayload.claims[1], false);
});

test("R1 acceptance: groundAnswer blocks cross-doc DTU URL donation, enforces link+passage verification, and supports repair", async () => {
  const docA1 = makeEvidence({
    id: "S1",
    chunkId: "docA-p1",
    documentId: "doc-A",
    revisionId: "rev-A",
    page: 1,
    url: "https://files01.duytan.edu.vn/hoc-bong.pdf",
    text: "Chính sách học bổng khuyến khích học tập áp dụng cho sinh viên đạt điểm giỏi.",
  });
  const docA2 = makeEvidence({
    id: "S2",
    chunkId: "docA-p2",
    documentId: "doc-A",
    revisionId: "rev-A",
    page: 2,
    url: "https://files01.duytan.edu.vn/hoc-bong.pdf",
    text: "Cổng nộp hồ sơ học bổng trực tuyến: https://sinhvien.duytan.edu.vn/hoc-bong.",
  });
  const docB = makeEvidence({
    id: "S3",
    chunkId: "docB-p1",
    documentId: "doc-B",
    revisionId: "rev-B",
    page: 1,
    url: "https://tuyensinh.duytan.edu.vn/lien-he-khac",
    text: "Thông tin tuyển sinh tại https://tuyensinh.duytan.edu.vn/lien-he-khac.",
  });

  const captured: { systemPrompt: string; body: Record<string, unknown> }[] = [];
  let queue: unknown[] = [];

  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const parsed = JSON.parse(raw);
    const messages = parsed.messages as { role: string; content: string | { text: string }[] }[];
    const systemMsg = messages.find((m) => m.role === "system");
    const userMsg = messages.findLast((m) => m.role === "user");
    const systemPrompt = typeof systemMsg?.content === "string" ? systemMsg.content : "";
    const userText = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(userText);
    } catch {
      /* ignore non-json prompt */
    }
    captured.push({ systemPrompt, body });
    const next = queue.shift() ?? null;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "r1-accept",
        object: "chat.completion",
        created: 1,
        model: "r1-accept-model",
        choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(next) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Missing mock server port");

  const envKeys = [
    "AI_PRIMARY_PROVIDER",
    "AI_DISABLE_GATEWAY_FALLBACK",
    "SAVEGATE_BASE_URL",
    "SAVEGATE_API_KEY",
    "SAVEGATE_MODEL",
    "SAVEGATE_FAST_MODEL",
    "SAVEGATE_FALLBACK_MODELS",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "XKIRO_API_KEY",
    "LLM_HARD_MODEL",
  ] as const;
  const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

  process.env.AI_PRIMARY_PROVIDER = "savegate";
  process.env.AI_DISABLE_GATEWAY_FALLBACK = "false";
  process.env.SAVEGATE_API_KEY = "r1-accept-key";
  process.env.SAVEGATE_MODEL = "r1-accept-model";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  delete process.env.SAVEGATE_FAST_MODEL;
  delete process.env.SAVEGATE_FALLBACK_MODELS;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.XKIRO_API_KEY;
  delete process.env.LLM_HARD_MODEL;

  try {
    // 1. Draft cites S1 but uses S3's unrelated DTU URL across both attempts -> rejected with invalid_evidence
    resetProviderHealthForTests();
    captured.length = 0;
    queue = [
      {
        status: "answered",
        claims: [
          {
            text: "Xem học bổng tại https://tuyensinh.duytan.edu.vn/lien-he-khac.",
            evidence: [{ sourceId: "S1", quote: docA1.text }],
          },
        ],
        followUp: "",
      },
      {
        status: "answered",
        claims: [
          {
            text: "Xem học bổng tại https://tuyensinh.duytan.edu.vn/lien-he-khac.",
            evidence: [{ sourceId: "S1", quote: docA1.text }],
          },
        ],
        followUp: "",
      },
    ];
    const rejectedUrl = await groundAnswer("Chính sách học bổng khuyến khích học tập gồm những gì?", [], [docA1, docB]);
    assert.equal(rejectedUrl.status, "insufficient");
    assert.equal(rejectedUrl.reason, "invalid_evidence");
    assert.ok(rejectedUrl.validationErrors?.includes("claim_0:url_not_in_cited_sources"));
    assert.deepEqual(rejectedUrl.citations, []);
    assert.doesNotMatch(rejectedUrl.content, /tuyensinh\.duytan\.edu\.vn/);

    // 2. Draft cites S1 (3 refs) + same-doc/rev S2 URL -> clean() attaches S2 as 4th ref, verifier enforces both link & passage
    resetProviderHealthForTests();
    captured.length = 0;
    queue = [
      {
        status: "answered",
        claims: [
          {
            text: "Sinh viên đạt điểm giỏi nộp hồ sơ tại https://sinhvien.duytan.edu.vn/hoc-bong.",
            evidence: [
              { sourceId: "S1", quote: docA1.text },
              { sourceId: "S1", passage: true },
              { sourceId: "S1", quote: "sinh viên đạt điểm giỏi." },
            ],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "nêu điều kiện và cổng nộp học bổng", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Link and passage both support claim." }],
      },
    ];
    const accepted = await groundAnswer("Chính sách học bổng khuyến khích học tập gồm những gì?", [], [docA1, docA2, docB]);
    assert.equal(accepted.status, "answered");
    assert.ok(accepted.citations.some((c) => c.chunkId === "docA-p2"));
    const verifyCall = captured.find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(verifyCall, "expected verifier request");
    assert.match(verifyCall.systemPrompt, /BOTH the cited link \(url\) and the cited passage \(citedExcerpts\)/i);
    assert.deepEqual((verifyCall.body.claims as { citedUrls?: string[] }[])[0].citedUrls, [
      "https://sinhvien.duytan.edu.vn/hoc-bong",
    ]);

    // 3. Verifier rejects when link/passage mismatch -> repair still fails verification -> rejected with grounding_rejected
    resetProviderHealthForTests();
    captured.length = 0;
    queue = [
      {
        status: "answered",
        claims: [
          {
            text: "Nộp hồ sơ tại https://sinhvien.duytan.edu.vn/hoc-bong để nhận học bổng toàn phần.",
            evidence: [{ sourceId: "S2", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "mức học bổng", addressed: true }],
        checks: [{ index: 0, supported: false, reason: "Passage does not state full scholarship." }],
      },
      {
        status: "answered",
        claims: [
          {
            text: "Nộp hồ sơ tại https://sinhvien.duytan.edu.vn/hoc-bong để nhận học bổng toàn phần.",
            evidence: [{ sourceId: "S2", passage: true }],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "mức học bổng", addressed: true }],
        checks: [{ index: 0, supported: false, reason: "Passage does not state full scholarship." }],
      },
    ];
    const rejectedVerify = await groundAnswer("Học bổng toàn phần thế nào?", [], [docA1, docA2]);
    assert.equal(rejectedVerify.status, "insufficient");
    assert.equal(rejectedVerify.reason, "grounding_rejected");
    assert.equal(rejectedVerify.review?.complete, true);
    assert.equal(rejectedVerify.review?.checks[0]?.supported, false);
  } finally {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetProviderHealthForTests();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ============================================================================
// R4a: Admin Failure Diagnosis ("Vì sao câu này thất bại?")
// ============================================================================

test("R4a acceptance: /quan-tri/nhat-ky classifies all 4 failure causes, handles legacy fallback, and preserves timings & pages", async () => {
  await connection
    .prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES (?,?,?,?,?)")
    .run("conv-r4a-active", "stu-1", "Hội thoại kiểm thử", "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z");

  await connection
    .prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at,deleted_at) VALUES (?,?,?,?,?,?)")
    .run("conv-r4a-deleted", "stu-1", "Hội thoại đã xóa", "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z", "2026-12-11T00:00:00Z");

  await connection
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .run("doc-sakai", "Hướng dẫn nộp bài trên Sakai", "sakai", "pdf", "Sinh viên ĐH", "rev-sakai-1", "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z");

  await connection
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("rev-sakai-1", "doc-sakai", 1, "sha-sakai", "/tmp/sakai.pdf", "application/pdf", "Hướng dẫn nộp bài trên Sakai", "Sinh viên ĐH", "published", "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z");

  await connection
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("chunk-sakai-3", "rev-sakai-1", "doc-sakai", 3, 4, "Nộp bài", "Chọn Assignments để nộp bài", "chon assignments de nop bai", "{}");

  await connection
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .run("doc-unpub", "Thông báo học phí HKII 2026-2027 (nháp)", "tuition", "pdf", "HKII", null, "2026-12-10T00:00:00Z", "2026-12-10T00:00:00Z");

  await connection
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run("rev-unpub-1", "doc-unpub", 1, "sha-unpub", "/tmp/unpub.pdf", "application/pdf", "Thông báo học phí HKII 2026-2027 (nháp)", "HKII", "ready", "2026-12-10T00:00:00Z");

  await connection
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES (?,?,?,?,?,?,?,?,?)")
    .run("chunk-unpub-1", "rev-unpub-1", "doc-unpub", 1, 1, "Học phí", "Bản nháp chưa xuất bản", "ban nhap chua xuat ban", "{}");

  // Case 1: document_not_found ("không tìm được tài liệu")
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "t-r4a-not-found",
      "stu-1",
      "conv-r4a-active",
      "Học phí HKII 2026-2027 nộp khi nào?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-unpub-1", score: 0.55 }]),
      "ai-provider",
      410,
      traceWithDiagnostic("no_evidence;web:not_requested;coverage:none", {
        kind: "source_missing",
        scope: "HKII 2026-2027",
        missing: "Chưa có thông báo học phí HKII 2026-2027 được xuất bản",
      }),
      JSON.stringify({
        spans: [{ stage: "search", step: "indexed_documents", ms: 40, failed: false }],
        usage: [],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [],
          filteredReasons: { unpublished: 1 },
          unpublishedMatches: [{ title: "Thông báo học phí HKII 2026-2027 (nháp)", status: "ready" }],
          availableScopes: ["HKI 2026-2027"],
          missingScope: "HKII 2026-2027",
          outcome: "unpublished_pending",
        },
      }),
      "2026-12-10T01:00:00Z",
    );

  // Case 2: right_file_missing_pages ("tìm đúng file nhưng thiếu trang")
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "t-r4a-missing-pages",
      "stu-1",
      "conv-r4a-active",
      "Nộp bài trên Sakai xong kiểm tra thành công ở đâu?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-sakai-3", score: 0.88 }]),
      "ai-provider",
      1850,
      traceWithDiagnostic("insufficient;web:not_requested;coverage:none;validation:claim_0:unresolved_source_gap", {
        kind: "source_gap",
        missing: "Thiếu trang xác nhận đã nộp bài thành công",
      }),
      JSON.stringify({
        spans: [
          { stage: "search", step: "indexed_documents", ms: 95, failed: false },
          { stage: "search", step: "continuation_read", ms: 35, failed: false },
          { stage: "ai", step: "grounded_draft", ms: 1200, failed: false },
          { stage: "verify", step: "citation_contract", ms: 15, failed: false },
        ],
        usage: [],
        validationErrors: ["claim_0:unresolved_source_gap"],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [{ title: "Hướng dẫn nộp bài trên Sakai", page: 3, pageEnd: 4, score: 0.11 }],
          fetchedPages: [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4, 5], revisionId: "rev-sakai-1" }],
          filteredReasons: {},
          unpublishedMatches: [],
          outcome: "found_doc_missing_passage",
        },
      }),
      "2026-12-10T02:00:00Z",
    );

  // Case 3: sufficient_sources_wrong_draft ("có đủ nguồn nhưng bản nháp sai") - precedence over 'insufficient' baseReason
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "t-r4a-wrong-draft",
      "stu-1",
      "conv-r4a-active",
      "Link nộp bài trên Sakai là gì?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-sakai-3", score: 0.84 }]),
      "ai-provider",
      2400,
      traceWithDiagnostic(
        'insufficient;web:not_requested;coverage:none;review:{"attempt":2,"complete":false,"failed":[{"index":0,"reason":"URL sai; không thuộc nguồn"}]};validation:claim_0:url_not_in_cited_sources',
        { kind: "source_gap" },
      ),
      null, // Also verifies legacy fallback resolution via retrieval_json -> chunks/revisions!
      "2026-12-10T03:00:00Z",
    );

  // Case 4: model_call_error ("lỗi gọi model") - precedence even when matchedPublished > 0
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "t-r4a-model-error",
      "stu-1",
      "conv-r4a-active",
      "Quy trình nộp bài Sakai",
      "error",
      JSON.stringify([{ chunkId: "chunk-sakai-3", score: 0.91 }]),
      "ai-provider",
      8900,
      traceWithDiagnostic("provider_unavailable", { kind: "ai_unavailable" }),
      JSON.stringify({
        spans: [
          { stage: "search", step: "indexed_documents", ms: 80, failed: false },
          { stage: "ai", step: "grounded_draft", ms: 4400, failed: true, error: "503" },
          { stage: "verify", step: "grounded_answer", ms: 4300, failed: true, error: "timeout" },
        ],
        usage: [],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [{ title: "Hướng dẫn nộp bài trên Sakai", page: 3, score: 0.12 }],
          fetchedPages: [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4], revisionId: "rev-sakai-1" }],
          filteredReasons: {},
          unpublishedMatches: [],
        },
        suspectedStage: "provider",
      }),
      "2026-12-10T04:00:00Z",
    );

  // Case 5: answered trace (no failureDiagnosis) and deleted conversation trace (excluded)
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("t-r4a-answered", "stu-1", "conv-r4a-active", "Sakai là gì?", "answered", "[]", "ai-provider", 320, "grounded", null, "2026-12-10T05:00:00Z");
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("t-r4a-deleted", "stu-1", "conv-r4a-deleted", "Câu đã xóa", "error", "[]", "ai-provider", 100, "chat_timeout", null, "2026-12-10T06:00:00Z");

  const auditRes = await adminAuditPage(new URLSearchParams("view=questions&page=1"));
  assert.equal(auditRes.total, 5);
  const byId = new Map(auditRes.traces.map((t) => [t.id, t]));

  assert.equal(byId.has("t-r4a-deleted"), false);
  assert.equal(byId.get("t-r4a-answered")?.failureDiagnosis, undefined);

  const c1 = byId.get("t-r4a-not-found")?.failureDiagnosis;
  assert.equal(c1?.cause, "document_not_found");
  assert.equal(c1?.label, "không tìm được tài liệu");
  assert.equal(c1?.label, failureCauseLabels.document_not_found);
  assert.deepEqual(c1?.retrievedDocuments, []);
  assert.match(c1?.summary ?? "", /HKII 2026-2027/);
  assert.match(c1?.summary ?? "", /HKI 2026-2027/);

  const c2 = byId.get("t-r4a-missing-pages")?.failureDiagnosis;
  assert.equal(c2?.cause, "right_file_missing_pages");
  assert.equal(c2?.label, "tìm đúng file nhưng thiếu trang");
  assert.equal(c2?.label, failureCauseLabels.right_file_missing_pages);
  assert.deepEqual(c2?.retrievedDocuments, [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4], score: 0.11 }]);
  assert.deepEqual(c2?.fetchedPages, [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4, 5] }]);
  assert.equal(c2?.stageTimings.searchMs, 130);
  assert.equal(c2?.stageTimings.aiMs, 1200);
  assert.equal(c2?.stageTimings.verifyMs, 15);
  assert.equal(c2?.stageTimings.totalMs, 1850);
  assert.equal(c2?.stageTimings.steps.length, 4);

  const c3 = byId.get("t-r4a-wrong-draft")?.failureDiagnosis;
  assert.equal(c3?.cause, "sufficient_sources_wrong_draft");
  assert.equal(c3?.label, "có đủ nguồn nhưng bản nháp sai");
  assert.equal(c3?.label, failureCauseLabels.sufficient_sources_wrong_draft);
  assert.deepEqual(c3?.retrievedDocuments, [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4], score: 0.84 }]);
  assert.deepEqual(c3?.fetchedPages, [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4] }]);
  assert.match(c3?.summary ?? "", /URL sai; không thuộc nguồn/);
  assert.match(c3?.summary ?? "", /claim_0:url_not_in_cited_sources/);

  const c4 = byId.get("t-r4a-model-error")?.failureDiagnosis;
  assert.equal(c4?.cause, "model_call_error");
  assert.equal(c4?.label, "lỗi gọi model");
  assert.equal(c4?.label, failureCauseLabels.model_call_error);
  assert.equal(c4?.stageTimings.searchMs, 80);
  assert.equal(c4?.stageTimings.aiMs, 4400);
  assert.equal(c4?.stageTimings.verifyMs, 4300);
  assert.equal(c4?.stageTimings.steps[1]?.failed, true);
  assert.equal(c4?.stageTimings.steps[1]?.error, "503");
});

test("R4a acceptance: chat-timing + answer-diagnostic round-trip through traces SQLite row to adminAuditPage and reviewAnswer", async (t) => {
  t.mock.method(console, "info", () => {});

  const simulatedAnswer = {
    status: "insufficient",
    content: "Mình chưa thể trả lời vì chưa xác minh được thông tin bằng nguồn phù hợp.",
    citations: [],
    retrieval: [{ chunkId: "chunk-sakai-3", score: 0.82 }],
    reason: "invalid_evidence",
    webStatus: "not_requested",
    validationErrors: ["claim_0:url_not_in_cited_sources"],
    review: {
      attempt: 1,
      complete: false,
      checks: [{ index: 0, supported: false, reason: "Link belongs to unrelated guide" }],
    },
  };

  let persistedQuality: ReturnType<typeof qualitySnapshot> | undefined;
  await withChatTiming("req-r4a-roundtrip", async (timing) => {
    await timeChatStage("search", "indexed_documents", async () => "ok");
    await timeChatStage("ai", "grounded_draft", async () => "draft");
    await timeChatStage("verify", "citation_contract", async () => "checked");
    recordRetrievalDiagnostics({
      queryCount: 1,
      matchedPublished: [{ title: "Hướng dẫn nộp bài trên Sakai", page: 3, pageEnd: 4, score: 0.09 }],
      fetchedPages: [{ title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4, 6], revisionId: "rev-sakai-1" }],
      availableScopes: ["Sinh viên ĐH"],
    });
    timing.status = simulatedAnswer.status;
    timing.reason = simulatedAnswer.reason;
    timing.validationErrors = simulatedAnswer.validationErrors;
    timing.reviewFailed = [{ index: 0, reason: "Link belongs to unrelated guide" }];
    persistedQuality = qualitySnapshot(timing, { citations: 0, verified: false });
  });

  const diag = diagnoseAnswer(simulatedAnswer);
  assert.equal(diag?.kind, "answer_unverified");
  const rawReason = traceWithDiagnostic(
    `${simulatedAnswer.reason};web:${simulatedAnswer.webStatus};coverage:none;review:${JSON.stringify({
      attempt: 1,
      complete: false,
      failed: [{ index: 0, reason: "Link belongs to unrelated guide" }],
    })};validation:${simulatedAnswer.validationErrors.join(",")}`,
    diag,
  );
  const parsedMarkers = parseTraceReasonMarkers(rawReason);
  assert.equal(parsedMarkers.baseReason, "invalid_evidence");
  assert.deepEqual(parsedMarkers.validationErrors, ["claim_0:url_not_in_cited_sources"]);

  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "t-r4a-roundtrip",
      "stu-1",
      "conv-r4a-active",
      "Nộp bài Sakai bằng link nào?",
      simulatedAnswer.status,
      JSON.stringify(simulatedAnswer.retrieval),
      "ai-provider",
      610,
      rawReason,
      JSON.stringify(persistedQuality),
      "2026-12-10T07:00:00Z",
    );
  await connection
    .prepare("INSERT INTO messages(id,conversation_id,role,content,status,trace_id,created_at,citations_json) VALUES (?,?,?,?,?,?,?,?)")
    .run(
      "msg-r4a-roundtrip",
      "conv-r4a-active",
      "assistant",
      simulatedAnswer.content,
      simulatedAnswer.status,
      "t-r4a-roundtrip",
      "2026-12-10T07:00:00Z",
      JSON.stringify(simulatedAnswer.citations),
    );

  const page = await adminAuditPage(new URLSearchParams("view=questions&q=t-r4a-roundtrip"));
  assert.equal(page.total, 1);
  const trace = page.traces[0];
  assert.equal(trace.failureDiagnosis?.cause, "sufficient_sources_wrong_draft");
  assert.equal(trace.failureDiagnosis?.label, "có đủ nguồn nhưng bản nháp sai");
  assert.deepEqual(trace.failureDiagnosis?.fetchedPages, [
    { title: "Hướng dẫn nộp bài trên Sakai", pages: [3, 4, 6] },
  ]);
  assert.equal(trace.failureDiagnosis?.stageTimings.steps.length, 3);

  const reviewed = await reviewAnswer("t-r4a-roundtrip", "admin-1");
  assert.equal(reviewed.answer, simulatedAnswer.content);
  assert.equal(reviewed.diagnostic?.kind, "answer_unverified");

  // Also verify buildFailureDiagnosis handles pure verification gap vs rejection cleanly
  const pureGap = buildFailureDiagnosis({
    status: "insufficient",
    rawReason: 'insufficient;web:not_requested;coverage:none;review:{"attempt":1,"complete":false,"failed":[]};validation:missing_documented_result_list',
    latencyMs: 700,
    quality: {
      spans: [{ stage: "search", step: "indexed_documents", ms: 40, failed: false }],
      validationErrors: ["missing_documented_result_list"],
      retrievalDiagnostics: {
        queryCount: 1,
        matchedPublished: [{ title: "Hướng dẫn myDTU", page: 25, score: 0.1 }],
        filteredReasons: {},
        unpublishedMatches: [],
      },
    },
  });
  assert.equal(pureGap?.cause, "right_file_missing_pages");
});

test("R4a acceptance: FE /quan-tri/nhat-ky UI component renders 'Vì sao câu này thất bại?' and all diagnosis fields", async () => {
  const uiPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../FE/features/audit/history-audit.tsx",
  );
  const ui = await readFile(uiPath, "utf8");
  assert.match(ui, /Vì sao câu này thất bại\?/);
  assert.match(ui, /failureDiagnosis\.label/);
  assert.match(ui, /failureDiagnosis\.summary/);
  assert.match(ui, /failureDiagnosis\.retrievedDocuments/);
  assert.match(ui, /failureDiagnosis\.fetchedPages/);
  assert.match(ui, /failureDiagnosis\.stageTimings/);
});

test.after(async () => {
  await connection.close();
  await rm(tempDir, { recursive: true, force: true });
});
