import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chatOverview, conversationSummary, explanationMode, previousAnswerIntent, priorSubstantiveQuestion, type Turn } from "../rag/dialogue";
import { extractActiveContext } from "../rag/conversation-memory";
import { procedureContinuation, procedureQuestion } from "../rag/procedure";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-followup-actions-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../db");
const { answerQuestion } = await import("../rag/answer");
const { resetProviderHealthForTests } = await import("../rag/model");
const { normalize } = await import("../rag/parser");

const connection = db();
test.after(async () => {
  await connection.close();
  rmSync(tempDir, { recursive: true, force: true });
});

const UI_CHIPS = {
  summarize: "Tóm tắt đoạn chat trên",
  explain: "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
  confused: "Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.",
  example: "Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.",
} as const;

const sampleCitation = {
  id: "1",
  documentId: "doc-1",
  revisionId: "rev-1",
  chunkId: "chunk-1",
  title: "Kế hoạch tốt nghiệp trình độ đại học hệ chính quy đợt tháng 9 năm 2026",
  version: 1,
  page: 2,
  pageEnd: 2,
  section: "1.2. Điều kiện tham gia KLTN",
  scope: "Hệ chính quy đợt tháng 9/2026",
  quote: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN.",
};

test("all 4 quick follow-up UI chips are recognized cleanly without falling into generic search", () => {
  assert.equal(chatOverview(UI_CHIPS.summarize), "summary");
  assert.equal(previousAnswerIntent(UI_CHIPS.explain), "explanation");
  assert.equal(previousAnswerIntent(UI_CHIPS.confused), "explanation");
  assert.equal(previousAnswerIntent(UI_CHIPS.example), "example");
});

test("summarize chip preserves verified citations and skips error/follow-up turns", () => {
  const history: Turn[] = [
    { role: "user", content: "Em học K29 ngành CNPM, điều kiện đăng ký KLTN đợt tháng 9/2026 là gì?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN [1].",
      citations: [sampleCitation],
    },
    { role: "user", content: UI_CHIPS.confused },
    { role: "assistant", status: "error", content: "Dịch vụ AI tạm thời gián đoạn.", citations: [] },
  ];

  const summary = conversationSummary(UI_CHIPS.summarize, history);
  assert.ok(summary);
  assert.match(summary.content, /Tóm tắt nội dung đã trao đổi gần đây/);
  assert.match(summary.content, /K29/);
  assert.equal(summary.citations.length, 1);
  assert.equal(summary.citations[0].chunkId, "chunk-1");
});

test("explain, confused, and example chips stay anchored to prior substantive question and preserve student context", () => {
  const history: Turn[] = [
    { role: "user", content: "Em học K29 ngành CNPM, điều kiện đăng ký KLTN đợt tháng 9/2026 là gì?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN [1].",
      citations: [sampleCitation],
    },
    { role: "user", content: UI_CHIPS.summarize },
    { role: "assistant", status: "conversation", content: "Tóm tắt nội dung đã trao đổi gần đây...", citations: [sampleCitation] },
  ];

  for (const chip of [UI_CHIPS.explain, UI_CHIPS.confused, UI_CHIPS.example]) {
    const anchor = priorSubstantiveQuestion(history);
    assert.ok(anchor);
    assert.match(anchor.content, /K29/);
    const active = extractActiveContext(history, chip);
    assert.equal(active.cohort, "K29");
    assert.equal(active.major, "CNPM");
  }
});

test("Bước tiếp theo chip matches procedureContinuation and page source queries replay without LLM", async () => {
  const nextStepChip = "Mình cần làm bước gì tiếp theo theo nguồn vừa dùng?";
  assert.equal(procedureContinuation(nextStepChip), true);

  const history: Turn[] = [
    { role: "user", content: "dk hp tren mydtu ntn" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên chọn lớp và nhập mã xác nhận để đăng ký [1].",
      citations: [{ ...sampleCitation, title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021", page: 27, pageEnd: 27 }],
    },
  ];
  assert.match(procedureQuestion(nextStepChip, history) ?? "", /dk hp tren mydtu ntn/);

  for (const query of ["nguồn ở trang nào?", "nguồn đó ở trang nào?"]) {
    const replay = await answerQuestion(query, history, false);
    assert.equal(replay.reason, "prior_answer_sources");
    assert.equal(replay.citations.length, 1);
    assert.match(replay.content, /Trang 27/);
  }
});

test("R2: explanationMode distinguishes deepen vs simplify vs null", () => {
  assert.equal(explanationMode(UI_CHIPS.explain), "deepen");
  assert.equal(explanationMode("Giải thích kỹ hơn"), "deepen");
  assert.equal(explanationMode("Giải thích chi tiết hơn"), "deepen");
  assert.equal(explanationMode(UI_CHIPS.confused), "simplify");
  assert.equal(explanationMode("Em chưa hiểu câu trả lời vừa rồi"), "simplify");
  assert.equal(explanationMode("Giải thích dễ hiểu hơn"), "simplify");
  assert.equal(explanationMode(UI_CHIPS.example), null);
  assert.equal(explanationMode(UI_CHIPS.summarize), null);
  assert.equal(explanationMode("Cách đăng ký học phần?"), null);
});

test("R2: explain, confused, and example chips after procedural turn 1 are not shadowed by isProcedure and preserve chained anchor citations", async () => {
  await connection
    .prepare("INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run("proc-reg", "Hướng dẫn thao tác quy trình học vụ XYZ trên cổng sinh viên", "Học vụ", "upload", "Sinh viên DTU", "proc-reg-rev", "2026-01-01", "2026-01-01");
  await connection
    .prepare("INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run("proc-reg-rev", "proc-reg", 1, "sha-proc-reg", "guide.pdf", "application/pdf", "Hướng dẫn thao tác quy trình học vụ XYZ trên cổng sinh viên", "Sinh viên DTU", "https://mydtu.duytan.edu.vn/guide", "published", "2026-01-01", "2026-01-01", "2099-12-31");

  const pages = [
    { page: 1, section: "Bước 1", text: "Bước 1: Sinh viên đăng nhập cổng myDTU, mở mục Học tập -> Quy trình XYZ." },
    { page: 2, section: "Bước 2", text: "Bước 2: Chọn lớp học phần, nhập mã xác nhận và nhấn nút Gửi yêu cầu." },
    { page: 3, section: "Lưu ý bổ sung", text: "Lưu ý (*): Không sử dụng ứng dụng bên thứ ba giữ chỗ; xem danh sách môn tại courses.duytan.edu.vn." },
    { page: 4, section: "Màn hình kết quả", text: "Kiểm tra danh sách các học phần đã đăng ký thành công tại mục Kết quả." },
    { page: 5, section: "Phụ lục 5", text: "Phụ lục 5: Thông tin bổ sung về quy trình XYZ." },
    { page: 6, section: "Phụ lục 6", text: "Phụ lục 6: Thông tin bổ sung về quy trình XYZ." },
    { page: 7, section: "Phụ lục 7", text: "Phụ lục 7: Thông tin bổ sung về quy trình XYZ." },
    { page: 8, section: "Phụ lục 8", text: "Phụ lục 8: Thông tin bổ sung về quy trình XYZ." },
  ];
  for (const p of pages) {
    const id = `proc-reg-p${p.page}`;
    const norm = normalize(`Hướng dẫn thao tác quy trình học vụ XYZ trên cổng sinh viên\n${p.section}\n${p.text}`);
    await connection
      .prepare("INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(id, "proc-reg-rev", "proc-reg", p.page, p.page, p.section, p.text, norm, "{}");
    await connection.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(id, norm);
  }

  const captured: { systemPrompt: string; body: Record<string, unknown> }[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const messages = JSON.parse(raw).messages as { role: string; content: string | { text: string }[] }[];
    const systemPrompt = String(messages.find((m) => m.role === "system")?.content ?? "");
    const userMsg = messages.findLast((m) => m.role === "user");
    const userText = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(userText);
    } catch {
      /* ignore */
    }
    captured.push({ systemPrompt, body });

    let out: unknown;
    if (body.ALL_EVIDENCE) {
      const example = body.purpose === "illustrative_example";
      out = {
        complete: true,
        followUpSafe: true,
        requirements: example ? [] : [{ requirement: "Grounded follow-up explanation", addressed: true }],
        checks: ((body.claims as unknown[]) ?? []).map((_, index) => ({ index, supported: true, reason: "Supported." })),
      };
    } else if (body.EVIDENCE) {
      const ev = body.EVIDENCE as { id: string; text: string }[];
      const qNorm = normalize(String(body.question ?? ""));
      const target =
        ev.find((e) => e.text.includes("courses.duytan.edu.vn")) ??
        ev[0];
      if (qNorm.includes("vi du")) {
        out = {
          status: "answered",
          claims: [
            {
              text: "Ví dụ minh họa (giả định): Bạn An đăng nhập myDTU, mở mục Học tập -> Quy trình XYZ và gửi yêu cầu theo Bước 1–2.",
              evidence: [{ sourceId: ev[0].id, passage: true }],
            },
          ],
          followUp: "",
        };
      } else if (qNorm.includes("giai thich") || qNorm.includes("chua hieu")) {
        out = {
          status: "answered",
          claims: [
            {
              text: target.text.includes("courses.duytan.edu.vn")
                ? "Cụ thể hơn: Sinh viên không dùng ứng dụng bên thứ ba và xem danh sách tại https://courses.duytan.edu.vn."
                : "Nói đơn giản là bạn vào myDTU chọn Quy trình XYZ rồi nhập mã xác nhận để gửi yêu cầu.",
              evidence: [{ sourceId: target.id, passage: true }],
            },
          ],
          followUp: "",
        };
      } else {
        out = {
          status: "answered",
          claims: [
            {
              text: "Bạn đăng nhập myDTU -> Học tập -> Quy trình XYZ, nhập mã xác nhận và kiểm tra mục Kết quả.",
              evidence: [
                { sourceId: ev[0].id, passage: true },
                ...(ev.find((e) => e.text.includes("Màn hình") || e.text.includes("Kết quả"))
                  ? [{ sourceId: ev.find((e) => e.text.includes("Kết quả"))!.id, passage: true }]
                  : []),
              ],
            },
          ],
          followUp: "",
        };
      }
    } else {
      out = {
        mode: "lookup",
        relation: body.history && (body.history as unknown[]).length > 0 ? "continue" : "new",
        tool: "documents",
        reply: "",
        context: { topic: "quy trình XYZ", cohort: "", major: "", program: "", academicYear: "" },
        resolvedQuestion: String(body.question ?? ""),
        searchQueries: ["quy trình học vụ XYZ myDTU"],
      };
    }

    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "fu-test",
        object: "chat.completion",
        created: 1,
        model: "fu-model",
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
  const saved = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

  process.env.AI_PRIMARY_PROVIDER = "savegate";
  process.env.AI_DISABLE_GATEWAY_FALLBACK = "false";
  process.env.SAVEGATE_API_KEY = "fu-key";
  process.env.SAVEGATE_MODEL = "fu-model";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  delete process.env.SAVEGATE_FAST_MODEL;
  delete process.env.SAVEGATE_FALLBACK_MODELS;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.XKIRO_API_KEY;
  delete process.env.LLM_HARD_MODEL;
  resetProviderHealthForTests();

  try {
    const history: Turn[] = [];

    // Turn 1: concise procedural reply citing only core steps (pages 1 & 4, NOT page 3 warnings)
    const t1 = await answerQuestion("Quy trình học vụ XYZ làm như thế nào?", history, false, AbortSignal.timeout(15000), true);
    assert.equal(t1.status, "answered");
    assert.ok(t1.citations.length >= 1);
    history.push({ role: "user", content: "Quy trình học vụ XYZ làm như thế nào?" }, { role: "assistant", ...t1 });

    // Turn 2: "Giải thích rõ hơn" -> NOT shadowed by isProcedure; pulls sibling chunk (page 3) & passes URL check
    captured.length = 0;
    const t2 = await answerQuestion(UI_CHIPS.explain, history, false, AbortSignal.timeout(15000), true);
    assert.equal(t2.status, "answered", `explain failed: ${JSON.stringify(t2)}`);
    assert.ok(t2.citations.length >= 1, "explain must have citations (Có nguồn)");
    assert.ok(t2.citations.some((c) => c.documentId === "proc-reg"));
    const explainDraft = captured.find((c) => Boolean(c.body.EVIDENCE));
    const explainVerify = captured.find((c) => Boolean(c.body.ALL_EVIDENCE));
    assert.ok(explainDraft && explainVerify);
    assert.doesNotMatch(String(explainDraft.body.presentation ?? ""), /For an end-to-end procedure/i);
    assert.match(String(explainDraft.body.presentation ?? ""), /Explain the previous answer/i);
    assert.ok(
      (explainDraft.body.EVIDENCE as unknown[]).length <= 5,
      `expected explain EVIDENCE window capped <= 5, got ${(explainDraft.body.EVIDENCE as unknown[]).length}`,
    );
    assert.equal(explainVerify.body.isExplanationFollowUp, true);
    const explainEvidenceTexts = (explainDraft.body.EVIDENCE as { text: string }[]).map((e) => e.text).join("\n");
    assert.match(explainEvidenceTexts, /courses\.duytan\.edu\.vn/, "deepen explain should pull sibling warning chunk from same revision");
    history.push({ role: "user", content: UI_CHIPS.explain }, { role: "assistant", ...t2 });

    // Turn 3: Chained "Tôi chưa hiểu" -> preserves anchor citations even after Turn 2 only cited page 3
    captured.length = 0;
    const t3 = await answerQuestion(UI_CHIPS.confused, history, false, AbortSignal.timeout(15000), true);
    assert.equal(t3.status, "answered", `confused failed: ${JSON.stringify(t3)}`);
    assert.ok(t3.citations.some((c) => c.documentId === "proc-reg"), "chained follow-up must keep anchor citations");
    const confusedDraft = captured.find((c) => Boolean(c.body.EVIDENCE));
    assert.ok(confusedDraft);
    assert.doesNotMatch(String(confusedDraft.body.presentation ?? ""), /For an end-to-end procedure/i);
    history.push({ role: "user", content: UI_CHIPS.confused }, { role: "assistant", ...t3 });

    // Turn 4: "Cho ví dụ cụ thể" -> succeeds with requirements: [] and anchor citations
    const t4 = await answerQuestion(UI_CHIPS.example, history, false, AbortSignal.timeout(15000), true);
    assert.equal(t4.status, "answered", `example failed: ${JSON.stringify(t4)}`);
    assert.ok(t4.citations.some((c) => c.documentId === "proc-reg"));
  } finally {
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    resetProviderHealthForTests();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("R2: explanation follow-ups retain P* prior-cited chunks and do not inject K* continuation chunks that evict P*", async () => {
  const { storeDocumentPages } = await import("../rag/document-pages");
  const docId = "cont-expl-doc";
  const revId = "cont-expl-rev";
  const title = "Hướng dẫn thủ tục ABC nhiều trang";
  await connection
    .prepare("INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, title, "Học vụ", "upload", "Sinh viên DTU", revId, "2026-01-01", "2026-01-01");
  await connection
    .prepare("INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(revId, docId, 1, "sha-cont-expl", "abc.pdf", "application/pdf", title, "Sinh viên DTU", "https://files01.duytan.edu.vn/abc.pdf", "published", "2026-01-01", "2026-01-01", "2099-12-31");

  const docPages = [
    { page: 1, text: "Bước 1: Mở biểu mẫu thủ tục ABC trên cổng thông tin." },
    { page: 2, text: "Phần I · Bước 2: Điền hồ sơ thủ tục ABC, xem tiếp trang sau để xem Phần II và phụ lục kèm theo." },
    { page: 3, text: "Phần II · Mục 3: Kiểm tra minh chứng trang 3." },
    { page: 4, text: "Phần II · Mục 4: Nộp xác nhận trang 4." },
    { page: 5, text: "Phụ lục 1 · Trang 5: Quy định bổ sung." },
    { page: 6, text: "Phụ lục 2 · Trang 6: Quy định cuối." },
  ];
  for (const p of docPages) {
    const id = `${docId}-p${p.page}`;
    const norm = normalize(`${title}\n${p.text}`);
    await connection
      .prepare("INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(id, revId, docId, p.page, p.page, `Trang ${p.page}`, p.text, norm, "{}");
    await connection.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(id, norm);
  }
  await storeDocumentPages(revId, docPages);

  const captured: Record<string, unknown>[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const messages = JSON.parse(raw).messages as { role: string; content: string | { text: string }[] }[];
    const userMsg = messages.findLast((m) => m.role === "user");
    const userText = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(userText);
    } catch {
      /* ignore */
    }
    captured.push(body);

    let out: unknown;
    if (body.ALL_EVIDENCE) {
      out = {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "Explain cited rule clearly", addressed: true }],
        checks: ((body.claims as unknown[]) ?? []).map((_, index) => ({ index, supported: true, reason: "Supported." })),
      };
    } else if (body.EVIDENCE) {
      const ev = body.EVIDENCE as { id: string; text: string }[];
      const prior = ev.find((e) => e.id.startsWith("P")) ?? ev[0];
      out = {
        status: "answered",
        claims: [{ text: `Giải thích: ${prior.text}`, evidence: [{ sourceId: prior.id, passage: true }] }],
        followUp: "",
      };
    } else {
      out = {
        mode: "lookup",
        relation: "continue",
        tool: "documents",
        reply: "",
        context: { topic: "thủ tục ABC", cohort: "", major: "", program: "", academicYear: "" },
        resolvedQuestion: String(body.question ?? ""),
        searchQueries: ["thủ tục ABC"],
      };
    }

    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "cont-expl-test",
        object: "chat.completion",
        created: 1,
        model: "cont-expl-model",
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
  const saved = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

  process.env.AI_PRIMARY_PROVIDER = "savegate";
  process.env.AI_DISABLE_GATEWAY_FALLBACK = "false";
  process.env.SAVEGATE_API_KEY = "cont-expl-key";
  process.env.SAVEGATE_MODEL = "cont-expl-model";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  delete process.env.SAVEGATE_FAST_MODEL;
  delete process.env.SAVEGATE_FALLBACK_MODELS;
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.XKIRO_API_KEY;
  delete process.env.LLM_HARD_MODEL;
  resetProviderHealthForTests();

  try {
    const priorHistory: Turn[] = [
      { role: "user", content: "Hướng dẫn thủ tục ABC?" },
      {
        role: "assistant",
        status: "answered",
        content: "Bước 2: Điền hồ sơ thủ tục ABC [1].",
        citations: [
          {
            id: "1",
            chunkId: `${docId}-p2`,
            documentId: docId,
            revisionId: revId,
            title,
            version: 1,
            page: 2,
            pageEnd: 2,
            section: "Trang 2",
            scope: "Sinh viên DTU",
            quote: docPages[1].text,
          },
        ],
      },
    ];

    for (const chip of [UI_CHIPS.explain, UI_CHIPS.confused]) {
      captured.length = 0;
      const res = await answerQuestion(chip, priorHistory, false, AbortSignal.timeout(15000), true);
      assert.equal(res.status, "answered", `expected answered for "${chip}", got ${JSON.stringify(res)}`);
      const draftBody = captured.find((b) => Boolean(b.EVIDENCE));
      assert.ok(draftBody, `expected draft call for "${chip}"`);
      const ev = draftBody.EVIDENCE as { id: string; page: number; text: string }[];
      assert.ok(
        ev.some((e) => /^P\d+$/.test(e.id) && e.page === 2),
        `expected P* prior-cited page 2 chunk to be retained for "${chip}", got ${JSON.stringify(ev.map((e) => ({ id: e.id, page: e.page })))}`,
      );
      assert.equal(
        ev.some((e) => /^K\d/.test(e.id)),
        false,
        `must NOT inject K* continuation chunks that evict P* for "${chip}", got ${JSON.stringify(ev.map((e) => e.id))}`,
      );
      assert.ok(
        res.citations.some((c) => c.chunkId === `${docId}-p2`),
        `expected P* citation retained for "${chip}"`,
      );
    }
  } finally {
    for (const k of envKeys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    resetProviderHealthForTests();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
