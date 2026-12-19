// Black-box acceptance and regression tests for R1 (first-turn conciseness) and R2/R3 (URL verification, illustrative gate, retry, overview caveats).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Turn } from "../rag/dialogue";
import type { Evidence } from "../rag/retrieve";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-conciseness-url-test-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const answerMod = await import("../rag/answer");
const {
  answerQuestion,
  buildVerificationPayload,
  draftSchema,
  draftValidationIssues,
  groundAnswer,
  validateDraft,
} = answerMod;
const { resetProviderHealthForTests } = await import("../rag/model");
const { normalize } = await import("../rag/parser");

const connection = db();

const makeEvidence = (overrides: Partial<Evidence> = {}): Evidence => ({
  id: "S1",
  chunkId: "chunk-1",
  documentId: "doc-1",
  revisionId: "rev-1",
  title: "Hướng dẫn đăng ký học phần myDTU",
  version: 1,
  page: 1,
  pageEnd: 1,
  section: "Đăng ký học phần",
  text: "Bước 1: Đăng nhập cổng myDTU, chọn Học tập -> Đăng ký môn học.",
  scope: "Sinh viên DTU",
  score: 0.9,
  ...overrides,
});

async function seedPublishedDoc(opts: {
  id: string;
  title: string;
  pages: { page: number; section?: string; text: string }[];
}) {
  await connection
    .prepare(
      "INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(opts.id, opts.title, "Học vụ", "upload", "Sinh viên DTU", `${opts.id}-rev`, "2026-01-01", "2026-01-01");
  await connection
    .prepare(
      "INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      `${opts.id}-rev`,
      opts.id,
      1,
      `sha-${opts.id}`,
      "doc.pdf",
      "application/pdf",
      opts.title,
      "Sinh viên DTU",
      `https://files01.duytan.edu.vn/${opts.id}.pdf`,
      "published",
      "2026-01-01",
      "2026-01-01",
      "2099-12-31",
    );
  for (const p of opts.pages) {
    const chunkId = `${opts.id}-p${p.page}`;
    const norm = normalize(`${opts.title}\n${p.section ?? ""}\n${p.text}`);
    await connection
      .prepare(
        "INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(chunkId, `${opts.id}-rev`, opts.id, p.page, p.page, p.section ?? "", p.text, norm, "{}");
    await connection.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, norm);
  }
}

type CapturedCall = {
  systemPrompt: string;
  body: Record<string, unknown>;
};

async function withMockLlm(
  responder: (call: CapturedCall, index: number) => unknown,
  run: (calls: () => CapturedCall[]) => Promise<void>,
) {
  const captured: CapturedCall[] = [];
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
    const idx = captured.length;
    const call: CapturedCall = { systemPrompt, body };
    captured.push(call);
    const out = responder(call, idx);
    if (out === null) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "fixture unavailable" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "r1-r2-test",
        object: "chat.completion",
        created: 1,
        model: "r1-r2-model",
        choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Missing test port");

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
  process.env.SAVEGATE_API_KEY = "test-key";
  process.env.SAVEGATE_MODEL = "test-model";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  delete process.env.SAVEGATE_FAST_MODEL;
  delete process.env.SAVEGATE_FALLBACK_MODELS;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.XKIRO_API_KEY;
  delete process.env.LLM_HARD_MODEL;
  resetProviderHealthForTests();

  try {
    await run(() => captured);
  } finally {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    resetProviderHealthForTests();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test.after(async () => {
  await connection.close();
  rmSync(tempDir, { recursive: true, force: true });
});

// ============================================================================
// R1: First-Turn Conciseness vs Follow-Up / Explicit Detail / New Topic Turn 2
// ============================================================================

test("R1: first-turn conciseness sets concise policy, verificationInput.firstTurnConcise, and non-appendix priority while follow-ups/explicit-detail allow full scope", async () => {
  // Build 18 procedural chunks so maxChunks=16 drops low-priority chunks and tests tailCueRe non-priority on concise turn 1.
  const corePages = Array.from({ length: 14 }, (_, i) =>
    makeEvidence({
      id: `S${i + 1}`,
      chunkId: `reg-p${i + 1}`,
      documentId: "reg-doc",
      revisionId: "reg-rev",
      page: i + 1,
      pageEnd: i + 1,
      section: i === 13 ? "Kết quả" : `Bước ${i + 1}`,
      text:
        i === 13
          ? "Màn hình Kết quả hiển thị danh sách lớp học phần đã đăng ký thành công."
          : `Bước ${i + 1}: Thực hiện thao tác đăng ký học phần trên cổng myDTU.`,
      score: 0.9 - i * 0.01,
    }),
  );
  const appendixTail = Array.from({ length: 4 }, (_, i) =>
    makeEvidence({
      id: `S${15 + i}`,
      chunkId: `reg-p${15 + i}`,
      documentId: "reg-doc",
      revisionId: "reg-rev",
      page: 15 + i,
      pageEnd: 15 + i,
      section: "Lưu ý phụ lục",
      text: `Phụ lục lưu ý (*): Ngoại lệ cảnh báo ứng dụng bên thứ ba giữ chỗ, email giả mạo hotrodaotao@duytan.edu.vn, lịch rút học phần W/R và điều kiện tiên quyết mục ${i + 1}.`,
      score: 0.6 - i * 0.01,
    }),
  );
  const pool = [...corePages, ...appendixTail];

  // 1. Concise first turn (isFollowUp: false, short question)
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Core registration steps", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    return {
      status: "answered",
      claims: [
        {
          text: "Đăng nhập myDTU, chọn lớp học phần, nhấn Đăng ký và kiểm tra màn hình Kết quả.",
          evidence: [
            { sourceId: "S1", passage: true },
            { sourceId: "S14", passage: true },
          ],
        },
      ],
      followUp: "",
    };
  }, async (calls) => {
    const res = await groundAnswer("Cách đăng ký học phần?", [], pool, { isFollowUp: false });
    assert.equal(res.status, "answered");
    const draftCall = calls().find((c) => Boolean(c.body.EVIDENCE));
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(draftCall, "expected draft call");
    assert.ok(verifyCall, "expected verifier call");

    const policy = String(draftCall.body.clarificationPolicy ?? "");
    assert.match(policy, /<=\s*4\b/);
    assert.equal(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode, true);
    assert.match(verifyCall.systemPrompt, /firstTurnConcise|core/i);

    // Core early steps should not be displaced behind middle appendix/warning tailCueRe chunks on concise turn 1.
    const selectedIds = (draftCall.body.EVIDENCE as { id: string }[]).map((e) => e.id);
    assert.ok(selectedIds.includes("S1") && selectedIds.includes("S2"), "core steps must stay prioritized");
    assert.ok(selectedIds.includes("S14"), "result list check page must remain available");
    const selectedTailCount = selectedIds.filter((id) => ["S15", "S16", "S17", "S18"].includes(id)).length;
    assert.ok(selectedTailCount < 4, "secondary warning/appendix chunks must not crowd out core steps");
  });

  // 2. Follow-up turn (isFollowUp: true) -> full detail policy, firstTurnConcise = false
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Warnings and exceptions", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    const ev = (call.body.EVIDENCE as { id: string }[]) ?? [];
    const tail = ev.find((e) => Number(e.id.slice(1)) >= 15) ?? ev[0];
    return {
      status: "answered",
      claims: [{ text: "Lưu ý không dùng app bên thứ ba giữ chỗ và xem lịch W/R.", evidence: [{ sourceId: tail.id, passage: true }] }],
      followUp: "",
    };
  }, async (calls) => {
    const history: Turn[] = [
      { role: "user", content: "Cách đăng ký học phần?" },
      { role: "assistant", status: "answered", content: "Đăng nhập myDTU để đăng ký.", citations: [] },
    ];
    const res = await groundAnswer("Còn lưu ý nào khác không?", history, pool, { isFollowUp: true });
    assert.equal(res.status, "answered");
    const draftCall = calls().find((c) => Boolean(c.body.EVIDENCE));
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(draftCall && verifyCall);
    const policy = String(draftCall.body.clarificationPolicy ?? "");
    assert.match(policy, /<=\s*(?:6[–-]8|8)\b/);
    assert.equal(Boolean(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode), false);
  });

  // 3. Explicit detail request on turn 1 -> firstTurnConcise = false
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Detailed warnings and W/R schedule", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    const ev = (call.body.EVIDENCE as { id: string }[]) ?? [];
    const tail = ev.find((e) => Number(e.id.slice(1)) >= 15) ?? ev[0];
    return {
      status: "answered",
      claims: [{ text: "Lưu ý không dùng ứng dụng bên thứ ba và theo dõi lịch rút W/R.", evidence: [{ sourceId: tail.id, passage: true }] }],
      followUp: "",
    };
  }, async (calls) => {
    const res = await groundAnswer(
      "Đăng ký học phần cần lưu ý những cảnh báo, ngoại lệ W/R và điều kiện tiên quyết chi tiết gì?",
      [],
      pool,
      { isFollowUp: false },
    );
    assert.equal(res.status, "answered");
    const draftCall = calls().find((c) => Boolean(c.body.EVIDENCE));
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(draftCall && verifyCall);
    assert.match(String(draftCall.body.clarificationPolicy ?? ""), /<=\s*(?:6[–-]8|8)\b/);
    assert.equal(Boolean(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode), false);
  });

  // 4. English plural detail query -> firstTurnConcise = false
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Registration warnings", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    const ev = (call.body.EVIDENCE as { id: string }[]) ?? [];
    const tail = ev.find((e) => Number(e.id.slice(1)) >= 15) ?? ev[0];
    return {
      status: "answered",
      claims: [{ text: "Avoid third-party apps and spoofed emails.", evidence: [{ sourceId: tail.id, passage: true }] }],
      followUp: "",
    };
  }, async (calls) => {
    const res = await groundAnswer("Course registration warnings?", [], pool, { isFollowUp: false });
    assert.equal(res.status, "answered");
    const draftCall = calls().find((c) => Boolean(c.body.EVIDENCE));
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(draftCall && verifyCall);
    assert.match(String(draftCall.body.clarificationPolicy ?? ""), /<=\s*(?:6[–-]8|8)\b/);
    assert.equal(Boolean(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode), false);
  });

  // 5. Academic calendar overview ("Khung kế hoạch học tập năm học 2026-2027") -> firstTurnConcise = false
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Cover multiple terms in academic calendar", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    const ev = (call.body.EVIDENCE as { id: string }[]) ?? [];
    return {
      status: "answered",
      claims: [{ text: "Khung kế hoạch học tập gồm học kỳ I, học kỳ II và học kỳ hè.", evidence: [{ sourceId: ev[0].id, passage: true }] }],
      followUp: "",
    };
  }, async (calls) => {
    const res = await groundAnswer("Khung kế hoạch học tập năm học 2026-2027", [], pool, { isFollowUp: false });
    assert.equal(res.status, "answered");
    const draftCall = calls().find((c) => Boolean(c.body.EVIDENCE));
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(draftCall && verifyCall);
    assert.match(String(draftCall.body.clarificationPolicy ?? ""), /<=\s*(?:6[–-]8|8)\b/);
    assert.equal(Boolean(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode), false);
  });
});

test("R1: brand-new topic in Turn 2 keeps firstTurnConcise=true while continuing follow-up sets isFollowUp=true", async () => {
  await seedPublishedDoc({
    id: "proc-cert",
    title: "Quy trình xin giấy xác nhận sinh viên trực tuyến",
    pages: [
      { page: 1, section: "Bước 1", text: "Sinh viên đăng nhập cổng myDTU, chọn Học vụ -> Xin giấy xác nhận sinh viên." },
      { page: 2, section: "Bước 2", text: "Điền lý do và nhận giấy tại Phòng Công tác Sinh viên hoặc trạng thái Đã duyệt." },
    ],
  });

  const historyAfterTopic1: Turn[] = [
    { role: "user", content: "Điều kiện nhận học bổng khuyến khích học tập là gì?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên đạt điểm trung bình học kỳ loại khá trở lên và rèn luyện tốt [1].",
      citations: [
        {
          id: "1",
          chunkId: "hb-p1",
          documentId: "hb-doc",
          revisionId: "hb-rev",
          title: "Quy định học bổng khuyến khích học tập",
          version: 1,
          page: 1,
          pageEnd: 1,
          section: "Điều kiện",
          scope: "Sinh viên DTU",
          quote: "Sinh viên đạt điểm trung bình học kỳ loại khá trở lên.",
        },
      ],
    },
  ];

  // Turn 2 asks a completely new topic -> planner returns relation="new" -> firstTurnConcise must be true
  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Core steps", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    if (call.body.EVIDENCE) {
      const ev = call.body.EVIDENCE as { id: string; text: string }[];
      return {
        status: "answered",
        claims: [{ text: ev[0].text, evidence: [{ sourceId: ev[0].id, passage: true }] }],
        followUp: "",
      };
    }
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "giấy xác nhận", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Quy trình xin giấy xác nhận sinh viên trực tuyến",
      searchQueries: ["xin giấy xác nhận sinh viên trực tuyến"],
    };
  }, async (calls) => {
    const res = await answerQuestion("Quy trình xin giấy xác nhận sinh viên?", historyAfterTopic1, false, AbortSignal.timeout(15000), true);
    assert.equal(res.status, "answered");
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(verifyCall, "expected verifier call on new topic in turn 2");
    assert.equal(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode, true);
  });

  // Turn 3 continues the active procedure topic -> planner returns relation="continue" -> firstTurnConcise must be false
  const historyWithProc: Turn[] = [
    ...historyAfterTopic1,
    { role: "user", content: "Quy trình xin giấy xác nhận sinh viên?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên đăng nhập cổng myDTU, chọn Học vụ -> Xin giấy xác nhận sinh viên [1].",
      citations: [
        {
          id: "1",
          chunkId: "proc-cert-p1",
          documentId: "proc-cert",
          revisionId: "proc-cert-rev",
          title: "Quy trình xin giấy xác nhận sinh viên trực tuyến",
          version: 1,
          page: 1,
          pageEnd: 1,
          section: "Bước 1",
          scope: "Sinh viên DTU",
          quote: "Sinh viên đăng nhập cổng myDTU, chọn Học vụ -> Xin giấy xác nhận sinh viên.",
        },
      ],
    },
  ];

  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Continuation detail", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    if (call.body.EVIDENCE) {
      const ev = call.body.EVIDENCE as { id: string; text: string }[];
      const p2 = ev.find((e) => e.text.includes("Phòng Công tác Sinh viên")) ?? ev[0];
      return {
        status: "answered",
        claims: [{ text: p2.text, evidence: [{ sourceId: p2.id, passage: true }] }],
        followUp: "",
      };
    }
    return {
      mode: "lookup",
      relation: "continue",
      tool: "documents",
      reply: "",
      context: { topic: "giấy xác nhận", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Nhận giấy xác nhận sinh viên ở đâu sau khi gửi yêu cầu?",
      searchQueries: ["nhận giấy xác nhận sinh viên Phòng Công tác Sinh viên"],
    };
  }, async (calls) => {
    const res = await answerQuestion("Sau đó nhận kết quả ở đâu?", historyWithProc, false, AbortSignal.timeout(15000), true);
    assert.equal(res.status, "answered");
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(verifyCall, "expected verifier call on continuing follow-up");
    assert.equal(Boolean(verifyCall.body.firstTurnConcise ?? verifyCall.body.conciseFirstTurnMode), false);
  });
});

// ============================================================================
// R2: URL/Domain Verification, Payload Hints & Illustrative Requirements Gate
// ============================================================================

test("R2: urlMatchesEvidenceSource handles trailing punctuation/slashes and http/https while rejecting lookalike suffixes and mismatched subpaths", () => {
  const directFn = (answerMod as { urlMatchesEvidenceSource?: (rawUrl: string, source: Evidence) => boolean }).urlMatchesEvidenceSource;

  const cases: {
    name: string;
    sourceText: string;
    claimUrl: string;
    directUrl?: string;
    claimText?: string;
    shouldMatch: boolean;
  }[] = [
    {
      name: "bare domain verbatim in source.text",
      sourceText: "Công bố trên myDTU và courses.duytan.edu.vn cho sinh viên.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: true,
    },
    {
      name: "bare domain with sentence-trailing period in source.text",
      sourceText: "Công bố trên myDTU và courses.duytan.edu.vn.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: true,
    },
    {
      name: "bare domain with trailing slash in source.text",
      sourceText: "Xem danh sách môn tại courses.duytan.edu.vn/ để đăng ký.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: true,
    },
    {
      name: "http scheme in source.text matched by https claimUrl",
      sourceText: "Truy cập http://courses.duytan.edu.vn để tra cứu.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: true,
    },
    {
      name: "https scheme in source.text matched by http claimUrl",
      sourceText: "Truy cập https://courses.duytan.edu.vn để tra cứu.",
      claimUrl: "http://courses.duytan.edu.vn",
      shouldMatch: true,
    },
    {
      name: "bracketed URL in claim.text matches bare domain in source.text",
      sourceText: "Xem thời khóa biểu tại courses.duytan.edu.vn.",
      claimUrl: "[https://courses.duytan.edu.vn]",
      directUrl: "https://courses.duytan.edu.vn]",
      claimText: "Truy cập [https://courses.duytan.edu.vn] để xem chi tiết.",
      shouldMatch: true,
    },
    {
      name: "single-quoted URL in claim.text matches bare domain in source.text",
      sourceText: "Xem thời khóa biểu tại courses.duytan.edu.vn.",
      claimUrl: "'https://courses.duytan.edu.vn'",
      directUrl: "https://courses.duytan.edu.vn'",
      claimText: "Truy cập 'https://courses.duytan.edu.vn' để xem chi tiết.",
      shouldMatch: true,
    },
    {
      name: "colon-suffixed subpath URL in claim.text matches subpath in source.text",
      sourceText: "Xem tài liệu tại courses.duytan.edu.vn/subpath cho sinh viên.",
      claimUrl: "https://courses.duytan.edu.vn/subpath:",
      claimText: "Xem tại https://courses.duytan.edu.vn/subpath: để biết thêm.",
      shouldMatch: true,
    },
    {
      name: "bare query URL in source.text matches https query URL",
      sourceText: "Tra cứu tại courses.duytan.edu.vn/page?id=1 trên cổng trường.",
      claimUrl: "https://courses.duytan.edu.vn/page?id=1",
      shouldMatch: true,
    },
    {
      name: "fragment URL https://courses.duytan.edu.vn#fake is rejected against bare domain",
      sourceText: "Xem tại courses.duytan.edu.vn trên cổng trường.",
      claimUrl: "https://courses.duytan.edu.vn#fake",
      shouldMatch: false,
    },
    {
      name: "email address hotrodaotao@duytan.edu.vn does not match bare https://duytan.edu.vn",
      sourceText: "Liên hệ hỗ trợ qua email hotrodaotao@duytan.edu.vn để được giải đáp.",
      claimUrl: "https://duytan.edu.vn",
      shouldMatch: false,
    },
    {
      name: "lookalike domain suffix courses.duytan.edu.vn.fake is rejected",
      sourceText: "Cảnh báo trang giả mạo courses.duytan.edu.vn.fake không phải cổng chính thức.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: false,
    },
    {
      name: "different subpath courses.duytan.edu.vn/other does not match bare domain claimUrl",
      sourceText: "Xem tài liệu tại courses.duytan.edu.vn/other trước khi đăng ký.",
      claimUrl: "https://courses.duytan.edu.vn",
      shouldMatch: false,
    },
    {
      name: "bare domain in source.text rejects invented subpath courses.duytan.edu.vn/other",
      sourceText: "Truy cập courses.duytan.edu.vn để xem thông tin.",
      claimUrl: "https://courses.duytan.edu.vn/other",
      shouldMatch: false,
    },
  ];

  for (const tc of cases) {
    const src = makeEvidence({
      id: "S1",
      url: "https://mydtu.duytan.edu.vn/",
      text: tc.sourceText,
    });
    const draft = draftSchema.parse({
      status: "answered",
      claims: [
        {
          text: tc.claimText ?? `Truy cập ${tc.claimUrl} để xem chi tiết.`,
          evidence: [{ sourceId: "S1", passage: true }],
        },
      ],
      followUp: "",
    });
    const issues = draftValidationIssues(draft, [src]);
    assert.equal(issues.length === 0, tc.shouldMatch, `${tc.name} (issues=${JSON.stringify(issues)})`);
    assert.equal(validateDraft(draft, [src]), tc.shouldMatch, tc.name);
    if (directFn) {
      assert.equal(directFn(tc.directUrl ?? tc.claimUrl, src), tc.shouldMatch, `direct urlMatchesEvidenceSource: ${tc.name}`);
    }
  }
});

test("R2: buildVerificationPayload populates verbatimTextMatchedUrls/urlSupportHints and groundAnswer accepts verbatim domain in source.text", async () => {
  const mydtuSource = makeEvidence({
    id: "S1",
    documentId: "mydtu-reg",
    revisionId: "mydtu-reg-rev",
    url: "https://mydtu.duytan.edu.vn/",
    text: "Sinh viên xem thời khóa biểu và đề cương tại courses.duytan.edu.vn trước khi đăng ký trên myDTU.",
  });
  const windows = new Map([[mydtuSource.id, mydtuSource.text]]);
  const draft = draftSchema.parse({
    status: "answered",
    claims: [
      {
        text: "Sinh viên xem thời khóa biểu tại https://courses.duytan.edu.vn trước khi đăng ký.",
        evidence: [{ sourceId: "S1", quote: mydtuSource.text }],
      },
    ],
    followUp: "",
  });

  const payload = buildVerificationPayload(
    draft,
    [mydtuSource],
    windows,
    "Giải thích rõ hơn câu trả lời vừa rồi",
    "Cách đăng ký học phần. Giải thích rõ hơn",
  ) as {
    ALL_EVIDENCE: { id: string; url?: string }[];
    claims: { citedUrls?: string[]; verbatimTextMatchedUrls?: string[]; verbatimInCitedTextUrls?: string[] }[];
    urlSupportHints?: unknown[];
  };

  assert.equal(payload.ALL_EVIDENCE[0].url, "https://mydtu.duytan.edu.vn/");
  assert.deepEqual(payload.claims[0].citedUrls, ["https://courses.duytan.edu.vn/"]);
  const claimMatched = payload.claims[0].verbatimTextMatchedUrls ?? payload.claims[0].verbatimInCitedTextUrls ?? [];
  const hasHint =
    claimMatched.some((u) => u.includes("courses.duytan.edu.vn")) ||
    JSON.stringify(payload.urlSupportHints ?? []).includes("courses.duytan.edu.vn");
  assert.equal(hasHint, true, `expected verbatimTextMatchedUrls or urlSupportHints in payload: ${JSON.stringify(payload)}`);

  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Explain course schedule lookup portal", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Verbatim domain courses.duytan.edu.vn appears in S1 text." }],
      };
    }
    return draft;
  }, async (calls) => {
    const answer = await groundAnswer("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.", [], [mydtuSource]);
    assert.equal(answer.status, "answered");
    assert.equal(answer.citations.length, 1);
    const verifyCall = calls().find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(verifyCall);
    assert.match(verifyCall.systemPrompt, /BOTH the cited link \(url\) and the cited passage \(citedExcerpts\)/i);
    assert.match(verifyCall.systemPrompt, /citedSourceIds/i);
    assert.match(verifyCall.systemPrompt, /verbatim|nguyên văn|courses\.duytan\.edu\.vn/i);
  });
});

test("R2: illustrative follow-up passes when verifier returns complete=true and requirements=[]", async () => {
  const src = makeEvidence({
    id: "S1",
    text: "Sinh viên có điểm trung bình tích lũy từ 2,00 trở lên được đăng ký Khóa luận tốt nghiệp.",
  });
  const history: Turn[] = [
    { role: "user", content: "Điều kiện làm khóa luận tốt nghiệp?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên cần đạt GPA tích lũy từ 2,00 trở lên [1].",
      citations: [
        {
          id: "1",
          chunkId: src.chunkId,
          documentId: src.documentId,
          revisionId: src.revisionId,
          title: src.title,
          version: 1,
          page: 1,
          pageEnd: 1,
          section: src.section,
          scope: src.scope,
          quote: src.text,
        },
      ],
    },
  ];

  await withMockLlm((call) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [],
        checks: [{ index: 0, supported: true, reason: "Hypothetical example applies the 2.00 rule accurately." }],
      };
    }
    return {
      status: "answered",
      claims: [
        {
          text: "Ví dụ minh họa (giả định): Nếu sinh viên đạt GPA tích lũy 2,15 (>= 2,00) thì đủ điều kiện đăng ký Khóa luận tốt nghiệp.",
          evidence: [{ sourceId: "S1", passage: true }],
        },
      ],
      followUp: "",
    };
  }, async () => {
    const answer = await groundAnswer(
      "Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.",
      history,
      [src],
    );
    assert.equal(answer.status, "answered");
    assert.equal(answer.citations.length, 1);
    assert.match(answer.content, /Ví dụ minh họa/);
  });
});

// ============================================================================
// R3: Gated Attempt-1 Partial/Insufficient Retry & General Overview Caveats
// ============================================================================

test("R3: attempt-1 partial/insufficient retries on multi-chunk non-strict-fact without LLM_HARD_MODEL, while 1-chunk strict-fact keeps calls() === 1", async () => {
  const s1 = makeEvidence({ id: "S1", chunkId: "c1", page: 1, text: "Quy định học bổng: Sinh viên đạt loại Giỏi trở lên." });
  const s2 = makeEvidence({ id: "S2", chunkId: "c2", page: 2, text: "Mức học bổng khuyến khích xét theo học kỳ và điểm rèn luyện Tốt." });

  // Multi-chunk non-strict-fact -> retries without LLM_HARD_MODEL
  await withMockLlm((call, idx) => {
    if (call.body.ALL_EVIDENCE) {
      return {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Explain scholarship conditions", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Supported." }],
      };
    }
    if (idx === 0) {
      return { status: "partial", claims: [], followUp: "Chưa rõ mức xét học bổng cụ thể." };
    }
    return {
      status: "answered",
      claims: [{ text: "Sinh viên đạt học lực Giỏi trở lên và rèn luyện Tốt được xét học bổng theo học kỳ.", evidence: [{ sourceId: "S1", passage: true }, { sourceId: "S2", passage: true }] }],
      followUp: "",
    };
  }, async (calls) => {
    const res = await groundAnswer("Quy định học bổng khuyến khích học tập?", [], [s1, s2]);
    assert.equal(res.status, "answered");
    assert.equal(calls().length, 3, "expected attempt-1 partial draft -> attempt-2 repair draft -> verifier");
  });

  // Single-chunk strict-fact -> stays at calls() === 1 without LLM_HARD_MODEL
  await withMockLlm(() => ({
    status: "insufficient",
    claims: [],
    followUp: "Tài liệu chưa nêu mức tiền cụ thể.",
  }), async (calls) => {
    const res = await groundAnswer("Mức học bổng bao nhiêu tiền?", [], [s1]);
    assert.equal(res.status, "insufficient");
    assert.equal(calls().length, 1);
  });
});

test("R3: broadOverviewOrProcedureQuery allows secondary caveat on general topic/overview queries while still rejecting asksSpecificDetail", () => {
  const src = makeEvidence({
    id: "S1",
    text: "Sinh viên đạt học lực Khá, Giỏi, Xuất sắc được xét học bổng khuyến khích học tập; liên hệ Phòng CTSV khi mất thẻ sinh viên để cấp lại.",
  });
  const draftWithCaveat = draftSchema.parse({
    status: "answered",
    claims: [
      {
        text: "Sinh viên đủ điều kiện học lực và rèn luyện sẽ được xét học bổng hoặc hỗ trợ cấp lại thẻ tại Phòng CTSV.",
        evidence: [{ sourceId: "S1", quote: src.text }],
      },
      {
        text: "Tài liệu hiện có chưa nêu chi tiết lệ phí riêng hoặc mốc thời gian cập nhật từng khoa.",
        evidence: [{ sourceId: "S1", quote: src.text }],
      },
    ],
    followUp: "",
  });

  for (const generalQuestion of [
    "Học bổng khuyến khích học tập?",
    "Thẻ sinh viên bị mất?",
    "Đăng ký học phần cần lưu ý gì?",
  ]) {
    assert.deepEqual(
      draftValidationIssues(draftWithCaveat, [src], generalQuestion),
      [],
      `general query should allow secondary caveat: ${generalQuestion}`,
    );
  }

  for (const specificQuestion of [
    "Học bổng khuyến khích học tập mức bao nhiêu?",
    "Cấp lại thẻ sinh viên mất lệ phí bao nhiêu?",
    "Nộp hồ sơ cấp lại thẻ sinh viên ở đâu?",
  ]) {
    assert.deepEqual(
      draftValidationIssues(draftWithCaveat, [src], specificQuestion),
      ["claim_1:unresolved_source_gap"],
      `asksSpecificDetail must still reject unresolved source gap: ${specificQuestion}`,
    );
  }
});
