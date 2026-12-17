import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { conversationSummary, hasSubstantiveCitedReply, obviousStudyTask, type Turn } from "../rag/dialogue";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-long-conv-test-"));
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";
for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];

const { db } = await import("../sqlite");
const { answerQuestion } = await import("../rag/answer");
const { academicModel, modelDeadline, withAcademicProvider } = await import("../rag/model");
const { conversationMemory, extractActiveContext } = await import("../rag/conversation-memory");
const { rewriteAcademicFollowUp } = await import("../rag/context");
const { editingDraft, knownEmailCase } = await import("../rag/email-context");
const { normalize } = await import("../rag/parser");

const database = db();

function publish(id: string, title: string, section: string, scope: string, text: string) {
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,'2024','2024')")
    .run(id, title, "Quy chế", id);
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,effective_from,effective_until) VALUES(?,?,1,?,'doc.pdf','application/pdf',?,?,'published','2024','2024-01-01','2099-12-31')")
    .run(id, id, id, title, scope);
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,18,18,?,?,?,'{}')")
    .run(id, id, id, section, text, normalize(title + " " + section + " " + text));
  database.prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(id, normalize(title + " " + section + " " + text));
}

publish(
  "QD300",
  "Quyết định 300/QĐ-ĐHDT",
  "Điều 18. Học cùng lúc hai chương trình",
  "Áp dụng từ khóa tuyển sinh năm 2021.",
  "Điều 18. Học cùng lúc hai chương trình. Sinh viên đạt điểm trung bình tích lũy đạt từ 2.68 trở lên và tỷ lệ tín chỉ chưa đạt dưới 10%.",
);
publish(
  "QC2026",
  "Quy chế đào tạo trình độ đại học 2026",
  "Điều 21. Học cùng lúc hai chương trình",
  "Áp dụng cho khóa tuyển sinh năm 2026; khóa cũ theo quy chế tại thời điểm tuyển sinh.",
  "Điều 21. Học cùng lúc hai chương trình. Áp dụng riêng cho khóa tuyển sinh năm 2026.",
);
publish(
  "K29INFO",
  "Thông báo nhập học K29",
  "Khóa tuyển sinh",
  "Thông báo nhập học K29.",
  "Tân sinh viên Khóa 2023 (K29) nhập học đại học chính quy.",
);

type Payload = {
  question?: string;
  resolvedQuestion?: string;
  EVIDENCE?: { id: string; title: string; text: string }[];
  ALL_EVIDENCE?: unknown;
  claims?: unknown[];
};

const capturedEvidenceTitles: string[][] = [];
const capturedResolvedQuestions: string[] = [];
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages;
  const user = messages.findLast((m: { role: string }) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : user?.content?.[0]?.text;
  let input: Payload = {};
  try { input = JSON.parse(content); } catch { /* ignore */ }
  let out: unknown;
  if (input.ALL_EVIDENCE) {
    out = {
      complete: true,
      followUpSafe: true,
      requirements: [],
      checks: input.claims?.map((_, index) => ({ index, supported: true, reason: "Matches evidence." })),
    };
  } else if (input.EVIDENCE) {
    capturedEvidenceTitles.push(input.EVIDENCE.map(e => e.title));
    if (input.resolvedQuestion) capturedResolvedQuestions.push(input.resolvedQuestion);
    const qd = input.EVIDENCE.find(e => e.title.includes("300")) ?? input.EVIDENCE[0];
    out = {
      status: "answered",
      claims: [{ text: `Theo nguồn đối chiếu: ${qd.text.slice(0, 120)}`, evidence: [{ sourceId: qd.id, quote: qd.text }] }],
      followUp: "",
    };
  } else if (input.question?.includes("So sánh học phí")) {
    out = {
      mode: "lookup",
      relation: "compare",
      tool: "documents",
      reply: "",
      context: { topic: "học phí", cohort: "K30", major: "", program: "CMU, hệ chuẩn", academicYear: "" },
      resolvedQuestion: "So sánh học phí chuẩn CMU và hệ chuẩn của K30",
      searchQueries: ["học phí K30 CMU", "học phí K30 hệ chuẩn"],
    };
  } else if (input.question?.includes("myDTU")) {
    out = {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "myDTU", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Cách đăng ký học phần trên myDTU",
      searchQueries: ["đăng ký học phần myDTU"],
    };
  } else {
    const update = input.question?.includes("2,8");
    out = {
      mode: "support",
      relation: update ? "update" : "continue",
      tool: "documents",
      reply: "",
      context: { topic: "học đồng thời", cohort: "K29", major: "Marketing", program: "", academicYear: "" },
      resolvedQuestion: update ? "Điểm tích lũy 2,8 có đạt điều kiện học đồng thời không?" : "Điểm tích lũy 2,6 có đạt điều kiện học đồng thời không?",
      searchQueries: ["học cùng lúc hai chương trình"],
    };
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({
    id: "lc-test",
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
if (!addr || typeof addr === "string") throw new Error("No test port");
process.env.SAVEGATE_API_KEY = "fixture";
process.env.SAVEGATE_MODEL = "fixture";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

test.after(async () => {
  server.closeAllConnections();
  server.close();
  database.close();
  await rm(process.env.APP_DATA_DIR!, { recursive: true, force: true });
});

test("long conversation preserves early K29 profile, recovers valid prior evidence past error/wrong-scope turns, and handles updates", async () => {
  const qdQuote = "Điểm trung bình tích lũy đạt từ 2.68 trở lên";
  const k29Quote = "Tân sinh viên Khóa 2023 (K29)";
  const longHistory: Turn[] = [
    { role: "user", content: "Em học K29 ngành Hệ thống thông tin quản lý, muốn học đồng thời Marketing." },
    {
      role: "assistant",
      status: "answered",
      content: "Quyết định 300 yêu cầu điểm từ 2,68 [1].",
      citations: [
        { id: "1", chunkId: "QD300", documentId: "QD300", revisionId: "QD300", title: "Quyết định 300/QĐ-ĐHDT", version: 1, page: 18, pageEnd: 18, section: "Điều 18", scope: "Áp dụng từ khóa tuyển sinh năm 2021.", quote: qdQuote },
        { id: "2", chunkId: "K29INFO", documentId: "K29INFO", revisionId: "K29INFO", title: "Thông báo nhập học K29", version: 1, page: 1, pageEnd: 1, section: "Khóa tuyển sinh", scope: "Thông báo nhập học K29.", quote: k29Quote },
      ],
    },
  ];
  for (let i = 0; i < 6; i++) {
    longHistory.push({ role: "user", content: `Trao đổi thêm lượt ${i}` }, { role: "assistant", status: "answered", content: "Ghi nhận." });
  }
  // Insert a wrong-scope 2026 turn followed by an error turn before the follow-up.
  longHistory.push(
    { role: "user", content: "Xem lại giúp em" },
    {
      role: "assistant",
      status: "answered",
      content: "Theo quy chế 2026 [1].",
      citations: [
        { id: "1", chunkId: "QC2026", documentId: "QC2026", revisionId: "QC2026", title: "Quy chế đào tạo trình độ đại học 2026", version: 1, page: 21, pageEnd: 21, section: "Điều 21", scope: "Áp dụng cho khóa tuyển sinh năm 2026; khóa cũ theo quy chế tại thời điểm tuyển sinh.", quote: "Áp dụng riêng cho khóa tuyển sinh năm 2026." },
      ],
    },
    { role: "user", content: "kiểm tra lại" },
    { role: "assistant", status: "error", content: "Dịch vụ AI tạm thời gián đoạn." },
  );

  const mem = conversationMemory(longHistory, "em 2,6 thì sao");
  assert.ok(mem.earlierUserStatements.some(s => s.quote.includes("K29")));
  assert.ok(mem.earlierCitedAnswers.some(a => a.titles.some(t => t.includes("300"))));

  capturedEvidenceTitles.length = 0;
  const ans1 = await answerQuestion("em 2,6 thì sao", longHistory, false, AbortSignal.timeout(15000), true);
  assert.equal(ans1.status, "answered");
  assert.ok(capturedEvidenceTitles.at(-1)?.some(t => t.includes("300")));
  assert.ok(!capturedEvidenceTitles.at(-1)?.some(t => t.includes("2026")));

  capturedEvidenceTitles.length = 0;
  const ans2 = await answerQuestion("còn nếu em được 2,8 thì sao", longHistory, false, AbortSignal.timeout(15000), true);
  assert.equal(ans2.status, "answered");
  assert.ok(capturedEvidenceTitles.at(-1)?.some(t => t.includes("300")));
  assert.ok(!capturedEvidenceTitles.at(-1)?.some(t => t.includes("2026")));

  capturedEvidenceTitles.length = 0;
  await answerQuestion("Đổi chủ đề nhé, làm sao đăng ký học phần trên myDTU?", longHistory, false, AbortSignal.timeout(15000), true);
  assert.ok(!capturedEvidenceTitles.at(-1)?.some(t => t.includes("300")));
});

test("a removed document cannot re-enter retrieval through an earlier citation", async () => {
  const history: Turn[] = [
    { role: "user", content: "Em học K29, muốn học đồng thời hai chương trình." },
    { role: "assistant", status: "answered", content: "Điều kiện được trích dẫn [1].", citations: [{
      id: "1", chunkId: "QD300", documentId: "QD300", revisionId: "QD300", title: "Quyết định 300/QĐ-ĐHDT",
      version: 1, page: 18, pageEnd: 18, section: "Điều 18", scope: "Áp dụng từ khóa tuyển sinh năm 2021.",
      quote: "Điểm trung bình tích lũy đạt từ 2.68 trở lên",
    }] },
  ];
  database.prepare("UPDATE documents SET deleted_at=? WHERE id=?").run("2026-12-07", "QD300");
  try {
    capturedEvidenceTitles.length = 0;
    const answer = await answerQuestion("em 2,6 thì sao", history, false, AbortSignal.timeout(15000), true);
    assert.ok(!answer.citations.some(citation => citation.documentId === "QD300"));
    assert.ok(capturedEvidenceTitles.every(titles => !titles.some(title => title.includes("300"))));
  } finally {
    database.prepare("UPDATE documents SET deleted_at=NULL WHERE id=?").run("QD300");
  }
});

test("academicModel keeps direct provider first and appends configured gateways as fallback", () => {
  const oldGemini = process.env.GEMINI_API_KEY;
  const oldSavegate = process.env.SAVEGATE_API_KEY;
  const oldXkiro = process.env.XKIRO_API_KEY;
  const oldDisable = process.env.AI_DISABLE_GATEWAY_FALLBACK;
  process.env.GEMINI_API_KEY = "test-gemini";
  process.env.SAVEGATE_API_KEY = "test-savegate";
  process.env.XKIRO_API_KEY = "test-xkiro";
  delete process.env.AI_DISABLE_GATEWAY_FALLBACK;
  try {
    const ids = academicModel().map(p => p.id);
    assert.equal(ids[0], "gemini");
    assert.ok(ids.includes("savegate"));
    assert.ok(ids.includes("xkiro"));
    process.env.AI_DISABLE_GATEWAY_FALLBACK = "true";
    assert.deepEqual(academicModel().map(p => p.id), ["gemini"]);
  } finally {
    if (oldGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldGemini;
    if (oldSavegate === undefined) delete process.env.SAVEGATE_API_KEY; else process.env.SAVEGATE_API_KEY = oldSavegate;
    if (oldXkiro === undefined) delete process.env.XKIRO_API_KEY; else process.env.XKIRO_API_KEY = oldXkiro;
    if (oldDisable === undefined) delete process.env.AI_DISABLE_GATEWAY_FALLBACK; else process.env.AI_DISABLE_GATEWAY_FALLBACK = oldDisable;
  }
});

test("academicModel routes fast role with reasoningEffort none and respects GEMINI_FAST_MODEL", () => {
  const oldGemini = process.env.GEMINI_API_KEY;
  const oldModel = process.env.GEMINI_MODEL;
  const oldFast = process.env.GEMINI_FAST_MODEL;
  const oldDisable = process.env.AI_DISABLE_GATEWAY_FALLBACK;
  process.env.GEMINI_API_KEY = "test-gemini";
  process.env.GEMINI_MODEL = "gemini-2.5-flash";
  delete process.env.GEMINI_FAST_MODEL;
  process.env.AI_DISABLE_GATEWAY_FALLBACK = "true";
  try {
    const [fast] = academicModel("fast");
    const [reasoning] = academicModel("reasoning");
    assert.equal(fast.model.id, "custom/gemini-2.5-flash");
    assert.equal(reasoning.model.id, "custom/gemini-2.5-flash");
    assert.equal(fast.providerOptions?.custom?.reasoningEffort, "none");
    assert.equal(reasoning.providerOptions?.custom?.reasoningEffort, "none");
    process.env.GEMINI_FAST_MODEL = "gemini-2.5-flash-lite";
    assert.equal(academicModel("fast")[0].model.id, "custom/gemini-2.5-flash-lite");
  } finally {
    if (oldGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldGemini;
    if (oldModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = oldModel;
    if (oldFast === undefined) delete process.env.GEMINI_FAST_MODEL; else process.env.GEMINI_FAST_MODEL = oldFast;
    if (oldDisable === undefined) delete process.env.AI_DISABLE_GATEWAY_FALLBACK; else process.env.AI_DISABLE_GATEWAY_FALLBACK = oldDisable;
  }
});

test("withAcademicProvider cools down a gateway immediately on HTTP 521 or 404", async () => {
  const calls: string[] = [];
  const providers: ReturnType<typeof academicModel> = [
    {
      id: "dead-gateway",
      model: { id: "custom/dead", url: "http://127.0.0.1:9/521", apiKey: "k", api: "chat" },
      maxRetries: 0,
      modelSettings: { timeout: { stepMs: 2000 } },
    },
    {
      id: "healthy-backup",
      model: { id: "custom/ok", url: "http://127.0.0.1:9/ok", apiKey: "k", api: "chat" },
      maxRetries: 0,
      modelSettings: { timeout: { stepMs: 2000 } },
    },
  ];
  const run = async (provider: ReturnType<typeof academicModel>[number]) => {
    calls.push(provider.id);
    if (provider.id === "dead-gateway") {
      throw Object.assign(new Error("Origin down"), { statusCode: 521 });
    }
    return "ok";
  };
  assert.equal(await withAcademicProvider("ai", "test", AbortSignal.timeout(3000), run, providers), "ok");
  assert.deepEqual(calls, ["dead-gateway", "healthy-backup"]);
  calls.length = 0;
  assert.equal(await withAcademicProvider("ai", "test", AbortSignal.timeout(3000), run, providers), "ok");
  assert.deepEqual(calls, ["healthy-backup"]);
});

test("hasSubstantiveCitedReply preserves cited partial answers in memory, summary, and follow-up reuse", async () => {
  const partialHistory: Turn[] = [
    { role: "user", content: "Em học K29 ngành HTTTQL muốn học đồng thời Marketing" },
    {
      role: "assistant",
      status: "insufficient",
      content: "Với K29, điều kiện về điểm yêu cầu đạt từ 2,68/4 [1]. Phần chỉ tiêu ngành Marketing cần hỏi thêm Khoa.",
      citations: [{
        id: "1",
        chunkId: "QD300",
        documentId: "QD300",
        revisionId: "QD300",
        title: "Quyết định 300/QĐ-ĐHDT",
        version: 1,
        page: 18,
        pageEnd: 18,
        section: "Điều 18",
        scope: "Áp dụng từ khóa tuyển sinh năm 2021.",
        quote: "Điều 18. Học cùng lúc hai chương trình. Sinh viên đạt điểm trung bình tích lũy đạt từ 2.68 trở lên và tỷ lệ tín chỉ chưa đạt dưới 10%.",
      }],
    },
    {
      role: "user",
      content: "còn nếu em 2,6 thì sao",
    },
    {
      role: "assistant",
      status: "insufficient",
      content: "Mình chưa kiểm chứng được câu trả lời.",
      citations: [{
        id: "1",
        chunkId: "QC2026",
        documentId: "QC2026",
        revisionId: "QC2026",
        title: "Quy chế đào tạo trình độ đại học 2026",
        version: 1,
        page: 21,
        pageEnd: 21,
        section: "Điều 21",
        scope: "Áp dụng cho khóa tuyển sinh năm 2026.",
        quote: "Áp dụng riêng cho khóa tuyển sinh năm 2026.",
      }],
    },
  ];
  assert.equal(hasSubstantiveCitedReply(partialHistory[1]), true);
  assert.equal(hasSubstantiveCitedReply(partialHistory[3]), false);

  const mem = conversationMemory(partialHistory, "còn 2,8 thì sao");
  assert.notEqual(mem.recent[1].content, "");
  assert.equal(mem.recent[3].content, "");

  const summary = conversationSummary("tóm tắt đoạn chat", partialHistory);
  assert.ok(summary);
  assert.match(summary.content, /2,68\/4/);
  assert.equal(summary.citations.length, 1);

  capturedEvidenceTitles.length = 0;
  const followUp = await answerQuestion("em 2,8 thì sao", partialHistory.slice(0, 2), false, AbortSignal.timeout(15000), true);
  assert.equal(followUp.status, "answered");
  assert.ok(capturedEvidenceTitles.at(-1)?.some(t => t.includes("300")));
});

test("coi lịch thi phrasing and standalone lookup after prior turns route cleanly", async () => {
  const unaccented = await answerQuestion("toi muon coi lich thi", [], false);
  assert.equal(unaccented.status, "clarification");
  assert.equal(unaccented.reason, "exam_course_required");

  const accented = await answerQuestion("tôi muốn coi lịch thi", [], false);
  assert.equal(accented.status, "clarification");
  assert.equal(accented.reason, "exam_course_required");

  const directory = await answerQuestion("coi lịch thi ở đâu vậy", [], false);
  assert.equal(directory.status, "answered");
  assert.equal(directory.reason, "official_exam_directory");

  const oldKey = process.env.SAVEGATE_API_KEY;
  delete process.env.SAVEGATE_API_KEY;
  try {
    const history: Turn[] = [
      { role: "user", content: "Chào bạn" },
      { role: "assistant", status: "conversation", content: "Chào bạn! Mình có thể giúp gì cho bạn?" },
    ];
    const standalone = await answerQuestion("Điều kiện học đồng thời hai chương trình trong Quyết định 300 là gì?", history, false);
    assert.notEqual(standalone.reason, "provider_unavailable_context");
  } finally {
    if (oldKey !== undefined) process.env.SAVEGATE_API_KEY = oldKey;
  }
});

test("editingDraft never hijacks explicit topic shifts or myDTU questions after an email draft", () => {
  const emailHistory: Turn[] = [
    { role: "user", content: "nhờ soạn email gửi cố vấn học tập" },
    { role: "assistant", status: "conversation", content: "Subject: Xin tư vấn học tập\n\nKính gửi Thầy/Cô," },
  ];
  assert.equal(editingDraft("đổi chủ đề nhé, làm sao đăng ký học phần trên myDTU?", emailHistory), false);
  assert.equal(editingDraft("hướng dẫn cách đăng ký môn trên myDTU", emailHistory), false);
  assert.equal(editingDraft("rút gọn lại cho ngắn hơn", emailHistory), true);
});

test("withAcademicProvider hedges slow primary without poisoning health and skips backup when primary is fast", async () => {
  const calls: string[] = [];
  let primaryAborted = false;
  let primaryDelayMs = 260;
  const providers: ReturnType<typeof academicModel> = [
    {
      id: "slow-primary",
      model: { id: "custom/p", url: "http://127.0.0.1:9/hedge-primary", apiKey: "k", api: "chat" },
      maxRetries: 0,
      modelSettings: { timeout: { stepMs: 1000 } },
    },
    {
      id: "fast-backup",
      model: { id: "custom/b", url: "http://127.0.0.1:9/hedge-backup", apiKey: "k", api: "chat" },
      maxRetries: 0,
      modelSettings: { timeout: { stepMs: 1000 } },
    },
  ];
  const run = (provider: ReturnType<typeof academicModel>[number], attempt: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      calls.push(provider.id);
      if (provider.id === "slow-primary") {
        const timer = setTimeout(() => resolve("primary-ok"), primaryDelayMs);
        attempt.addEventListener("abort", () => {
          primaryAborted = true;
          clearTimeout(timer);
          reject(attempt.reason);
        }, { once: true });
      } else {
        setTimeout(() => resolve("backup-ok"), 20);
      }
    });

  const hedged = await withAcademicProvider("ai", "hedge", modelDeadline(400), run, providers);
  assert.equal(hedged, "backup-ok");
  assert.equal(primaryAborted, true);
  assert.deepEqual(calls, ["slow-primary", "fast-backup"]);

  // Primary health should NOT be poisoned by a hedging abort, and fast primary must not call backup.
  calls.length = 0;
  primaryDelayMs = 10;
  const fast = await withAcademicProvider("ai", "hedge", modelDeadline(400), run, providers);
  assert.equal(fast, "primary-ok");
  assert.deepEqual(calls, ["slow-primary"]);
});

test("5-turn failed-course conversation preserves active context, supports zero-LLM source replay, and handles cohort updates", async () => {
  const h1: Turn[] = [];
  assert.equal(extractActiveContext(h1, "em rớt 1 môn rồi").situation, "rớt môn");

  const h2: Turn[] = [
    { role: "user", content: "em rớt 1 môn rồi" },
    { role: "assistant", status: "clarification", content: "Bạn cho mình biết đây là môn bắt buộc hay tự chọn nhé." },
  ];
  assert.deepEqual(extractActiveContext(h2, "tự chọn á, em K29 HTTTQL"), {
    situation: "rớt môn",
    cohort: "K29",
    major: "HTTTQL",
    courseType: "môn tự chọn",
  });

  const h3: Turn[] = [
    ...h2,
    { role: "user", content: "tự chọn á, em K29 HTTTQL" },
    {
      role: "assistant",
      status: "answered",
      content: "Với môn tự chọn của K29 HTTTQL, bạn có thể học cải thiện hoặc học thay thế môn tự chọn khác trong khối [1].",
      citations: [
        { id: "1", chunkId: "QD300", documentId: "QD300", revisionId: "QD300", title: "Quyết định 300/QĐ-ĐHDT", version: 1, page: 18, pageEnd: 18, section: "Điều 18", scope: "Áp dụng từ khóa tuyển sinh năm 2021.", quote: "Sinh viên học lại hoặc học thay thế môn tự chọn." },
      ],
    },
  ];
  assert.deepEqual(extractActiveContext(h3, "vậy có ảnh hưởng tốt nghiệp ko"), {
    situation: "rớt môn & tốt nghiệp",
    cohort: "K29",
    major: "HTTTQL",
    courseType: "môn tự chọn",
  });
  const rewritten = rewriteAcademicFollowUp("vậy có ảnh hưởng tốt nghiệp ko", h3);
  assert.ok(rewritten?.includes("em rớt 1 môn rồi"));
  assert.ok(rewritten?.includes("K29"));
  assert.ok(rewritten?.includes("tự chọn"));

  const updated = rewriteAcademicFollowUp("vậy nếu là K30 thì sao?", h3);
  assert.ok(updated?.includes("K30"));
  assert.ok(!updated?.includes("K29"));
  assert.equal(extractActiveContext(h3, "vậy nếu là K30 thì sao?").cohort, "K30");

  const h4: Turn[] = [
    ...h3,
    { role: "user", content: "vậy có ảnh hưởng tốt nghiệp ko" },
    {
      role: "assistant",
      status: "answered",
      content: "Tốt nghiệp phụ thuộc vào tổng số tín chỉ tích lũy [1].",
      citations: [
        { id: "1", chunkId: "QD300", documentId: "QD300", revisionId: "QD300", title: "Quyết định 300/QĐ-ĐHDT", version: 1, page: 18, pageEnd: 18, section: "Điều 18", scope: "Áp dụng từ khóa tuyển sinh năm 2021.", quote: "Tốt nghiệp phụ thuộc tổng tín chỉ." },
      ],
    },
  ];
  const srcReply = await answerQuestion("nguồn đâu bạn", h4, false);
  assert.equal(srcReply.reason, "prior_answer_sources");
  assert.equal(srcReply.citations[0]?.title, "Quyết định 300/QĐ-ĐHDT");

  assert.equal(obviousStudyTask("soạn tin nhắn hỏi thầy đi, ngắn thôi", h4), true);
  assert.deepEqual(knownEmailCase("soạn tin nhắn hỏi thầy đi, ngắn thôi", h4), {
    cohort: "K29",
    major: "HTTTQL",
    courseType: "môn tự chọn",
    situation: "rớt môn & tốt nghiệp",
  });
});

test("correctEvidence keeps intake-scope filter parity on retry and excludes wrong-cohort 2026 rules for K29", async () => {
  const { answerFromDocuments } = await import("../rag/document-only");
  const { groundAnswer } = await import("../rag/answer");
  const { retrieveFacets, matchesIntakeScope } = await import("../rag/retrieval-plan");
  const { questionCohorts } = await import("../rag/retrieve");

  const k29History: Turn[] = [
    {
      role: "assistant",
      status: "answered",
      content: "Thông báo nhập học K29 [1].",
      citations: [{
        id: "1", chunkId: "K29INFO", documentId: "K29INFO", revisionId: "K29INFO",
        title: "Thông báo nhập học K29", version: 1, page: 1, pageEnd: 1, section: "Khóa tuyển sinh",
        scope: "Thông báo nhập học K29.", quote: "Tân sinh viên Khóa 2023 (K29)",
      }],
    },
  ];
  const permitted = questionCohorts("điều kiện học đồng thời K29");
  let initialCalls = 0;
  const scopedRetrieve = async (resolved: string, queries: string[]) => {
    const filteredQueries = queries.filter(q => questionCohorts(q).every(c => permitted.includes(c)));
    const raw = await retrieveFacets(resolved, filteredQueries);
    return raw.filter(item => matchesIntakeScope(item, resolved, k29History, raw));
  };
  capturedEvidenceTitles.length = 0;
  const result = await answerFromDocuments("điều kiện học đồng thời K29", {
    faq: async () => null,
    resolve: async q => q,
    retrieve: async () => {
      initialCalls++;
      return [];
    },
    ground: (resolved, evidence) => groundAnswer("điều kiện học đồng thời K29", k29History, evidence, { resolvedQuestion: resolved, signal: AbortSignal.timeout(10000) }),
    correct: async (resolved, priorEvidence) => {
      // Simulate retry finding both QD300 and QC2026; intake scope must drop QC2026 before grounding.
      const retrySources = await scopedRetrieve(resolved, ["học cùng lúc hai chương trình", "điều kiện K30"]);
      const combined = retrySources.filter(s => !priorEvidence.some(e => e.chunkId === s.chunkId));
      return groundAnswer("điều kiện học đồng thời K29", k29History, combined, { resolvedQuestion: resolved, signal: AbortSignal.timeout(10000) });
    },
    fallback: () => ({ status: "insufficient" as const, content: "Thiếu nguồn.", citations: [], retrieval: [], reason: "no_document_evidence", webStatus: "not_requested" }),
  });

  assert.equal(initialCalls, 1);
  assert.equal(result.status, "answered");
  const allTitles = capturedEvidenceTitles.flat();
  assert.ok(allTitles.some(t => t.includes("300")));
  assert.ok(!allTitles.some(t => t.includes("2026")));
});

test("multi-turn context tracking handles program/campus/round/cohort switches and elliptical late-submission follow-ups", async () => {
  const { tuitionFollowUp } = await import("../rag/context");

  const tuitionHistory: Turn[] = [
    { role: "user", content: "Học phí K30 ngành Kỹ thuật phần mềm chuẩn CMU năm học 2026-2027 bao nhiêu?" },
    { role: "assistant", status: "answered", content: "Mức học phí chuẩn CMU là ..." },
  ];
  assert.equal(extractActiveContext(tuitionHistory, "vậy còn hệ chuẩn thì sao?").program, "hệ chuẩn");
  const stdTuition = tuitionFollowUp("vậy còn hệ chuẩn thì sao?", tuitionHistory);
  assert.ok(stdTuition?.includes("hệ chuẩn"));
  assert.ok(!stdTuition?.includes("CMU"));

  const lateFollowUp = rewriteAcademicFollowUp("nếu nộp trễ thì sao?", tuitionHistory);
  assert.ok(lateFollowUp?.includes("Học phí K30"));
  assert.ok(lateFollowUp?.includes("nếu nộp trễ thì sao?"));
  assert.equal(extractActiveContext(tuitionHistory, "nếu nộp trễ thì sao?").studentStatus, "trễ hạn");
  assert.equal(obviousStudyTask("nếu nộp trễ thì sao?", tuitionHistory), false);

  const gradHistory: Turn[] = [
    { role: "user", content: "Điều kiện tốt nghiệp đợt tháng 12/2026 là gì?" },
    { role: "assistant", status: "answered", content: "Đợt tháng 12/2026 theo Thông báo 1411." },
  ];
  assert.equal(extractActiveContext(gradHistory, "còn đợt tháng 9/2026 thì sao?").round, "tháng 9/2026");
  const roundSwitch = rewriteAcademicFollowUp("còn đợt tháng 9/2026 thì sao?", gradHistory);
  assert.ok(roundSwitch?.includes("9/2026"));
  assert.ok(!roundSwitch?.includes("12/2026"));

  const campusHistory: Turn[] = [
    { role: "user", content: "Thư viện DTU ở 254 Nguyễn Văn Linh nằm phòng nào?" },
    { role: "assistant", status: "answered", content: "Phòng 607 số 254 Nguyễn Văn Linh." },
  ];
  const campusCtx = extractActiveContext(campusHistory, "còn ở 120 Hoàng Minh Thảo thì sao?");
  assert.equal(campusCtx.situation, "thư viện");
  assert.equal(campusCtx.campus, "120 Hoàng Minh Thảo");
});

test("distinct academic situations after a tuition turn are never hijacked by tuitionFollowUp or ellipticalSwitch, and program comparisons preserve both sides", async () => {
  const { tuitionFollowUp } = await import("../rag/context");
  const tuitionHistory: Turn[] = [
    { role: "user", content: "Học phí K30 ngành Kỹ thuật phần mềm chuẩn CMU năm học 2026-2027 bao nhiêu?" },
    { role: "assistant", status: "answered", content: "Học phí ngành Kỹ thuật phần mềm chuẩn CMU K30 năm học 2026-2027 là 100 đồng." },
  ];

  for (const newTopic of ["Nếu rớt môn thì sao?", "Nếu bảo lưu thì làm sao?", "Nếu hoãn thi thì sao?"]) {
    assert.equal(tuitionFollowUp(newTopic, tuitionHistory), null, `tuitionFollowUp must skip: ${newTopic}`);
    assert.equal(rewriteAcademicFollowUp(newTopic, tuitionHistory), null, `rewriteAcademicFollowUp must skip: ${newTopic}`);
  }

  const retakeReply = await answerQuestion("Nếu rớt môn thì sao?", tuitionHistory, false, AbortSignal.timeout(15000));
  assert.notEqual(retakeReply.reason, "named_tuition_table");
  assert.notEqual(retakeReply.reason, "current_tuition_table");
  assert.doesNotMatch(retakeReply.content, /CMU.*K30|bảng học phí/i);

  const cmpFollowUp = tuitionFollowUp("So sánh học phí chuẩn CMU và hệ chuẩn của K30?", tuitionHistory);
  assert.ok(cmpFollowUp?.includes("CMU"), "comparison keeps CMU");
  assert.ok(cmpFollowUp?.includes("hệ chuẩn"), "comparison keeps hệ chuẩn");

  publish("CMP_CMU_STD", "Bảng học phí K30", "So sánh", "K30 năm học 2026-2027", "Học phí K30 chuẩn CMU và hệ chuẩn được quy định theo bảng K30.");
  capturedResolvedQuestions.length = 0;
  await answerQuestion("So sánh học phí chuẩn CMU và hệ chuẩn của K30?", tuitionHistory, false, AbortSignal.timeout(15000), true);
  const resolved = capturedResolvedQuestions.at(-1) ?? "";
  assert.match(resolved, /CMU/i);
  assert.match(resolved, /hệ chuẩn/i);
});
