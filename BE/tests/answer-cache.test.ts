// Black-box acceptance tests for BE/rag/answer-cache.ts (Turn-1 caching, follow-up chip caching, corpus invalidation, safety exclusions).
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { Turn } from "../rag/dialogue";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-answer-cache-test-"));
const savedEnv = {
  APP_DATA_DIR: process.env.APP_DATA_DIR,
  DATABASE_URL: process.env.DATABASE_URL,
  RAG_LEXICAL_ONLY: process.env.RAG_LEXICAL_ONLY,
  ANSWER_CACHE: process.env.ANSWER_CACHE,
  AI_PRIMARY_PROVIDER: process.env.AI_PRIMARY_PROVIDER,
  AI_DISABLE_GATEWAY_FALLBACK: process.env.AI_DISABLE_GATEWAY_FALLBACK,
  SAVEGATE_BASE_URL: process.env.SAVEGATE_BASE_URL,
  SAVEGATE_API_KEY: process.env.SAVEGATE_API_KEY,
  SAVEGATE_MODEL: process.env.SAVEGATE_MODEL,
  SAVEGATE_FAST_MODEL: process.env.SAVEGATE_FAST_MODEL,
  SAVEGATE_FALLBACK_MODELS: process.env.SAVEGATE_FALLBACK_MODELS,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  XKIRO_API_KEY: process.env.XKIRO_API_KEY,
  LLM_HARD_MODEL: process.env.LLM_HARD_MODEL,
};

process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
process.env.RAG_LEXICAL_ONLY = "true";
process.env.ANSWER_CACHE = "1";

const { db } = await import("../db");
const { answerQuestion } = await import("../rag/answer");
const { clearAnswerCache, responseAnswerCache } = await import("../rag/answer-cache");
const { resetProviderHealthForTests } = await import("../rag/model");
const { normalize } = await import("../rag/parser");

const connection = db();

let modelCalls = 0;
let mockMode: "normal" | "insufficient" | "error" | "clarification" = "normal";

const server = createServer(async (req, res) => {
  modelCalls += 1;
  let raw = "";
  for await (const chunk of req) raw += chunk;

  if (mockMode === "error") {
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "fixture unavailable" } }));
    return;
  }

  const parsed = JSON.parse(raw);
  const messages = parsed.messages as { role: string; content: string | { text: string }[] }[];
  const userMsg = messages.findLast((m) => m.role === "user");
  const content = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(content);
  } catch {
    /* ignore */
  }

  let out: unknown;
  if (body.ALL_EVIDENCE) {
    out = {
      complete: true,
      followUpSafe: true,
      requirements: body.purpose === "illustrative_example" ? [] : [{ requirement: "Answer from cited source", addressed: true }],
      checks: ((body.claims as unknown[]) ?? []).map((_, index) => ({ index, supported: true, reason: "Supported." })),
    };
  } else if (body.EVIDENCE) {
    if (mockMode === "insufficient") {
      out = { status: "insufficient", claims: [], followUp: "Tài liệu chưa nêu đủ dữ kiện cụ thể." };
    } else {
      const ev = body.EVIDENCE as { id: string; text: string }[];
      const target = ev[0];
      const qNorm = normalize(String(body.question ?? ""));
      const prefix = qNorm.includes("vi du")
        ? "Ví dụ minh họa (giả định): "
        : qNorm.includes("giai thich") || qNorm.includes("chua hieu")
          ? "Giải thích cụ thể hơn: "
          : "Hướng dẫn theo tài liệu: ";
      out = {
        status: "answered",
        claims: [{ text: `${prefix}${target.text}`, evidence: [{ sourceId: target.id, passage: true }] }],
        followUp: "",
      };
    }
  } else if (typeof body.reply === "string" && body.kind === "dialogue") {
    out = { allowed: true, reason: "Safe clarification." };
  } else if (mockMode === "clarification") {
    out = {
      mode: "clarification",
      relation: "new",
      tool: "dialogue",
      reply: "Bạn đang hỏi cho khóa tuyển sinh nào?",
      context: { topic: "học vụ", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: String(body.question ?? ""),
      searchQueries: [],
    };
  } else {
    out = {
      mode: "lookup",
      relation: Array.isArray(body.history) && body.history.length > 0 ? "continue" : "new",
      tool: "documents",
      reply: "",
      context: { topic: "học vụ", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: String(body.question ?? ""),
      searchQueries: [String(body.question ?? "")],
    };
  }

  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      id: "answer-cache-test",
      object: "chat.completion",
      created: 1,
      model: "answer-cache-model",
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  );
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
const addr = server.address();
if (!addr || typeof addr === "string") throw new Error("Missing mock port");

process.env.AI_PRIMARY_PROVIDER = "savegate";
process.env.AI_DISABLE_GATEWAY_FALLBACK = "false";
process.env.SAVEGATE_API_KEY = "cache-test-key";
process.env.SAVEGATE_MODEL = "answer-cache-model";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
delete process.env.SAVEGATE_FAST_MODEL;
delete process.env.SAVEGATE_FALLBACK_MODELS;
delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.XKIRO_API_KEY;
delete process.env.LLM_HARD_MODEL;
resetProviderHealthForTests();

async function seedDoc(opts: {
  id: string;
  revId?: string;
  version?: number;
  title: string;
  text: string;
  updatedAt?: string;
}) {
  const revId = opts.revId ?? `${opts.id}-rev`;
  const updatedAt = opts.updatedAt ?? "2026-01-01";
  await connection
    .prepare(
      "INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(opts.id, opts.title, "Học vụ", "upload", "Sinh viên DTU", revId, "2026-01-01", updatedAt);
  await connection
    .prepare(
      "INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,published_at,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      revId,
      opts.id,
      opts.version ?? 1,
      `sha-${revId}`,
      "doc.pdf",
      "application/pdf",
      opts.title,
      "Sinh viên DTU",
      `https://files01.duytan.edu.vn/${revId}.pdf`,
      "published",
      updatedAt,
      updatedAt,
      "2026-01-01",
      "2099-12-31",
    );
  const chunkId = `${revId}-p1`;
  const norm = normalize(`${opts.title}\n${opts.text}`);
  await connection
    .prepare(
      "INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)",
    )
    .run(chunkId, revId, opts.id, 1, 1, "Mục 1", opts.text, norm, "{}");
  await connection.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, norm);
  return { revId, chunkId };
}

async function clearAllData() {
  await connection.prepare("DELETE FROM faqs").run();
  await connection.prepare("DELETE FROM chunks_fts").run();
  await connection.prepare("DELETE FROM chunks").run();
  await connection.prepare("DELETE FROM revisions").run();
  await connection.prepare("DELETE FROM documents").run();
}

test.beforeEach(async () => {
  clearAnswerCache();
  await clearAllData();
  modelCalls = 0;
  mockMode = "normal";
  process.env.ANSWER_CACHE = "1";
  resetProviderHealthForTests();
});

test.afterEach(() => {
  clearAnswerCache();
});

test.after(async () => {
  clearAnswerCache();
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetProviderHealthForTests();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await connection.close();
  rmSync(tempDir, { recursive: true, force: true });
});

test("1. Turn-1 KB caching hits cache on repeat call and isolates returned object mutations", async () => {
  await seedDoc({
    id: "reg-guide",
    title: "Hướng dẫn đăng ký học phần myDTU",
    text: "Bước 1: Đăng nhập myDTU, chọn Học tập -> Đăng ký môn học và nhấn Đăng ký.",
  });

  const first = await answerQuestion("Cách đăng ký học phần?", [], false, AbortSignal.timeout(15000));
  assert.equal(first.status, "answered");
  assert.equal(first.citations.length, 1);
  assert.equal(first.citations[0].documentId, "reg-guide");
  const callsAfterFirst = modelCalls;
  assert.ok(callsAfterFirst >= 1, "first call must invoke mock LLM");

  // Mutate the returned answer object aggressively; cached entry must stay intact.
  const originalContent = first.content;
  const originalTitle = first.citations[0].title;
  first.content = "MUTATED_BY_CALLER";
  first.citations[0].title = "CORRUPTED_TITLE";
  first.citations.push({ ...first.citations[0], id: "99", chunkId: "fake" });

  const second = await answerQuestion("Cách đăng ký học phần?", [], false, AbortSignal.timeout(15000));
  assert.equal(modelCalls, callsAfterFirst, "second Turn-1 call must hit cache without calling LLM");
  assert.equal(second.status, "answered");
  assert.equal(second.content, originalContent);
  assert.equal(second.citations.length, 1);
  assert.equal(second.citations[0].title, originalTitle);
  assert.equal(second.citations[0].documentId, "reg-guide");
});

test("2. Follow-up chips cache by anchor+reply and miss when prior reply or anchor changes", async () => {
  const seeded = await seedDoc({
    id: "reg-chip-doc",
    title: "Hướng dẫn đăng ký học phần myDTU",
    text: "Sinh viên chọn lớp học phần trên cổng myDTU, nhập mã xác nhận và kiểm tra kết quả.",
  });

  const baseCitation = {
    id: "1",
    chunkId: seeded.chunkId,
    documentId: "reg-chip-doc",
    revisionId: seeded.revId,
    title: "Hướng dẫn đăng ký học phần myDTU",
    version: 1,
    page: 1,
    pageEnd: 1,
    section: "Mục 1",
    scope: "Sinh viên DTU",
    quote: "Sinh viên chọn lớp học phần trên cổng myDTU, nhập mã xác nhận và kiểm tra kết quả.",
  };

  const historyWithA1: Turn[] = [
    { role: "user", content: "Cách đăng ký học phần?" },
    { role: "assistant", status: "answered", content: "Đăng nhập myDTU và chọn lớp học phần [1].", citations: [baseCitation] },
  ];

  const chips = [
    "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
    "Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.",
    "Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.",
  ];

  for (const chip of chips) {
    const before = modelCalls;
    const first = await answerQuestion(chip, historyWithA1, false, AbortSignal.timeout(15000));
    assert.equal(first.status, "answered", `chip failed: ${chip}`);
    assert.ok(first.citations.length >= 1);
    const afterFirst = modelCalls;
    assert.ok(afterFirst > before, `first call for chip must hit LLM: ${chip}`);

    const second = await answerQuestion(chip, historyWithA1, false, AbortSignal.timeout(15000));
    assert.equal(modelCalls, afterFirst, `second call for chip must hit cache: ${chip}`);
    assert.equal(second.content, first.content);
    assert.deepEqual(second.citations, first.citations);
  }

  // Changing prior assistant reply/anchor must miss cache and invoke LLM cleanly.
  const historyWithA2: Turn[] = [
    { role: "user", content: "Cách đăng ký học phần?" },
    {
      role: "assistant",
      status: "answered",
      content: "Nội dung câu trả lời đã thay đổi ở lượt trước [1].",
      citations: [baseCitation],
    },
  ];
  const beforeChanged = modelCalls;
  const miss = await answerQuestion(chips[0], historyWithA2, false, AbortSignal.timeout(15000));
  assert.equal(miss.status, "answered");
  assert.ok(modelCalls > beforeChanged, "changed prior reply must miss cache");

  // Clicking chips in a different sequence (after an earlier explain chip reply in the same chat) still hits cache.
  const historyAfterExplain: Turn[] = [
    ...historyWithA1,
    { role: "user", content: chips[0] },
    { role: "assistant", status: "answered", content: "Giải thích cụ thể hơn ở lượt trước [1].", citations: [baseCitation] },
  ];
  const beforeReordered = modelCalls;
  const reorderedHit = await answerQuestion(chips[2], historyAfterExplain, false, AbortSignal.timeout(15000));
  assert.equal(reorderedHit.status, "answered");
  assert.equal(modelCalls, beforeReordered, "follow-up chip must hit cache regardless of earlier chip order");
});

test("3. Corpus version invalidation clears cached Turn-1 and follow-up answers on revision or FAQ publish", async () => {
  const rev1 = await seedDoc({
    id: "hb-inv",
    revId: "hb-inv-rev1",
    version: 1,
    title: "Quy định học bổng khuyến khích học tập",
    text: "Mức học bổng khuyến khích học tập phiên bản 1 là 1000 đơn vị.",
    updatedAt: "2026-01-01",
  });

  // Populate Turn-1 cache
  const t1A = await answerQuestion("Quy định học bổng khuyến khích học tập?", [], false, AbortSignal.timeout(15000));
  assert.equal(t1A.status, "answered");
  assert.match(t1A.content, /1000 đơn vị/);
  const callsAfterT1 = modelCalls;
  await answerQuestion("Quy định học bổng khuyến khích học tập?", [], false, AbortSignal.timeout(15000));
  assert.equal(modelCalls, callsAfterT1);

  // Populate follow-up cache
  const historyRev1: Turn[] = [
    { role: "user", content: "Quy định học bổng khuyến khích học tập?" },
    { role: "assistant", status: "answered", content: t1A.content, citations: t1A.citations },
  ];
  const fuA = await answerQuestion(
    "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
    historyRev1,
    false,
    AbortSignal.timeout(15000),
  );
  assert.equal(fuA.status, "answered");
  const callsAfterFu = modelCalls;
  await answerQuestion(
    "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
    historyRev1,
    false,
    AbortSignal.timeout(15000),
  );
  assert.equal(modelCalls, callsAfterFu);

  // Publish revision 2 in SQLite -> must invalidate BOTH Turn-1 and follow-up cache entries
  await connection.prepare("UPDATE revisions SET status='superseded' WHERE id=?").run(rev1.revId);
  await connection.prepare("DELETE FROM chunks_fts WHERE id=?").run(rev1.chunkId);
  await connection.prepare("DELETE FROM chunks WHERE revision_id=?").run(rev1.revId);
  const rev2 = await seedDoc({
    id: "hb-inv",
    revId: "hb-inv-rev2",
    version: 2,
    title: "Quy định học bổng khuyến khích học tập",
    text: "Mức học bổng khuyến khích học tập phiên bản 2 là 2000 đơn vị.",
    updatedAt: "2026-02-01",
  });

  const beforeRev2T1 = modelCalls;
  const t1B = await answerQuestion("Quy định học bổng khuyến khích học tập?", [], false, AbortSignal.timeout(15000));
  assert.ok(modelCalls > beforeRev2T1, "Turn-1 cache must invalidate after revision publish");
  assert.equal(t1B.status, "answered");
  assert.match(t1B.content, /2000 đơn vị/);
  assert.equal(t1B.citations[0].revisionId, rev2.revId);

  const beforeRev2Fu = modelCalls;
  const fuB = await answerQuestion(
    "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
    historyRev1,
    false,
    AbortSignal.timeout(15000),
  );
  assert.ok(modelCalls > beforeRev2Fu, "follow-up cache must invalidate after revision publish");
  assert.equal(fuB.status, "answered");

  // Publishing an approved FAQ in SQLite must also invalidate Turn-1 cache
  await connection
    .prepare(
      "INSERT INTO faqs(id,question,answer,topic,source_chunk,status,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(
      "faq-hb-1",
      "Quy định học bổng khuyến khích học tập?",
      "FAQ đã duyệt: Mức học bổng khuyến khích là 2000 đơn vị.",
      "Học bổng",
      rev2.chunkId,
      "published",
      "admin-test",
      "2026-03-01",
    );

  const faqHit = await answerQuestion("Quy định học bổng khuyến khích học tập?", [], false, AbortSignal.timeout(15000));
  assert.equal(faqHit.status, "answered");
  assert.equal(faqHit.reason, "approved_faq", "publishing an FAQ must invalidate prior cached Turn-1 answer");
  assert.match(faqHit.content, /FAQ đã duyệt/);
});

test("4. Safety exclusions: insufficient, error, clarification, and documentOnly=true are never cached", async () => {
  await seedDoc({
    id: "safety-doc",
    title: "Quy định học vụ an toàn",
    text: "Quy định chung về thủ tục học vụ tại trường Đại học Duy Tân.",
  });

  // 4a. insufficient
  mockMode = "insufficient";
  const ins1 = await answerQuestion("Thủ tục ngoại lệ đặc biệt là gì?", [], false, AbortSignal.timeout(15000));
  assert.equal(ins1.status, "insufficient");
  const afterIns1 = modelCalls;
  const ins2 = await answerQuestion("Thủ tục ngoại lệ đặc biệt là gì?", [], false, AbortSignal.timeout(15000));
  assert.equal(ins2.status, "insufficient");
  assert.ok(modelCalls > afterIns1, "insufficient response must NOT be cached");
  assert.equal(responseAnswerCache.size, 0);

  // 4b. error (provider 503)
  mockMode = "error";
  const err1 = await answerQuestion("Thủ tục lỗi mạng xử lý sao?", [], false, AbortSignal.timeout(15000));
  assert.equal(err1.status, "error");
  const afterErr1 = modelCalls;
  const err2 = await answerQuestion("Thủ tục lỗi mạng xử lý sao?", [], false, AbortSignal.timeout(15000));
  assert.equal(err2.status, "error");
  assert.ok(modelCalls > afterErr1, "error response must NOT be cached");
  assert.equal(responseAnswerCache.size, 0);

  // 4c. clarification
  mockMode = "clarification";
  const clar1 = await answerQuestion("Quy định học vụ này áp dụng cho ai?", [], false, AbortSignal.timeout(15000));
  assert.equal(clar1.status, "clarification");
  const afterClar1 = modelCalls;
  const clar2 = await answerQuestion("Quy định học vụ này áp dụng cho ai?", [], false, AbortSignal.timeout(15000));
  assert.equal(clar2.status, "clarification");
  assert.ok(modelCalls > afterClar1, "clarification response must NOT be cached");
  assert.equal(responseAnswerCache.size, 0);

  // 4d. documentOnly = true
  mockMode = "normal";
  const docOnly1 = await answerQuestion("Quy định học vụ an toàn?", [], false, AbortSignal.timeout(15000), true);
  assert.equal(docOnly1.status, "answered");
  const afterDocOnly1 = modelCalls;
  const docOnly2 = await answerQuestion("Quy định học vụ an toàn?", [], false, AbortSignal.timeout(15000), true);
  assert.equal(docOnly2.status, "answered");
  assert.ok(modelCalls > afterDocOnly1, "documentOnly=true responses must NOT be cached or read from cache");
  assert.equal(responseAnswerCache.size, 0);
});
