// Black-box acceptance tests for R3 (Scope-Aware Multi-Document Handling & Multi-Turn Follow-Ups).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Turn } from "../rag/dialogue";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-acceptance-r3-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const { extractSemesters, matchesExplicitDocumentScope, describeMissingScope, formatMissingScopeReply } = await import("../rag/source-scope");
const { extractActiveContext } = await import("../rag/conversation-memory");
const { tuitionFollowUp, rewriteAcademicFollowUp } = await import("../rag/context");
const { currentTuitionScope } = await import("../rag/tuition");
const { mydtuGuideEvidence, mydtuGuideAnswer } = await import("../rag/mydtu-guide");
const { retrieve } = await import("../rag/retrieve");
const { answerQuestion, requireCompleteAnswer } = await import("../rag/answer");
const { resetProviderHealthForTests } = await import("../rag/model");
const { normalize } = await import("../rag/parser");
const { getRetrievalDiagnostics, withChatTiming } = await import("../rag/chat-timing");

const connection = db();

let plannerDrifts = false;
const capturedDraftPayloads: { resolvedQuestion: string; evidenceTitles: string[] }[] = [];

const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages as { role: string; content: string | { text: string }[] }[];
  const userMsg = messages.findLast((m) => m.role === "user");
  const content = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
  let input: {
    question?: string;
    resolvedQuestion?: string;
    EVIDENCE?: { id: string; title: string; text: string }[];
    ALL_EVIDENCE?: unknown;
    claims?: unknown[];
  } = {};
  try {
    input = JSON.parse(content);
  } catch {
    /* ignore */
  }

  let out: unknown;
  if (input.ALL_EVIDENCE) {
    out = {
      complete: true,
      followUpSafe: true,
      requirements: [{ requirement: "Answer from cited scope.", addressed: true }],
      checks: (input.claims ?? []).map((_, index) => ({ index, supported: true, reason: "Supported." })),
    };
  } else if (input.EVIDENCE) {
    capturedDraftPayloads.push({
      resolvedQuestion: input.resolvedQuestion ?? "",
      evidenceTitles: input.EVIDENCE.map((e) => e.title),
    });
    const rq = normalize(input.resolvedQuestion ?? input.question ?? "");
    const match = rq.includes("hoc ky ii")
      ? input.EVIDENCE.find((e) => normalize(`${e.title} ${e.text}`).includes("hoc ky ii"))
      : input.EVIDENCE[0];
    if (!match) {
      out = {
        status: "insufficient",
        claims: [],
        followUp: "Chưa tìm thấy thông báo học kỳ II năm học 2026–2027.",
      };
    } else {
      const quote = match.text.slice(0, Math.min(220, match.text.length));
      out = {
        status: "answered",
        claims: [{ text: `Theo thông báo: ${quote}`, evidence: [{ sourceId: match.id, quote }] }],
        followUp: "",
      };
    }
  } else {
    const qNorm = normalize(input.question ?? "");
    if (qNorm.includes("con ky 2")) {
      out = plannerDrifts
        ? {
            mode: "lookup",
            relation: "update",
            tool: "documents",
            reply: "",
            resolvedQuestion: "Thông báo nộp học phí học kỳ I và học kỳ II",
            context: { topic: "nộp học phí", cohort: "", major: "", program: "", academicYear: "", semester: "HK 2" },
            searchQueries: ["thông báo nộp học phí học kỳ I", "thông báo nộp học phí học kỳ II"],
          }
        : {
            mode: "lookup",
            relation: "update",
            tool: "documents",
            reply: "",
            resolvedQuestion: "Thông báo nộp học phí học kỳ II năm học 2026-2027 cho K29 ngành CNTT",
            context: { topic: "nộp học phí", cohort: "K29", major: "CNTT", program: "", academicYear: "2026-2027", semester: "HK 2" },
            searchQueries: ["thông báo nộp học phí học kỳ II năm học 2026-2027"],
          };
    } else {
      out = {
        mode: "lookup",
        relation: "new",
        tool: "documents",
        reply: "",
        resolvedQuestion: input.question ?? "",
        context: { topic: "học vụ", cohort: "", major: "", program: "", academicYear: "" },
        searchQueries: [input.question ?? ""],
      };
    }
  }

  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      id: "r3-accept",
      object: "chat.completion",
      created: 1,
      model: "r3-accept-model",
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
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
process.env.SAVEGATE_API_KEY = "r3-accept-key";
process.env.SAVEGATE_MODEL = "r3-accept-model";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
delete process.env.SAVEGATE_FAST_MODEL;
delete process.env.SAVEGATE_FALLBACK_MODELS;
delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.XKIRO_API_KEY;
delete process.env.LLM_HARD_MODEL;
resetProviderHealthForTests();

test.after(async () => {
  for (const k of envKeys) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  resetProviderHealthForTests();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await connection.close();
  rmSync(tempDir, { recursive: true, force: true });
});

async function seedPublished(opts: {
  id: string;
  title: string;
  topic?: string;
  scope?: string;
  scopeKey?: string | null;
  issuedOn?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  pages: { page: number; section?: string; text: string }[];
}) {
  await connection
    .prepare(
      "INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(opts.id, opts.title, opts.topic ?? "Học vụ", "upload", opts.scope ?? "Sinh viên DTU", `${opts.id}-rev`, "2026-01-01", "2026-01-01");
  await connection
    .prepare(
      "INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,issued_on,effective_from,effective_until,scope_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      `${opts.id}-rev`,
      opts.id,
      1,
      `sha-${opts.id}`,
      "doc.pdf",
      "application/pdf",
      opts.title,
      opts.scope ?? "Sinh viên DTU",
      `https://files01.duytan.edu.vn/svruploads/${opts.id}.pdf`,
      "published",
      "2026-01-01",
      opts.issuedOn ?? null,
      opts.effectiveFrom ?? null,
      opts.effectiveUntil ?? null,
      opts.scopeKey ?? null,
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

async function clearDoc(id: string) {
  await connection.prepare("DELETE FROM chunks_fts WHERE id LIKE ?").run(`${id}-%`);
  await connection.prepare("DELETE FROM chunks WHERE document_id=?").run(id);
  await connection.prepare("DELETE FROM revisions WHERE document_id=?").run(id);
  await connection.prepare("DELETE FROM documents WHERE id=?").run(id);
}

// ============================================================================
// 1. Multi-Turn Semester Switching & Scope Preservation
// ============================================================================

test("R3 acceptance: multi-turn HKI -> 'còn kỳ 2?' preserves K29/CNTT/2026-2027, reports missing HKII, and switches cleanly when HKII exists", async () => {
  const turn1User = "Thông báo nộp học phí học kỳ 1 năm học 2026-2027 cho K29 ngành CNTT?";
  const historyWithTurn1: Turn[] = [
    {
      role: "user",
      content: turn1User,
    },
    {
      role: "assistant",
      status: "answered",
      content: "Thông báo nộp học phí học kỳ I năm học 2026–2027 [1].",
      citations: [
        {
          id: "1",
          chunkId: "r3-hk1-p1",
          documentId: "r3-hk1",
          revisionId: "r3-hk1-rev",
          title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
          version: 1,
          page: 1,
          pageEnd: 1,
          section: "Thông báo",
          quote: "Sinh viên nộp học phí học kỳ I năm học 2026–2027.",
          scope: "Năm học 2026-2027",
        },
      ],
    },
  ];

  // Context rewrite helpers preserve K29, CNTT, 2026-2027, and notice intent while switching to HK II
  const rewrittenTuition = tuitionFollowUp("còn kỳ 2?", historyWithTurn1);
  assert.ok(rewrittenTuition);
  assert.match(rewrittenTuition, /Thông báo nộp học phí/);
  assert.match(rewrittenTuition, /học kỳ II/);
  assert.doesNotMatch(rewrittenTuition, /học kỳ I\b(?!I)/);
  assert.match(rewrittenTuition, /K29/);
  assert.match(rewrittenTuition, /Công nghệ thông tin|CNTT/i);
  assert.match(rewrittenTuition, /2026-2027/);
  assert.equal(currentTuitionScope(rewrittenTuition, "2026-12-18"), null);

  const rewrittenAcademic = rewriteAcademicFollowUp("còn kỳ 2?", historyWithTurn1);
  assert.ok(rewrittenAcademic);
  assert.deepEqual(extractSemesters(rewrittenAcademic), ["2"]);
  assert.match(rewrittenAcademic, /K29/);
  assert.match(rewrittenAcademic, /CNTT/);
  assert.match(rewrittenAcademic, /2026-2027/);

  await seedPublished({
    id: "r3-hk1",
    title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
    topic: "Học phí",
    scope: "Sinh viên đại học chính quy năm học 2026-2027",
    effectiveFrom: "2026-08-01",
    effectiveUntil: "2027-07-31",
    pages: [
      {
        page: 1,
        section: "Thông báo",
        text: "Thông báo nộp học phí học kỳ I năm học 2026–2027: Sinh viên nộp qua VietinBank từ 01/09/2026 đến 30/09/2026.",
      },
    ],
  });

  // Case A: HKII notice is absent -> explicitly reports missing HKII scope + available HKI scope
  resetProviderHealthForTests();
  let missingDiag: ReturnType<typeof getRetrievalDiagnostics>;
  const missingRes = await withChatTiming("req-r3-missing-hk2", async () => {
    const out = await answerQuestion("còn kỳ 2?", historyWithTurn1, false, AbortSignal.timeout(15000));
    missingDiag = getRetrievalDiagnostics();
    return out;
  });

  assert.equal(missingRes.status, "insufficient");
  assert.deepEqual(missingRes.citations, []);
  assert.match(missingRes.content, /học kỳ II/i);
  assert.match(missingRes.content, /2026[–-]2027/);
  assert.match(missingRes.content, /K29/);
  assert.match(missingRes.content, /CNTT|Công nghệ thông tin/i);
  assert.match(missingRes.diagnostic?.scope ?? "", /học kỳ II/);
  assert.match(missingRes.diagnostic?.missing ?? "", /học kỳ II/);
  assert.ok(missingDiag?.availableScopes?.some((s) => /học kỳ I/i.test(s)));

  // Case B: Publish HKII notice (without K29 in title) and enable planner drift -> retrieves HKII, evicts HKI
  await seedPublished({
    id: "r3-hk2",
    title: "Thông báo nộp học phí học kỳ II năm học 2026–2027",
    topic: "Học phí",
    scope: "Sinh viên đại học chính quy năm học 2026-2027",
    effectiveFrom: "2026-12-01",
    effectiveUntil: "2027-07-31",
    pages: [
      {
        page: 1,
        section: "Thông báo",
        text: "Thông báo nộp học phí học kỳ II năm học 2026–2027: Sinh viên nộp học phí học kỳ II từ 05/01/2027 đến 25/01/2027.",
      },
    ],
  });

  resetProviderHealthForTests();
  plannerDrifts = true;
  capturedDraftPayloads.length = 0;
  try {
    const hk2Res = await answerQuestion("còn kỳ 2?", historyWithTurn1, false, AbortSignal.timeout(15000));
    assert.equal(hk2Res.status, "answered");
    assert.ok(hk2Res.citations.some((c) => c.documentId === "r3-hk2"));
    assert.ok(!hk2Res.citations.some((c) => c.documentId === "r3-hk1"), "HKI notice must be evicted");
    const draft = capturedDraftPayloads.at(-1);
    assert.ok(draft);
    assert.match(draft.resolvedQuestion, /học kỳ II/);
    assert.match(draft.resolvedQuestion, /K29/);
    assert.match(draft.resolvedQuestion, /CNTT|Công nghệ thông tin/i);
    assert.match(draft.resolvedQuestion, /2026-2027/);
    assert.ok(!draft.evidenceTitles.some((t) => /học kỳ I\b(?!I)/i.test(t)));
  } finally {
    plannerDrifts = false;
    await clearDoc("r3-hk1");
    await clearDoc("r3-hk2");
  }
});

// ============================================================================
// 2. Bare "kỳ" Guard ("đăng ký 2 môn" != Semester 2)
// ============================================================================

test("R3 acceptance: bare 'kỳ' guard prevents 'đăng ký 2 môn' from being misclassified as Semester 2", () => {
  const negativeCases = [
    "đăng ký 2 môn",
    "em muốn đăng ký 2 môn học phần",
    "đăng kí 2 tín chỉ và 2 lớp",
    "chữ ký 2 bên",
    "đăng ký 3 học phần tự chọn",
  ];
  for (const input of negativeCases) {
    assert.deepEqual(extractSemesters(input), [], `must not extract semester from "${input}"`);
  }

  const positiveCases: [string, string[]][] = [
    ["còn kỳ 2?", ["2"]],
    ["kỳ 2 năm học 2026-2027", ["2"]],
    ["ky II", ["2"]],
    ["hk 1", ["1"]],
    ["học kỳ III", ["3"]],
    ["semester 2", ["2"]],
  ];
  for (const [input, expected] of positiveCases) {
    assert.deepEqual(extractSemesters(input), expected, `expected ${expected} from "${input}"`);
  }

  assert.equal(
    matchesExplicitDocumentScope("đăng ký 2 môn", "Thông báo đăng ký học phần Học kỳ I năm học 2026–2027"),
    true,
  );
  assert.equal(
    matchesExplicitDocumentScope("còn kỳ 2?", "Thông báo nộp học phí học kỳ I năm học 2026–2027"),
    false,
  );

  const ctx = extractActiveContext([], "em muốn đăng ký 2 môn");
  assert.equal(ctx.situation, "đăng ký học phần");
  assert.equal(ctx.semester, undefined);

  const switchedCtx = extractActiveContext(
    [{ role: "user", content: "Thông báo nộp học phí học kỳ 1 năm học 2026-2027 cho K29 ngành CNTT" }],
    "còn kỳ 2?",
  );
  assert.equal(switchedCtx.cohort, "K29");
  assert.equal(switchedCtx.major, "CNTT");
  assert.equal(switchedCtx.academicYear, "2026-2027");
  assert.equal(switchedCtx.semester, "HK 2");
});

// ============================================================================
// 3. Older Published myDTU Guides Remain Usable with Freshness Caveat
// ============================================================================

test("R3 acceptance: older published myDTU guide remains usable with freshness caveat when no newer guide covers that operation", async () => {
  await seedPublished({
    id: "r3-mydtu-2021",
    title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
    topic: "Hướng dẫn",
    scope: "Hướng dẫn sinh viên",
    scopeKey: "mydtu-guide",
    issuedOn: "2021-09-01",
    effectiveFrom: "2021-09-01",
    effectiveUntil: "2023-12-31",
    pages: [
      { page: 24, text: "Học tập -> Đăng ký môn học trên cổng myDTU." },
      { page: 41, text: "Cố vấn học tập -> Khai báo Ngoại trú. Chọn năm học và học kỳ, nhấn Khai Báo Ngoại Trú." },
      { page: 42, text: "Đánh giá -> Đánh giá Giảng viên theo học kỳ trên myDTU." },
    ],
  });

  // Before any newer guide exists, expired 2021 guide remains usable even with current year
  const beforeNewer = await mydtuGuideEvidence("đăng ký môn myDTU học kỳ II năm học 2026-2027");
  assert.equal(beforeNewer.length, 1);
  assert.match(beforeNewer[0].scope, /2021.*có thể đã thay đổi/);

  // Newer 2026 guide ONLY covers đăng ký môn học, NOT khai báo ngoại trú or đánh giá giảng viên
  await seedPublished({
    id: "r3-mydtu-2026",
    title: "Hướng dẫn sử dụng myDTU - 2026",
    topic: "Hướng dẫn",
    scope: "Hướng dẫn sinh viên 2026",
    scopeKey: "mydtu-guide",
    issuedOn: "2026-08-01",
    effectiveFrom: "2026-08-01",
    effectiveUntil: "2099-12-31",
    pages: [
      { page: 1, text: "Hướng dẫn đăng ký môn học trên cổng myDTU 2026: vào mục Đăng ký học phần mới." },
    ],
  });

  try {
    // Covered operation defers to newer 2026 guide
    assert.deepEqual(await mydtuGuideEvidence("đăng ký môn myDTU"), []);
    const regResults = await retrieve("đăng ký môn myDTU", "lexical");
    assert.ok(regResults.some((item) => item.documentId === "r3-mydtu-2026"));
    assert.ok(!regResults.some((item) => item.documentId === "r3-mydtu-2021"));

    // Uncovered operations remain usable from 2021 guide with freshness caveat
    const residenceEv = await mydtuGuideEvidence("khai báo ngoại trú năm học 2026-2027");
    assert.equal(residenceEv.length, 1);
    assert.equal(residenceEv[0].page, 41);
    assert.match(residenceEv[0].scope, /2021.*có thể đã thay đổi/);

    const residenceOffline = await mydtuGuideAnswer("khai báo ngoại trú trên myDTU sao?");
    assert.ok(residenceOffline);
    assert.match(residenceOffline.content, /Khai báo Ngoại trú/);
    assert.match(residenceOffline.content, /có thể đã thay đổi/);

    const evalRetrieved = await retrieve("đánh giá giảng viên trên myDTU năm 2026-2027", "lexical");
    assert.ok(evalRetrieved.some((item) => item.documentId === "r3-mydtu-2021" && item.page === 42));
  } finally {
    await clearDoc("r3-mydtu-2021");
    await clearDoc("r3-mydtu-2026");
  }
});

// ============================================================================
// 4. Explicit Missing-Scope Reporting & requireCompleteAnswer Preservation
// ============================================================================

test("R3 acceptance: describeMissingScope, answerQuestion, and requireCompleteAnswer surface exact missing scope without generic overwrite", async () => {
  const details = describeMissingScope(
    "Thông báo nộp học phí học kỳ II năm học 2027-2028 cho khóa K32 ngành KTPM?",
    "Thông báo nộp học phí học kỳ II năm học 2027-2028 khóa K32 ngành KTPM",
    {
      availableScopes: ["Thông báo nộp học phí học kỳ I năm học 2026–2027"],
    },
  );
  assert.ok(details);
  assert.match(details.scope, /học kỳ II/);
  assert.match(details.scope, /2027–2028/);
  assert.match(details.scope, /K32/);
  assert.match(details.scope, /KTPM/);
  assert.match(details.missing, /Thông báo nộp học phí học kỳ I/);

  const viReply = formatMissingScopeReply(details, "vi");
  assert.match(viReply, /học kỳ II/);
  assert.match(viReply, /K32/);

  // Document-only answerQuestion with missing named notice & cohort
  resetProviderHealthForTests();
  const missingAns = await answerQuestion(
    "Thông báo 8888 cho khóa K32 năm học 2027-2028 quy định gì?",
    [],
    false,
    AbortSignal.timeout(15000),
    true,
  );
  assert.equal(missingAns.status, "insufficient");
  assert.equal(missingAns.reason, "no_document_evidence");
  assert.match(missingAns.content, /Thông báo 8888/);
  assert.match(missingAns.content, /K32/);
  assert.match(missingAns.diagnostic?.scope ?? "", /Thông báo 8888/);
  assert.match(missingAns.diagnostic?.missing ?? "", /K32/);

  // requireCompleteAnswer must preserve specific missing-scope message instead of generic fallbackCopy.insufficient
  const gated = requireCompleteAnswer(
    {
      status: "partial",
      content: "Bản nháp chưa hoàn chỉnh cần ẩn.",
      citations: [
        {
          id: "1",
          chunkId: "c1",
          documentId: "d1",
          revisionId: "r1",
          title: "Thông báo học kỳ I",
          version: 1,
          page: 1,
          pageEnd: 1,
          section: "",
          quote: "Nội dung học kỳ I",
          scope: "Học kỳ I",
        },
      ],
      retrieval: [],
      reason: "grounded_partial",
      webStatus: "not_needed",
      diagnostic: {
        kind: "partial",
        scope: "học kỳ II năm học 2026–2027 · khóa K29",
        missing: "Chưa có tài liệu đã xuất bản cho phạm vi học kỳ II năm học 2026–2027 · khóa K29 (hiện mới có: học kỳ I năm học 2026–2027)",
      },
    },
    "vi",
  );
  assert.equal(gated.status, "insufficient");
  assert.deepEqual(gated.citations, []);
  assert.doesNotMatch(gated.content, /Bản nháp chưa hoàn chỉnh/);
  assert.match(gated.content, /học kỳ II năm học 2026–2027/i);
  assert.match(gated.content, /K29/);
  assert.equal(gated.diagnostic?.scope, "học kỳ II năm học 2026–2027 · khóa K29");
  assert.match(gated.diagnostic?.missing ?? "", /học kỳ II/);
});
