import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import path from "node:path";
import { tmpdir } from "node:os";
import { getMigrations } from "better-auth/db/migration";
import type { ApprovedFaq } from "../rag/faq-answer";

const directory = await mkdtemp(path.join(tmpdir(), "dtu-faq-invalidation-"));
process.env.APP_DATA_DIR = directory;
process.env.DATABASE_URL = "";
delete process.env.DATABASE_URL_UNPOOLED;
delete process.env.VERCEL;
process.env.BETTER_AUTH_SECRET = "test-secret-only-1234567890123456789012345";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.EMAIL_OTP_ENABLED = "false";
process.env.RAG_LEXICAL_ONLY = "true";
for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];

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
    const first = input.EVIDENCE[0];
    if (!first) {
      out = { status: "insufficient", claims: [], followUp: "" };
    } else {
      const quote = first.text.slice(0, Math.min(200, first.text.length));
      out = {
        status: "answered",
        claims: [{ text: `Theo tài liệu: ${quote}`, evidence: [{ sourceId: first.id, quote }] }],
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
      id: "faq-invalidation-test",
      object: "chat.completion",
      created: 1,
      model: "fixture",
      choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
  );
});
mockServer.listen(0, "127.0.0.1");
await once(mockServer, "listening");
const mockAddr = mockServer.address();
if (!mockAddr || typeof mockAddr === "string") throw new Error("Missing mock port");
process.env.SAVEGATE_API_KEY = "fixture";
process.env.SAVEGATE_MODEL = "fixture";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${mockAddr.port}/v1`;

const { getAuth } = await import("../auth");
const { db, row, rows, now, id } = await import("../db");
const { publishRevision } = await import("../knowledge");
const { syncFaqReviewQueue } = await import("../faq-review");
const { getResource } = await import("../api/get");
const { postResource } = await import("../api/post");
const { patchResource } = await import("../api/patch");
const { deleteResource } = await import("../api/delete");
const { answerQuestion } = await import("../rag/answer");
const {
  approvedFaqAnswer,
  canonicalFaqPhrase,
  currentFaqAnswer,
  eligibleFaqs,
  faqIntentKind,
  faqScopeKey,
  matchesFaqQuestion,
} = await import("../rag/faq-answer");

const auth = getAuth();
await (await getMigrations(auth.options)).runMigrations();

const password = "test-password-123456";
const signup = await auth.api.signUpEmail({
  body: { email: "admin-faq@example.test", password, name: "Admin FAQ" },
});
await db().prepare("UPDATE user SET role='admin',emailVerified=1 WHERE id=?").run(signup.user.id);
const signin = await auth.api.signInEmail({
  body: { email: "admin-faq@example.test", password },
  asResponse: true,
});
const adminCookie = signin.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");

function req(resource: string, method = "GET", body?: object) {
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

test("paraphrase and abbreviation matching preserves scope, intent, and bare 'ky' guard", () => {
  assert.equal(faqScopeKey("đăng ký 2 môn ở đâu?"), "2");
  assert.ok(!faqScopeKey("đăng ký 2 môn ở đâu?").split(" ").includes("hk2"));
  assert.equal(faqScopeKey("đk hp k29 kỳ 2 ở đâu?"), "hk2 k29");
  assert.equal(faqIntentKind("Cho em hỏi đk hp K29 hk2 ở đâu ạ?"), "where");
  assert.equal(faqIntentKind("Hạn nộp học phí HK2 khi nào?"), "when");
  assert.equal(faqIntentKind("Mức học phí CNTT K29 bao nhiêu?"), "fee");
  assert.equal(
    canonicalFaqPhrase("Cho em hỏi đk hp K29 hk2 ở đâu ạ?"),
    "dang ky hoc phan k29 hk2 o dau",
  );

  const k29Faq: ApprovedFaq = {
    id: "faq-k29-hk2",
    question: "K29 đăng ký học phần học kỳ II ở đâu?",
    answer: "Sinh viên K29 đăng ký trên cổng myDTU.",
    chunk_id: "c1",
    document_id: "d1",
    revision_id: "r1",
    title: "Hướng dẫn ĐKHP học kỳ II cho khóa K29",
    version: 1,
    page: 1,
    page_end: 1,
    section: "Đăng ký học phần",
    text: "Sinh viên K29 đăng ký học phần trên cổng myDTU.",
    scope: "Sinh viên K29",
    source_url: "https://mydtu.duytan.edu.vn/",
    issued_on: "2026-01-01",
    effective_from: "2026-01-01",
    effective_until: "2099-12-31",
  };

  // Paraphrase + abbreviation + polite wrapper hits the K29 FAQ.
  const hit = currentFaqAnswer("Cho em hỏi dkhp K29 kỳ 2 chỗ nào ạ?", [k29Faq], "2026-12-18");
  assert.equal(hit?.status, "answered");
  assert.equal(hit?.reason, "approved_faq");
  assert.equal(hit?.citations[0].chunkId, "c1");

  // Bare 'đăng ký 2 môn' must NOT match HK2.
  assert.equal(currentFaqAnswer("đăng ký 2 môn ở đâu?", [k29Faq], "2026-12-18"), null);
  // Conflicting intent or modifier must NOT match.
  assert.equal(currentFaqAnswer("K29 đăng ký học phần học kỳ II khi nào?", [k29Faq], "2026-12-18"), null);
  assert.equal(currentFaqAnswer("K29 hủy đăng ký học phần học kỳ II ở đâu?", [k29Faq], "2026-12-18"), null);

  // Source title/scope cohort conflict refuses match even when FAQ question itself omits cohort.
  const titleScopedFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-title-k29",
    question: "Đăng ký học phần ở đâu?",
    title: "Thông báo ĐKHP dành cho K29",
    scope: "Khóa K29",
  };
  assert.equal(matchesFaqQuestion(titleScopedFaq, "K30 đăng ký học phần ở đâu?"), false);
  assert.equal(matchesFaqQuestion(titleScopedFaq, "Đăng ký học phần ở đâu?"), true);

  // Ambiguous multi-FAQ matches are rejected.
  assert.equal(
    approvedFaqAnswer("dkhp K29 kỳ 2 ở đâu?", [k29Faq, { ...k29Faq, id: "faq-dup", answer: "Khác" }]),
    null,
  );

  // Opposite-polarity / negation pairs must NEVER match each other.
  const enoughCreditsFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-polarity-1",
    question: "Đủ tín chỉ có được xét tốt nghiệp không?",
    title: "Quy định xét tốt nghiệp",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(enoughCreditsFaq, "Không đủ tín chỉ có được xét tốt nghiệp không?"), false);

  const paidTuitionFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-polarity-2",
    question: "Đã đóng học phí thì có cần nộp minh chứng không?",
    title: "Thông báo nộp học phí",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(paidTuitionFaq, "Chưa đóng học phí thì có cần nộp minh chứng không?"), false);

  const regProcedureFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-polarity-3",
    question: "Thủ tục đăng ký học phần như thế nào?",
    title: "Hướng dẫn đăng ký học phần",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(regProcedureFaq, "Làm sao khi chưa đăng ký học phần?"), false);

  const feeExemptionFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-polarity-4",
    question: "Sinh viên được miễn giảm học phí đúng không?",
    title: "Chính sách miễn giảm học phí",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(feeExemptionFaq, "Sinh viên không được miễn giảm học phí đúng không?"), false);

  const forgotFeeFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-polarity-5",
    question: "Đóng học phí thì sao?",
    title: "Thông báo nộp học phí",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(forgotFeeFaq, "Quên đóng học phí thì sao?"), false);

  // SEMESTER_RE must normalize 'kỳ 2' in 'Học phí kỳ 2 thì sao?' to 'hk2' while keeping 'đăng ký 2 môn thì sao?' out of 'hk2'.
  assert.equal(faqScopeKey("Học phí kỳ 2 thì sao?"), "hk2");
  assert.equal(faqScopeKey("đăng ký 2 môn thì sao?"), "2");
  const hk2TuitionFaq: ApprovedFaq = {
    ...k29Faq,
    id: "faq-hk2-tuition",
    question: "Học phí kỳ 2 thế nào?",
    title: "Thông báo học phí học kỳ II",
    scope: "Sinh viên đại học chính quy",
  };
  assert.equal(matchesFaqQuestion(hk2TuitionFaq, "Học phí kỳ 2 thì sao?"), true);
});

test("boundary rule & automatic invalidation lifecycle (revision_changed, source_expired, cohort_mismatch, source_archived)", async () => {
  const ts = now();
  const docId = id();
  const rev1 = id();
  const rev2 = id();
  const chunk1 = id();
  const chunk2 = id();

  await db()
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, "Thông báo ĐKHP K29", "Đăng ký học phần", "upload", "Khóa K29", rev1, ts, ts);
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev1, docId, 1, "sha1", "sources/r1.txt", "text/plain", "Thông báo ĐKHP K29", "Khóa K29", "published", ts, "2026-01-01", "2026-01-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev2, docId, 2, "sha2", "sources/r2.txt", "text/plain", "Thông báo ĐKHP K29", "Khóa K29", "ready", ts, "2026-02-01", "2026-02-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(chunk1, rev1, docId, 1, 1, "Mục 1", "Sinh viên K29 đăng ký học phần qua myDTU.", "dang ky hoc phan k29 mydtu", "{}");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(chunk2, rev2, docId, 1, 1, "Mục 1", "Sinh viên K29 đăng ký học phần qua cổng mới myDTU.", "dang ky hoc phan k29 mydtu", "{}");

  const { id: faqId } = (await postResource(
    req("admin/faqs", "POST", {
      question: "K29 đăng ký học phần ở đâu?",
      answer: "Sinh viên K29 đăng ký học phần qua myDTU.",
      topic: "Đăng ký học phần",
      sourceChunk: chunk1,
      status: "published",
    }),
  )) as { id: string };

  // Boundary rule: K30 student query refuses K29 FAQ without deactivating it.
  const eligibleBefore = await eligibleFaqs();
  assert.equal(currentFaqAnswer("K30 đăng ký học phần ở đâu?", eligibleBefore, "2026-12-18"), null);
  await syncFaqReviewQueue("2026-12-18");
  const afterBoundary = await row<{ status: string }>("SELECT status FROM faqs WHERE id=?", faqId);
  assert.equal(afterBoundary?.status, "published");

  // 1) revision_changed when publishing rev2.
  await publishRevision(rev2, signup.user.id);
  const revChanged = await row<{
    status: string;
    invalidation_reason: string | null;
    invalidated_at: string | null;
    invalidated_revision_id: string | null;
  }>("SELECT status,invalidation_reason,invalidated_at,invalidated_revision_id FROM faqs WHERE id=?", faqId);
  assert.equal(revChanged?.status, "needs_review");
  assert.equal(revChanged?.invalidation_reason, "revision_changed");
  assert.ok(revChanged?.invalidated_at);
  assert.equal(revChanged?.invalidated_revision_id, rev2);
  assert.ok(!(await eligibleFaqs()).some((f) => f.id === faqId));
  const auditRows = await rows<{ action: string; detail: string }>(
    "SELECT action,detail FROM audit WHERE entity_id=? AND action='faq.auto_invalidated'",
    faqId,
  );
  assert.equal(auditRows.length, 1);
  assert.equal(JSON.parse(auditRows[0].detail).reason, "revision_changed");

  // Re-publish against chunk2 clears invalidation columns.
  await postResource(
    req("admin/faqs", "POST", {
      id: faqId,
      question: "K29 đăng ký học phần ở đâu?",
      answer: "Sinh viên K29 đăng ký học phần qua cổng mới myDTU.",
      topic: "Đăng ký học phần",
      sourceChunk: chunk2,
      status: "published",
    }),
  );
  const republished = await row<{
    status: string;
    invalidation_reason: string | null;
    invalidated_at: string | null;
    invalidated_revision_id: string | null;
  }>("SELECT status,invalidation_reason,invalidated_at,invalidated_revision_id FROM faqs WHERE id=?", faqId);
  assert.equal(republished?.status, "published");
  assert.equal(republished?.invalidation_reason, null);
  assert.equal(republished?.invalidated_at, null);
  assert.equal(republished?.invalidated_revision_id, null);

  // 2) source_expired via PATCH /api/app/admin/revisions/:id/validity.
  await patchResource(
    req(`admin/revisions/${rev2}/validity`, "PATCH", {
      issuedOn: "2025-01-01",
      effectiveFrom: "2025-01-01",
      effectiveUntil: "2025-12-31",
      scopeKey: "",
    }),
  );
  const adminFaqs = (await getResource(req("admin/faqs"))) as Array<{
    id: string;
    status: string;
    invalidationReason?: string | null;
    invalidatedAt?: string | null;
    invalidatedRevisionId?: string | null;
  }>;
  const expiredFaq = adminFaqs.find((f) => f.id === faqId);
  assert.equal(expiredFaq?.status, "needs_review");
  assert.equal(expiredFaq?.invalidationReason, "source_expired");
  assert.ok(expiredFaq?.invalidatedAt);
  assert.equal(expiredFaq?.invalidatedRevisionId, rev2);

  // Restore validity and re-publish for cohort_mismatch test.
  await patchResource(
    req(`admin/revisions/${rev2}/validity`, "PATCH", {
      issuedOn: "2026-01-01",
      effectiveFrom: "2026-01-01",
      effectiveUntil: "2099-12-31",
      scopeKey: "",
    }),
  );
  await postResource(
    req("admin/faqs", "POST", {
      id: faqId,
      question: "K29 đăng ký học phần ở đâu?",
      answer: "Sinh viên K29 đăng ký học phần qua cổng mới myDTU.",
      topic: "Đăng ký học phần",
      sourceChunk: chunk2,
      status: "published",
    }),
  );

  // 3) cohort_mismatch when active source revision scope shifts to K30.
  await db()
    .prepare("UPDATE revisions SET title_snapshot=?,scope_snapshot=? WHERE id=?")
    .run("Thông báo ĐKHP K30", "Khóa K30", rev2);
  await syncFaqReviewQueue("2026-12-18");
  const cohortMismatch = await row<{ status: string; invalidation_reason: string | null }>(
    "SELECT status,invalidation_reason FROM faqs WHERE id=?",
    faqId,
  );
  assert.equal(cohortMismatch?.status, "needs_review");
  assert.equal(cohortMismatch?.invalidation_reason, "cohort_mismatch");

  // Restore K29 scope and re-publish for source_archived test.
  await db()
    .prepare("UPDATE revisions SET title_snapshot=?,scope_snapshot=? WHERE id=?")
    .run("Thông báo ĐKHP K29", "Khóa K29", rev2);
  await postResource(
    req("admin/faqs", "POST", {
      id: faqId,
      question: "K29 đăng ký học phần ở đâu?",
      answer: "Sinh viên K29 đăng ký học phần qua cổng mới myDTU.",
      topic: "Đăng ký học phần",
      sourceChunk: chunk2,
      status: "published",
    }),
  );

  // 4) source_archived via DELETE /api/app/admin/documents/:id.
  await deleteResource(req(`admin/documents/${docId}`, "DELETE"));
  const archived = await row<{ status: string; invalidation_reason: string | null }>(
    "SELECT status,invalidation_reason FROM faqs WHERE id=?",
    faqId,
  );
  assert.equal(archived?.status, "needs_review");
  assert.equal(archived?.invalidation_reason, "source_archived");
});

test("answerQuestion/resolveAnswer auto-invalidates stale FAQ into needs_review and falls back to source retrieval", async () => {
  const ts = now();
  const docId = id();
  const rev1 = id();
  const rev2 = id();
  const chunk1 = id();
  const chunk2 = id();
  const faqId = id();

  await db()
    .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(docId, "Hướng dẫn đăng ký học phần K29", "Đăng ký học phần", "upload", "Khóa K29", rev1, ts, ts);
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev1, docId, 1, "e2e-sha1", "sources/e2e1.txt", "text/plain", "Hướng dẫn đăng ký học phần K29", "Khóa K29", "published", ts, "2026-01-01", "2026-01-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(rev2, docId, 2, "e2e-sha2", "sources/e2e2.txt", "text/plain", "Hướng dẫn đăng ký học phần K29", "Khóa K29", "published", ts, "2026-02-01", "2026-02-01", "2099-12-31");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(chunk1, rev1, docId, 1, 1, "Mục 1", "Sinh viên K29 đăng ký học phần qua myDTU bản cũ.", "sinh vien k29 dang ky hoc phan qua mydtu ban cu", "{}");
  await db()
    .prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)")
    .run(chunk1, "sinh vien k29 dang ky hoc phan qua mydtu ban cu");
  await db()
    .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
    .run(chunk2, rev2, docId, 1, 1, "Mục 1", "Sinh viên K29 đăng ký học phần qua cổng thông tin sinh viên myDTU mới.", "sinh vien k29 dang ky hoc phan qua cong thong tin sinh vien mydtu moi", "{}");
  await db()
    .prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)")
    .run(chunk2, "sinh vien k29 dang ky hoc phan qua cong thong tin sinh vien mydtu moi");
  await db()
    .prepare(
      "INSERT INTO faqs(id,question,answer,topic,source_chunk,status,updated_by,updated_at,invalidation_reason,invalidated_at,invalidated_revision_id) VALUES(?,?,?,?,?,?,?,?,NULL,NULL,NULL)",
    )
    .run(faqId, "K29 đăng ký học phần ở đâu?", "FAQ cũ: đăng ký trên myDTU bản cũ.", "Đăng ký học phần", chunk1, "published", signup.user.id, ts);

  // Valid FAQ serves paraphrased query without hitting the model.
  modelCalls = 0;
  const faqHit = await answerQuestion("Cho em hỏi dkhp K29 ở đâu ạ?", [], false, AbortSignal.timeout(15000));
  assert.equal(faqHit.status, "answered");
  assert.equal(faqHit.reason, "approved_faq");
  assert.equal(faqHit.citations[0]?.chunkId, chunk1);
  assert.equal(modelCalls, 0);

  // Switch active_revision directly (leaving FAQ status='published' until answerQuestion runs).
  await db().prepare("UPDATE revisions SET status='superseded' WHERE id=?").run(rev1);
  await db().prepare("UPDATE documents SET active_revision=? WHERE id=?").run(rev2, docId);

  const fallbackHit = await answerQuestion("Cho em hỏi dkhp K29 ở đâu ạ?", [], false, AbortSignal.timeout(15000));
  const invalidatedFaq = await row<{
    status: string;
    invalidation_reason: string | null;
    invalidated_revision_id: string | null;
  }>("SELECT status,invalidation_reason,invalidated_revision_id FROM faqs WHERE id=?", faqId);

  assert.equal(invalidatedFaq?.status, "needs_review");
  assert.equal(invalidatedFaq?.invalidation_reason, "revision_changed");
  assert.equal(invalidatedFaq?.invalidated_revision_id, rev2);
  assert.equal(fallbackHit.status, "answered");
  assert.notEqual(fallbackHit.reason, "approved_faq");
  assert.ok(modelCalls > 0);
  assert.equal(fallbackHit.citations[0]?.chunkId, chunk2);
  assert.equal(fallbackHit.citations[0]?.revisionId, rev2);
});

test.after(async () => {
  mockServer.closeAllConnections();
  mockServer.close();
  await db().close();
  await rm(directory, { recursive: true, force: true });
});
