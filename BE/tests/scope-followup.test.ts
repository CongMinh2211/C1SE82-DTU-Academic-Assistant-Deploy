import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Turn } from "../rag/dialogue";

const dir = await mkdtemp(path.join(tmpdir(), "dtu-scope-followup-"));
process.env.APP_DATA_DIR = dir;
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";
for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];

const { db } = await import("../sqlite");
const { extractSemesters, matchesExplicitDocumentScope, describeMissingScope } = await import("../rag/source-scope");
const { extractActiveContext } = await import("../rag/conversation-memory");
const { tuitionFollowUp, rewriteAcademicFollowUp } = await import("../rag/context");
const { currentTuitionScope, exactTuitionAnswer, namedTuitionAnswer, tuitionLookupSpec } = await import("../rag/tuition");
const { mydtuGuideEvidence, mydtuGuideAnswer } = await import("../rag/mydtu-guide");
const { retrieve } = await import("../rag/retrieve");
const { answerQuestion, requireCompleteAnswer } = await import("../rag/answer");
const { normalize } = await import("../rag/parser");
const { withChatTiming, qualitySnapshot } = await import("../rag/chat-timing");

const database = db();

type DraftCall = {
  question: string;
  resolvedQuestion: string;
  evidenceTitles: string[];
};
const draftCalls: DraftCall[] = [];
let plannerMode: "normal" | "drifting" = "normal";

const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages;
  const user = messages.findLast((m: { role: string }) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : user?.content?.[0]?.text;
  let input: {
    question?: string;
    resolvedQuestion?: string;
    EVIDENCE?: { id: string; title: string; text: string }[];
    ALL_EVIDENCE?: unknown;
    claims?: unknown[];
  } = {};
  try { input = JSON.parse(content); } catch { /* ignore */ }

  let out: unknown;
  if (input.ALL_EVIDENCE) {
    out = {
      complete: true,
      followUpSafe: true,
      requirements: [{ requirement: "Answer from cited evidence.", addressed: true }],
      checks: (input.claims ?? []).map((_, index) => ({ index, supported: true, reason: "Supported by source." })),
    };
  } else if (input.EVIDENCE) {
    draftCalls.push({
      question: input.question ?? "",
      resolvedQuestion: input.resolvedQuestion ?? "",
      evidenceTitles: input.EVIDENCE.map((e) => e.title),
    });
    const rqNorm = normalize(input.resolvedQuestion ?? input.question ?? "");
    const matching = rqNorm.includes("nop hoc phi") && rqNorm.includes("hoc ky ii")
      ? input.EVIDENCE.find((e) => normalize(e.title + " " + e.text).includes("nop hoc phi hoc ky ii"))
      : input.EVIDENCE[0];
    if (!matching) {
      out = {
        status: "insufficient",
        claims: [],
        followUp: "Chưa có thông báo nộp học phí học kỳ II năm học 2026–2027.",
      };
    } else {
      const quote = matching.text.slice(0, Math.min(240, matching.text.length));
      out = {
        status: "answered",
        claims: [{ text: `Theo tài liệu: ${quote}`, evidence: [{ sourceId: matching.id, quote }] }],
        followUp: "",
      };
    }
  } else {
    const qNorm = normalize(input.question ?? "");
    if (qNorm.includes("con ky 2")) {
      out = plannerMode === "drifting"
        ? {
            mode: "lookup",
            relation: "update",
            tool: "documents",
            reply: "",
            // Deliberately drop K29/HTTTQL and keep HK I to test semesterDrift & tuitionContextDrift guardrails.
            resolvedQuestion: "Thông báo nộp học phí học kỳ I và kỳ 2",
            context: { topic: "nộp học phí", cohort: "", major: "", program: "", academicYear: "", semester: "HK 2" },
            searchQueries: ["thông báo nộp học phí học kỳ I", "thông báo nộp học phí học kỳ II"],
          }
        : {
            mode: "lookup",
            relation: "update",
            tool: "documents",
            reply: "",
            resolvedQuestion: "Thông báo nộp học phí học kỳ II khóa K29 ngành HTTTQL năm học 2026-2027",
            context: { topic: "nộp học phí", cohort: "K29", major: "HTTTQL", program: "", academicYear: "2026-2027", semester: "HK 2" },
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
  res.end(JSON.stringify({
    id: "scope-test",
    object: "chat.completion",
    created: 1,
    model: "fixture",
    choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }));
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
const addr = server.address();
if (!addr || typeof addr === "string") throw new Error("Missing test port");
process.env.SAVEGATE_API_KEY = "fixture";
process.env.SAVEGATE_MODEL = "fixture";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

test.after(async () => {
  server.closeAllConnections();
  server.close();
  database.close();
  await rm(dir, { recursive: true, force: true });
});

function insertPublishedDoc(opts: {
  id: string;
  title: string;
  topic?: string;
  scope?: string;
  scopeKey?: string | null;
  issuedOn?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  sha256?: string;
  url?: string | null;
  pages: { page: number; section?: string; text: string }[];
}) {
  database.prepare(
    "INSERT OR REPLACE INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,'2026-01-01','2026-01-01')",
  ).run(opts.id, opts.title, opts.topic ?? "Học vụ", `${opts.id}-rev`);
  database.prepare(
    "INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,issued_on,effective_from,effective_until,scope_key) VALUES(?,?,1,?,'doc.pdf','application/pdf',?,?,?,'published','2026-01-01',?,?,?,?)",
  ).run(
    `${opts.id}-rev`,
    opts.id,
    opts.sha256 ?? `${opts.id}-sha`,
    opts.title,
    opts.scope ?? "Sinh viên DTU",
    opts.url ?? `https://files01.duytan.edu.vn/svruploads/${opts.id}.pdf`,
    opts.issuedOn ?? null,
    opts.effectiveFrom ?? null,
    opts.effectiveUntil ?? null,
    opts.scopeKey ?? null,
  );
  for (const p of opts.pages) {
    const chunkId = `${opts.id}-p${p.page}`;
    database.prepare(
      "INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,'{}')",
    ).run(chunkId, `${opts.id}-rev`, opts.id, p.page, p.page, p.section ?? "", p.text, normalize(p.text));
    database.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, normalize(p.text));
  }
}

function removeDoc(id: string) {
  database.prepare("DELETE FROM chunks_fts WHERE id LIKE ?").run(`${id}-%`);
  database.prepare("DELETE FROM chunks WHERE document_id=?").run(id);
  database.prepare("DELETE FROM revisions WHERE document_id=?").run(id);
  database.prepare("DELETE FROM documents WHERE id=?").run(id);
}

test("bare 'kỳ' regex guards never misclassify 'đăng ký 2 môn' as Semester 2 while supporting 'còn kỳ 2?'", () => {
  assert.deepEqual(extractSemesters("đăng ký 2 môn"), []);
  assert.deepEqual(extractSemesters("đăng kí 2 tín chỉ và 2 lớp"), []);
  assert.deepEqual(extractSemesters("chữ ký 2 của giảng viên"), []);
  assert.deepEqual(extractSemesters("còn kỳ 2?"), ["2"]);
  assert.deepEqual(extractSemesters("kỳ II"), ["2"]);
  assert.deepEqual(extractSemesters("hk ii năm học 2026-2027"), ["2"]);
  assert.deepEqual(extractSemesters("học kỳ 1"), ["1"]);

  assert.equal(matchesExplicitDocumentScope("đăng ký 2 môn", "Đăng ký học phần Học kỳ I – Năm học 2026–2027"), true);
  assert.equal(matchesExplicitDocumentScope("còn kỳ 2?", "Thông báo nộp học phí học kỳ I năm học 2026–2027"), false);
  assert.equal(matchesExplicitDocumentScope("còn kỳ 2?", "Thông báo nộp học phí học kỳ II năm học 2026–2027"), true);

  const regCtx = extractActiveContext([], "em muốn đăng ký 2 môn");
  assert.equal(regCtx.situation, "đăng ký học phần");
  assert.equal(regCtx.semester, undefined);

  const gradAndSemCtx = extractActiveContext(
    [{ role: "user", content: "Điều kiện tốt nghiệp đợt tháng 12/2026" }],
    "vậy kỳ 2 thì sao?",
  );
  assert.equal(gradAndSemCtx.round, "tháng 12/2026");
  assert.equal(gradAndSemCtx.semester, "HK 2");

  const noticeHistory: Turn[] = [
    { role: "user", content: "Thông báo nộp học phí học kỳ I năm học 2026-2027 cho K29 ngành HTTTQL" },
  ];
  assert.equal(tuitionFollowUp("đăng ký 2 môn thì sao?", noticeHistory), null);
  assert.equal(rewriteAcademicFollowUp("đăng ký 2 môn thì sao?", noticeHistory), null);

  const switchedTuition = tuitionFollowUp("còn kỳ 2?", noticeHistory)!;
  assert.match(switchedTuition, /Thông báo nộp học phí/);
  assert.match(switchedTuition, /học kỳ II/);
  assert.doesNotMatch(switchedTuition, /học kỳ I\b(?!I)/);
  assert.match(switchedTuition, /K29/);
  assert.match(switchedTuition, /HTTTQL/);
  assert.match(switchedTuition, /2026-2027/);

  const switchedAcademic = rewriteAcademicFollowUp("còn kỳ 2?", noticeHistory)!;
  assert.match(switchedAcademic, /K29/);
  assert.match(switchedAcademic, /HTTTQL/);
  assert.match(switchedAcademic, /2026-2027/);
  assert.deepEqual(extractSemesters(switchedAcademic), ["2"]);

  assert.equal(currentTuitionScope(switchedTuition, "2026-12-18"), null);
  assert.equal(currentTuitionScope("Học phí học kỳ 2 K29 năm học 2026-2027", "2026-12-18"), null);
  assert.ok(currentTuitionScope("Học phí K29 ngành CNPM CMU năm học 2026-2027", "2026-12-18"));
});

test("multi-turn HKI -> 'còn kỳ 2?' switches only semester, preserves K29/HTTTQL/2026-2027, and reports missing HKII scope explicitly", async () => {
  insertPublishedDoc({
    id: "tb-hp-hk1-2627",
    title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
    topic: "Học phí",
    scope: "Sinh viên đại học chính quy năm học 2026-2027",
    effectiveFrom: "2026-08-01",
    effectiveUntil: "2027-07-31",
    pages: [{
      page: 1,
      section: "Thông báo nộp học phí",
      text: "Thông báo nộp học phí học kỳ I năm học 2026–2027: Sinh viên khóa K29 và các khóa nộp học phí học kỳ I qua VietinBank hoặc tại phòng Tài chính từ 01/09/2026 đến 30/09/2026.",
    }],
  });

  // Case A: HKII notice is absent -> explicit missing-scope message naming HKII + available HKI scope
  draftCalls.length = 0;
  let missingTrace: ReturnType<typeof qualitySnapshot> | undefined;
  const missingTurn = await withChatTiming("req-missing-hk2", async (timing) => {
    const res = await answerQuestion(
      "còn kỳ 2?",
      [
        { role: "user", content: "Thông báo nộp học phí học kỳ I năm học 2026-2027 cho K29 ngành HTTTQL" },
        {
          role: "assistant",
          status: "answered",
          content: "Thông báo nộp học phí học kỳ I năm học 2026–2027 [1].",
          citations: [{
            id: "1",
            chunkId: "tb-hp-hk1-2627-p1",
            documentId: "tb-hp-hk1-2627",
            revisionId: "tb-hp-hk1-2627-rev",
            title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
            version: 1,
            page: 1,
            pageEnd: 1,
            section: "Thông báo nộp học phí",
            quote: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
            scope: "Sinh viên đại học chính quy năm học 2026-2027",
          }],
        },
      ],
      false,
      AbortSignal.timeout(15000),
    );
    missingTrace = qualitySnapshot(timing, { citations: res.citations.length, verified: res.status === "answered" });
    return res;
  });

  assert.equal(missingTurn.status, "insufficient");
  assert.deepEqual(missingTurn.citations, []);
  assert.match(missingTurn.content, /học kỳ II/i);
  assert.match(missingTurn.content, /2026[–-]2027/);
  assert.match(missingTurn.content, /K29/);
  assert.match(missingTurn.content, /HTTTQL/);
  assert.match(missingTurn.diagnostic?.scope ?? "", /học kỳ II/);
  assert.match(missingTurn.diagnostic?.missing ?? "", /học kỳ II/);
  assert.ok(missingTrace?.retrievalDiagnostics?.availableScopes?.some((s) => s.includes("học kỳ I")));
  assert.match(missingTrace?.retrievalDiagnostics?.missingScope ?? "", /học kỳ II/);

  // Case B: Publish HKII notice without K29 in title -> Turn 2 retrieves HKII, evicts HKI, even under planner drift
  insertPublishedDoc({
    id: "tb-hp-hk2-2627",
    title: "Thông báo nộp học phí học kỳ II năm học 2026–2027",
    topic: "Học phí",
    scope: "Sinh viên đại học chính quy năm học 2026-2027",
    effectiveFrom: "2026-12-01",
    effectiveUntil: "2027-07-31",
    pages: [{
      page: 1,
      section: "Thông báo nộp học phí",
      text: "Thông báo nộp học phí học kỳ II năm học 2026–2027: Sinh viên nộp học phí học kỳ II từ ngày 05/01/2027 đến 25/01/2027 theo hướng dẫn trên cổng thanh toán.",
    }],
  });

  plannerMode = "drifting";
  draftCalls.length = 0;
  const hk2Turn = await answerQuestion(
    "còn kỳ 2?",
    [
      { role: "user", content: "Thông báo nộp học phí học kỳ I năm học 2026-2027 cho K29 ngành HTTTQL" },
      {
        role: "assistant",
        status: "answered",
        content: "Thông báo nộp học phí học kỳ I năm học 2026–2027 [1].",
        citations: [{
          id: "1",
          chunkId: "tb-hp-hk1-2627-p1",
          documentId: "tb-hp-hk1-2627",
          revisionId: "tb-hp-hk1-2627-rev",
          title: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
          version: 1,
          page: 1,
          pageEnd: 1,
          section: "Thông báo nộp học phí",
          quote: "Thông báo nộp học phí học kỳ I năm học 2026–2027",
          scope: "Sinh viên đại học chính quy năm học 2026-2027",
        }],
      },
    ],
    false,
    AbortSignal.timeout(15000),
  );
  plannerMode = "normal";

  assert.equal(hk2Turn.status, "answered");
  assert.ok(hk2Turn.citations.some((c) => c.documentId === "tb-hp-hk2-2627"));
  assert.ok(!hk2Turn.citations.some((c) => c.documentId === "tb-hp-hk1-2627"), "HKI citation must be evicted");
  const lastDraft = draftCalls.at(-1)!;
  assert.match(lastDraft.resolvedQuestion, /học kỳ II/);
  assert.match(lastDraft.resolvedQuestion, /K29/);
  assert.match(lastDraft.resolvedQuestion, /HTTTQL/);
  assert.ok(!lastDraft.evidenceTitles.some((t) => /học kỳ I\b(?!I)/i.test(t)), "HKI notice must not leak into HKII draft");

  removeDoc("tb-hp-hk1-2627");
  removeDoc("tb-hp-hk2-2627");
});

test("older myDTU guide remains usable with freshness caveat when no newer guide covers that menu/operation", async () => {
  insertPublishedDoc({
    id: "mydtu-2021",
    title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
    topic: "Hướng dẫn",
    scope: "Hướng dẫn sinh viên",
    scopeKey: "mydtu-guide",
    issuedOn: "2021-09-01",
    effectiveFrom: "2021-09-01",
    effectiveUntil: "2023-12-31",
    pages: [
      { page: 24, text: "Học tập - Đăng ký môn học. Vào mục HỌC TẬP, chọn ĐĂNG KÝ MÔN HỌC." },
      { page: 40, text: "Cố vấn học tập - Đánh giá Rèn luyện. Vào mục Cố vấn học tập → Đánh giá Rèn luyện." },
      { page: 41, text: "Cố vấn học tập - Khai báo Ngoại trú. Chọn năm học và học kỳ, nhấn Khai Báo Ngoại Trú." },
    ],
  });

  // No newer guide exists yet -> expired 2021 guide remains usable even with an explicit current year
  const regOld = await mydtuGuideEvidence("đăng ký môn myDTU học kỳ II năm học 2026-2027");
  assert.equal(regOld.length, 1);
  assert.match(regOld[0].scope, /2021.*có thể đã thay đổi/);

  const retrievedOld = await retrieve("đăng ký môn myDTU học kỳ II năm học 2026-2027", "lexical");
  assert.ok(retrievedOld.some((e) => e.documentId === "mydtu-2021" && /bản cũ|2021/i.test(e.scope)));

  // Publish a newer 2026 guide that ONLY covers Đăng ký môn học (does NOT cover Khai báo ngoại trú or Đánh giá rèn luyện)
  insertPublishedDoc({
    id: "mydtu-2026",
    title: "Hướng dẫn sử dụng myDTU - 2026",
    topic: "Hướng dẫn",
    scope: "Hướng dẫn sinh viên 2026",
    scopeKey: "mydtu-guide",
    issuedOn: "2026-08-01",
    effectiveFrom: "2026-08-01",
    effectiveUntil: "2099-12-31",
    pages: [
      { page: 1, text: "Hướng dẫn đăng ký môn học trên cổng myDTU phiên bản 2026: Vào Đăng ký học phần mới." },
    ],
  });

  // For đăng ký môn học, newer 2026 guide covers that operation -> 2021 guide defers
  const regWithNewer = await mydtuGuideEvidence("đăng ký môn myDTU");
  assert.deepEqual(regWithNewer, []);
  const regRetrieved = await retrieve("đăng ký môn myDTU", "lexical");
  assert.ok(regRetrieved.some((e) => e.documentId === "mydtu-2026"));
  assert.ok(!regRetrieved.some((e) => e.documentId === "mydtu-2021"));

  // For khai báo ngoại trú (even with 2026-2027 year), newer guide does NOT cover it -> 2021 guide remains usable with caveat
  const residenceEvidence = await mydtuGuideEvidence("khai báo ngoại trú năm học 2026-2027");
  assert.equal(residenceEvidence.length, 1);
  assert.equal(residenceEvidence[0].page, 41);
  assert.match(residenceEvidence[0].scope, /2021.*có thể đã thay đổi/);

  const residenceOffline = await mydtuGuideAnswer("khai báo ngoại trú trên myDTU sao?");
  assert.ok(residenceOffline);
  assert.match(residenceOffline.content, /Khai báo Ngoại trú/);
  assert.match(residenceOffline.content, /có thể đã thay đổi/);

  const conductRetrieved = await retrieve("đánh giá rèn luyện trên myDTU năm 2026-2027", "lexical");
  assert.ok(conductRetrieved.some((e) => e.documentId === "mydtu-2021" && e.page === 40));

  removeDoc("mydtu-2021");
  removeDoc("mydtu-2026");
});

test("describeMissingScope and requireCompleteAnswer preserve explicit missing scope/document without inventing facts", async () => {
  const details = describeMissingScope(
    "Học phí khóa K32 năm học 2027-2028 là bao nhiêu?",
    "Học phí khóa K32 năm học 2027-2028",
    {
      queryCount: 1,
      matchedPublished: [],
      filteredReasons: { tuition_cohort_mismatch: 1 },
      unpublishedMatches: [],
      availableScopes: ["Học phí khóa K31 năm học 2026–2027"],
    },
  );
  assert.ok(details);
  assert.match(details.scope, /2027–2028/);
  assert.match(details.scope, /K32/);
  assert.match(details.missing, /K32/);

  const missingCohortAns = await answerQuestion("Thông báo 9999 cho khóa K32 năm học 2027-2028 ghi gì?", [], false, AbortSignal.timeout(15000), true);
  assert.equal(missingCohortAns.status, "insufficient");
  assert.equal(missingCohortAns.reason, "no_document_evidence");
  assert.match(missingCohortAns.content, /Thông báo 9999/);
  assert.match(missingCohortAns.content, /K32/);
  assert.match(missingCohortAns.diagnostic?.scope ?? "", /Thông báo 9999/);
  assert.match(missingCohortAns.diagnostic?.missing ?? "", /K32/);

  const gated = requireCompleteAnswer({
    status: "partial",
    content: "Nội dung dở dang cần ẩn",
    citations: [{
      id: "1",
      chunkId: "c1",
      documentId: "d1",
      revisionId: "r1",
      title: "Thông báo học kỳ I",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "",
      quote: "Trích đoạn học kỳ I",
      scope: "Học kỳ I",
    }],
    retrieval: [],
    reason: "grounded_partial",
    webStatus: "not_needed",
    diagnostic: {
      kind: "partial",
      scope: "học kỳ II năm học 2026–2027 · khóa K29",
      missing: "Chưa có tài liệu đã xuất bản cho phạm vi học kỳ II năm học 2026–2027 · khóa K29",
    },
  }, "vi");

  assert.equal(gated.status, "insufficient");
  assert.deepEqual(gated.citations, []);
  assert.match(gated.content, /học kỳ II năm học 2026–2027/i);
  assert.match(gated.content, /K29/);
  assert.doesNotMatch(gated.content, /Nội dung dở dang/);
  assert.equal(gated.diagnostic?.scope, "học kỳ II năm học 2026–2027 · khóa K29");
  assert.match(gated.diagnostic?.missing ?? "", /học kỳ II/);
});

test("tuitionRequestScope / exactTuitionAnswer / namedTuitionAnswer yield on semester-scoped queries and bare major acronyms (htttql/mmt/tcnh/logistics) survive tuitionFollowUp", async () => {
  // Seed a published K29 tuition row to prove exactTuitionAnswer yields rather than returning annual rate table
  insertPublishedDoc({
    id: "tuition-k29-2627",
    title: "Học phí khóa K29 - Năm học 2026-2027",
    topic: "Học phí",
    scope: "Khóa K29 năm học 2026-2027, đơn vị: đồng",
    effectiveFrom: "2026-08-01",
    effectiveUntil: "2027-07-31",
    pages: [{
      page: 2,
      section: "Bảng học phí",
      text: "STT | Ngành | Mã | Đơn giá tín chỉ | Mức học phí/học kỳ\n1 | Kỹ thuật phần mềm | 102(CMU) | 1,100,000 | 17,600,000",
    }],
  });

  try {
    assert.equal(tuitionLookupSpec("Học phí K29 mã 102(CMU) học kỳ 2 năm học 2026-2027?"), null);
    assert.equal(await exactTuitionAnswer("Học phí K29 mã 102(CMU) học kỳ 2 năm học 2026-2027?", false), null);
    assert.equal(await namedTuitionAnswer("Học phí K29 Kỹ thuật phần mềm học kỳ 2 năm học 2026-2027?", false), null);
    // Non-semester annual rate query still resolves via tuitionLookupSpec / exactTuitionAnswer
    assert.deepEqual(tuitionLookupSpec("Học phí K29 mã 102(CMU) năm học 2026-2027?"), {
      cohorts: ["29"],
      codes: ["102(cmu)"],
      period: "2026-2027",
    });
    const annual = await exactTuitionAnswer("Học phí K29 mã 102(CMU) năm học 2026-2027?", false);
    assert.equal(annual?.reason, "structured_tuition");
  } finally {
    removeDoc("tuition-k29-2627");
  }

  const bareMajorHistory: Turn[] = [
    { role: "user", content: "Thông báo nộp học phí học kỳ 1 năm học 2026-2027 K29 HTTTQL" },
  ];
  const sem2 = tuitionFollowUp("còn kỳ 2?", bareMajorHistory)!;
  assert.match(sem2, /Thông báo nộp học phí/);
  assert.match(sem2, /học kỳ II/);
  assert.match(sem2, /K29/);
  assert.match(sem2, /HTTTQL/);
  assert.match(sem2, /2026-2027/);

  for (const acronym of ["MMT", "TCNH", "Logistics"]) {
    const switched = tuitionFollowUp(`còn ${acronym}?`, bareMajorHistory)!;
    assert.match(switched, new RegExp(acronym, "i"));
    assert.match(switched, /K29/);
    assert.match(switched, /2026-2027/);
  }
});
