// Black-box acceptance tests for R4b (Paraphrased/Abbreviated Fast-FAQ & Automatic Review-Queue Invalidation).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { getMigrations } from "better-auth/db/migration";
import type { ApprovedFaq } from "../rag/faq-answer";

const tempDir = await mkdtemp(path.join(tmpdir(), "dtu-acceptance-r4b-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
delete process.env.DATABASE_URL_UNPOOLED;
delete process.env.VERCEL;
process.env.BETTER_AUTH_SECRET = "acceptance-r4b-secret-12345678901234567890";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.EMAIL_OTP_ENABLED = "false";
process.env.RAG_LEXICAL_ONLY = "true";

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

let modelCalls = 0;
const mockServer = createServer(async (request, response) => {
  modelCalls += 1;
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const messages = JSON.parse(raw).messages as { role: string; content: unknown }[];
  const user = messages.findLast((m) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : "";
  let input: {
    question?: string;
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
      requirements: [{ requirement: "Answer from cited evidence.", addressed: true }],
      checks: (input.claims ?? []).map((_, index) => ({
        index,
        supported: true,
        reason: "Supported by source.",
      })),
    };
  } else if (input.EVIDENCE) {
    const first =
      input.EVIDENCE.find((e) => /phúc khảo|phuc khao/i.test(`${e.title} ${e.text}`)) ??
      input.EVIDENCE[0];
    if (!first) {
      out = { status: "insufficient", claims: [], followUp: "" };
    } else {
      const quote = first.text.slice(0, Math.min(200, first.text.length));
      out = {
        status: "answered",
        claims: [{ text: `Theo nguồn mới: ${quote}`, evidence: [{ sourceId: first.id, quote }] }],
        followUp: "",
      };
    }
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
  response.writeHead(200, { "content-type": "application/json" });
  response.end(
    JSON.stringify({
      id: "r4b-accept",
      object: "chat.completion",
      created: 1,
      model: "r4b-accept-model",
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  );
});

mockServer.listen(0, "127.0.0.1");
await once(mockServer, "listening");
const mockAddr = mockServer.address();
if (!mockAddr || typeof mockAddr === "string") throw new Error("Missing mock port");

process.env.AI_PRIMARY_PROVIDER = "savegate";
process.env.AI_DISABLE_GATEWAY_FALLBACK = "false";
process.env.SAVEGATE_API_KEY = "r4b-accept-key";
process.env.SAVEGATE_MODEL = "r4b-accept-model";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${mockAddr.port}/v1`;
delete process.env.SAVEGATE_FAST_MODEL;
delete process.env.SAVEGATE_FALLBACK_MODELS;
delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.XKIRO_API_KEY;
delete process.env.LLM_HARD_MODEL;

const { getAuth } = await import("../auth");
const { db, row, rows, now, id } = await import("../db");
const { publishRevision } = await import("../knowledge");
const { syncFaqReviewQueue } = await import("../faq-review");
const { getResource } = await import("../api/get");
const { postResource } = await import("../api/post");
const { patchResource } = await import("../api/patch");
const { deleteResource } = await import("../api/delete");
const { answerQuestion } = await import("../rag/answer");
const { resetProviderHealthForTests } = await import("../rag/model");
const {
  approvedFaqAnswer,
  canonicalFaqPhrase,
  currentFaqAnswer,
  eligibleFaqs,
  faqIntentKind,
  faqScopeKey,
  lookupApprovedFaq,
} = await import("../rag/faq-answer");
const { statusLabels } = await import("../../FE/lib/api-client");

resetProviderHealthForTests();

const auth = getAuth();
await (await getMigrations(auth.options)).runMigrations();

const password = "acceptance-password-123456";
const signup = await auth.api.signUpEmail({
  body: { email: "admin-r4b@example.test", password, name: "Admin R4b" },
});
await db().prepare("UPDATE user SET role='admin',emailVerified=1 WHERE id=?").run(signup.user.id);
const signin = await auth.api.signInEmail({
  body: { email: "admin-r4b@example.test", password },
  asResponse: true,
});
const adminCookie = signin.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");

function adminReq(resource: string, method = "GET", body?: object) {
  return new Request(`http://localhost:3000/api/app/${resource}`, {
    method,
    headers: {
      cookie: adminCookie,
      origin: "http://localhost:3000",
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

// ============================================================================
// 1. Paraphrase / Abbreviation Matching, Bare 'ky' Guard, Ambiguity, & Boundary
// ============================================================================

test("R4b acceptance: paraphrase/abbreviation matching normalizes terms, preserves bare 'ky' guard, and rejects ambiguity/intent conflicts", () => {
  assert.equal(canonicalFaqPhrase("Ad ơi cho em hỏi đk hp K29 kỳ 2 ở chỗ nào ạ?"), "dang ky hoc phan k29 hk2 o dau");
  assert.equal(faqScopeKey("đk hp k29 hk ii ở đâu?"), "hk2 k29");
  assert.equal(faqScopeKey("đăng ký 2 môn ở đâu?"), "2");
  assert.equal(faqIntentKind("Hạn nộp học phí HK2 khi nào?"), "when");
  assert.equal(faqIntentKind("Mức hp CNTT K29 bn?"), "fee");
  assert.equal(faqIntentKind("Cho hỏi đkhp K29 kỳ 2 tại đâu?"), "where");

  const faq: ApprovedFaq = {
    id: "faq-r4b-1",
    question: "Sinh viên K29 đăng ký học phần học kỳ II ở đâu?",
    answer: "Sinh viên K29 thực hiện trên cổng myDTU.",
    chunk_id: "chunk-r4b-1",
    document_id: "doc-r4b-1",
    revision_id: "rev-r4b-1",
    title: "Thông báo đăng ký học phần HK II cho K29",
    version: 1,
    page: 1,
    page_end: 1,
    section: "Hướng dẫn",
    text: "Sinh viên K29 đăng ký học phần trên cổng myDTU.",
    scope: "Khóa K29",
    source_url: "https://mydtu.duytan.edu.vn/",
    issued_on: "2026-01-01",
    effective_from: "2026-01-01",
    effective_until: "2099-12-31",
  };

  // Paraphrase + abbreviation + polite prefix/suffix hits
  const hit = currentFaqAnswer("Em muốn hỏi dkhp K29 hk2 tại đâu ạ?", [faq], "2026-12-18");
  assert.equal(hit?.status, "answered");
  assert.equal(hit?.reason, "approved_faq");
  assert.equal(hit?.citations[0]?.chunkId, "chunk-r4b-1");

  // Bare 'đăng ký 2 môn' must NOT match HK2
  assert.equal(currentFaqAnswer("đăng ký 2 môn ở đâu?", [faq], "2026-12-18"), null);
  // Different intent / critical modifier / cohort must NOT match
  assert.equal(currentFaqAnswer("K29 đăng ký học phần học kỳ II khi nào?", [faq], "2026-12-18"), null);
  assert.equal(currentFaqAnswer("K29 rút học phần học kỳ II ở đâu?", [faq], "2026-12-18"), null);
  assert.equal(currentFaqAnswer("K30 dkhp hk2 ở đâu?", [faq], "2026-12-18"), null);

  // Ambiguous multi-FAQ hit must return null
  assert.equal(
    approvedFaqAnswer("dkhp K29 kỳ 2 ở đâu?", [faq, { ...faq, id: "faq-r4b-dup", answer: "Khác" }]),
    null,
  );
});

// ============================================================================
// 2. Lifecycle Invalidation (revision_changed, source_expired, cohort_mismatch, source_archived) & Re-Publish
// ============================================================================

test("R4b acceptance: boundary preservation + automatic deactivation into needs_review across all 4 reasons and re-publish clearing", async () => {
  const ts = now();
  const docId = id();
  const rev1 = id();
  const rev2 = id();
  const c1 = id();
  const c2 = id();

  await db()
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, "Thông báo nộp học phí K29", "Học phí", "upload", "Khóa K29", rev1, ts, ts);
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev1, docId, 1, "r4b-s1", "sources/r1.txt", "text/plain", "Thông báo nộp học phí K29", "Khóa K29", "published", ts, "2026-01-01", "2026-01-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev2, docId, 2, "r4b-s2", "sources/r2.txt", "text/plain", "Thông báo nộp học phí K29", "Khóa K29", "ready", ts, "2026-02-01", "2026-02-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(c1, rev1, docId, 1, 1, "Mục 1", "Sinh viên K29 nộp học phí qua VietinBank.", "nop hoc phi k29 vietinbank", "{}");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(c2, rev2, docId, 1, 1, "Mục 1", "Sinh viên K29 nộp học phí qua cổng thanh toán mới.", "nop hoc phi k29 cong thanh toan moi", "{}");

  const { id: faqId } = (await postResource(
    adminReq("admin/faqs", "POST", {
      question: "K29 nộp học phí ở đâu?",
      answer: "Sinh viên K29 nộp học phí qua VietinBank.",
      topic: "Học phí",
      sourceChunk: c1,
      status: "published",
    }),
  )) as { id: string };

  // Boundary rule: K30 student query returns null WITHOUT deactivating K29 FAQ
  assert.equal(currentFaqAnswer("K30 nộp học phí ở đâu?", await eligibleFaqs(), "2026-12-18"), null);
  await syncFaqReviewQueue("2026-12-18");
  assert.equal((await row<{ status: string }>("SELECT status FROM faqs WHERE id=?", faqId))?.status, "published");

  // 1) revision_changed via publishRevision
  await publishRevision(rev2, signup.user.id);
  const r1 = await row<{ status: string; invalidation_reason: string | null; invalidated_revision_id: string | null }>(
    "SELECT status,invalidation_reason,invalidated_revision_id FROM faqs WHERE id=?",
    faqId,
  );
  assert.equal(r1?.status, "needs_review");
  assert.equal(r1?.invalidation_reason, "revision_changed");
  assert.equal(r1?.invalidated_revision_id, rev2);
  assert.ok((await rows("SELECT id FROM audit WHERE entity_id=? AND action='faq.auto_invalidated'", faqId)).length >= 1);

  // Re-publish against c2 clears invalidation columns
  await postResource(
    adminReq("admin/faqs", "POST", {
      id: faqId,
      question: "K29 nộp học phí ở đâu?",
      answer: "Sinh viên K29 nộp học phí qua cổng thanh toán mới.",
      topic: "Học phí",
      sourceChunk: c2,
      status: "published",
    }),
  );
  const cleared = await row<{ status: string; invalidation_reason: string | null; invalidated_at: string | null; invalidated_revision_id: string | null }>(
    "SELECT status,invalidation_reason,invalidated_at,invalidated_revision_id FROM faqs WHERE id=?",
    faqId,
  );
  assert.equal(cleared?.status, "published");
  assert.equal(cleared?.invalidation_reason, null);
  assert.equal(cleared?.invalidated_at, null);
  assert.equal(cleared?.invalidated_revision_id, null);

  // 2) source_expired via PATCH validity + GET /api/app/admin/faqs
  await patchResource(
    adminReq(`admin/revisions/${rev2}/validity`, "PATCH", {
      issuedOn: "2025-01-01",
      effectiveFrom: "2025-01-01",
      effectiveUntil: "2025-12-31",
      scopeKey: "",
    }),
  );
  const list = (await getResource(adminReq("admin/faqs"))) as Array<{
    id: string;
    status: string;
    invalidationReason?: string | null;
    invalidatedRevisionId?: string | null;
  }>;
  const expired = list.find((f) => f.id === faqId);
  assert.equal(expired?.status, "needs_review");
  assert.equal(expired?.invalidationReason, "source_expired");
  assert.equal(expired?.invalidatedRevisionId, rev2);

  // Restore validity and re-publish
  await patchResource(
    adminReq(`admin/revisions/${rev2}/validity`, "PATCH", {
      issuedOn: "2026-01-01",
      effectiveFrom: "2026-01-01",
      effectiveUntil: "2099-12-31",
      scopeKey: "",
    }),
  );
  await postResource(
    adminReq("admin/faqs", "POST", {
      id: faqId,
      question: "K29 nộp học phí ở đâu?",
      answer: "Sinh viên K29 nộp học phí qua cổng thanh toán mới.",
      topic: "Học phí",
      sourceChunk: c2,
      status: "published",
    }),
  );

  // 3) cohort_mismatch
  await db().prepare("UPDATE revisions SET title_snapshot=?,scope_snapshot=? WHERE id=?").run("Thông báo nộp học phí K31", "Khóa K31", rev2);
  await syncFaqReviewQueue("2026-12-18");
  const cohortRow = await row<{ status: string; invalidation_reason: string | null }>("SELECT status,invalidation_reason FROM faqs WHERE id=?", faqId);
  assert.equal(cohortRow?.status, "needs_review");
  assert.equal(cohortRow?.invalidation_reason, "cohort_mismatch");

  // Restore scope and re-publish
  await db().prepare("UPDATE revisions SET title_snapshot=?,scope_snapshot=? WHERE id=?").run("Thông báo nộp học phí K29", "Khóa K29", rev2);
  await postResource(
    adminReq("admin/faqs", "POST", {
      id: faqId,
      question: "K29 nộp học phí ở đâu?",
      answer: "Sinh viên K29 nộp học phí qua cổng thanh toán mới.",
      topic: "Học phí",
      sourceChunk: c2,
      status: "published",
    }),
  );

  // 4) source_archived via DELETE document
  await deleteResource(adminReq(`admin/documents/${docId}`, "DELETE"));
  const archRow = await row<{ status: string; invalidation_reason: string | null }>("SELECT status,invalidation_reason FROM faqs WHERE id=?", faqId);
  assert.equal(archRow?.status, "needs_review");
  assert.equal(archRow?.invalidation_reason, "source_archived");
});

// ============================================================================
// 3. Source-Retrieval Fallback + Non-Mutating lookupApprovedFaq Compatibility
// ============================================================================

test("R4b acceptance: lookupApprovedFaq stays non-mutating while answerQuestion auto-invalidates stale FAQ and falls back to retrieval", async () => {
  const ts = now();
  const docId = id();
  const rev1 = id();
  const rev2 = id();
  const c1 = id();
  const c2 = id();
  const faqId = id();

  await db()
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, "Quy định phúc khảo K29", "Phúc khảo", "upload", "Khóa K29", rev1, ts, ts);
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev1, docId, 1, "fb-sha1", "sources/fb1.txt", "text/plain", "Quy định phúc khảo K29", "Khóa K29", "published", ts, "2026-01-01", "2026-01-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev2, docId, 2, "fb-sha2", "sources/fb2.txt", "text/plain", "Quy định phúc khảo K29", "Khóa K29", "published", ts, "2026-02-01", "2026-02-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(c1, rev1, docId, 1, 1, "Mục 1", "Sinh viên K29 nộp đơn phúc khảo tại phòng Khảo thí bản cũ.", "sinh vien k29 nop don phuc khao tai phong khao thi ban cu", "{}");
  await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(c1, "sinh vien k29 nop don phuc khao tai phong khao thi ban cu");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(c2, rev2, docId, 1, 1, "Mục 1", "Sinh viên K29 nộp đơn phúc khảo trực tuyến trên cổng myDTU mới.", "sinh vien k29 nop don phuc khao truc tuyen tren cong mydtu moi", "{}");
  await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(c2, "sinh vien k29 nop don phuc khao truc tuyen tren cong mydtu moi");
  await db()
    .prepare(
      "INSERT INTO faqs(id,question,answer,topic,source_chunk,status,updated_by,updated_at,invalidation_reason,invalidated_at,invalidated_revision_id) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,NULL)",
    )
    .run(faqId, "K29 nộp đơn phúc khảo ở đâu?", "FAQ cũ: nộp trực tiếp tại phòng Khảo thí.", "Phúc khảo", c1, "published", signup.user.id, ts);

  // Fast-path hits without calling model
  modelCalls = 0;
  const fastHit = await answerQuestion("Cho em hỏi K29 nộp đơn pk ở đâu ạ?", [], false, AbortSignal.timeout(15000));
  assert.equal(fastHit.reason, "approved_faq");
  assert.equal(modelCalls, 0);

  // Move active_revision to rev2 without running syncFaqReviewQueue directly
  await db().prepare("UPDATE revisions SET status='superseded' WHERE id=?").run(rev1);
  await db().prepare("UPDATE documents SET active_revision=? WHERE id=?").run(rev2, docId);

  // lookupApprovedFaq() MUST stay non-mutating (returns null without updating faqs.status)
  assert.equal(await lookupApprovedFaq("K29 nộp đơn phúc khảo ở đâu?"), null);
  assert.equal((await row<{ status: string }>("SELECT status FROM faqs WHERE id=?", faqId))?.status, "published");

  // answerQuestion() auto-invalidates into needs_review AND falls back to source retrieval (rev2/c2)
  resetProviderHealthForTests();
  const fallbackHit = await answerQuestion("Cho em hỏi K29 nộp đơn pk ở đâu ạ?", [], false, AbortSignal.timeout(15000));
  const after = await row<{ status: string; invalidation_reason: string | null; invalidated_revision_id: string | null }>(
    "SELECT status,invalidation_reason,invalidated_revision_id FROM faqs WHERE id=?",
    faqId,
  );
  assert.equal(after?.status, "needs_review");
  assert.equal(after?.invalidation_reason, "revision_changed");
  assert.equal(after?.invalidated_revision_id, rev2);
  assert.equal(fallbackHit.status, "answered");
  assert.notEqual(fallbackHit.reason, "approved_faq");
  assert.ok(modelCalls > 0);
  assert.equal(fallbackHit.citations[0]?.chunkId, c2);
  assert.equal(fallbackHit.citations[0]?.revisionId, rev2);
});

// ============================================================================
// 4. FE Contract & Review-Queue UI Checks
// ============================================================================

test("R4b acceptance: FE statusLabels and FAQ management/editor UI expose 'Cần rà soát' (needs_review) and invalidation reasons", async () => {
  assert.equal(statusLabels.needs_review, "Cần rà soát");

  const here = path.dirname(fileURLToPath(import.meta.url));
  const managementSrc = await readFile(path.resolve(here, "../../FE/features/faqs/management.tsx"), "utf8");
  const editorSrc = await readFile(path.resolve(here, "../../FE/features/faqs/editor.tsx"), "utf8");

  assert.match(managementSrc, /needs_review/);
  assert.match(managementSrc, /Cần rà soát/);
  assert.match(managementSrc, /invalidationReasonLabels/);
  assert.match(managementSrc, /revision_changed/);
  assert.match(managementSrc, /source_expired/);
  assert.match(managementSrc, /cohort_mismatch/);
  assert.match(managementSrc, /source_archived/);

  assert.match(editorSrc, /needs_review/);
  assert.match(editorSrc, /invalidationReasonLabels/);
  assert.match(editorSrc, /Cần rà soát/);
});

test.after(async () => {
  for (const k of envKeys) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  resetProviderHealthForTests();
  mockServer.closeAllConnections();
  mockServer.close();
  await db().close();
  await rm(tempDir, { recursive: true, force: true });
});
