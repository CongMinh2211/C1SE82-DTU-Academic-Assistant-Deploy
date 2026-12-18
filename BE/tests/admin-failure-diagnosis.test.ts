import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const directory = await mkdtemp(path.join(tmpdir(), "dtu-failure-diagnosis-"));
process.env.APP_DATA_DIR = directory;
delete process.env.DATABASE_URL;

const { db } = await import("../db");
const { adminAuditPage } = await import("../admin-audit");
const { traceWithDiagnostic, parseTraceReasonMarkers, buildFailureDiagnosis } = await import("../answer-diagnostic");
const { getRetrievalDiagnostics, qualitySnapshot, recordRetrievalDiagnostics, timeChatStage, withChatTiming } = await import("../rag/chat-timing");
const { failureCauseLabels } = await import("../../FE/lib/chat-quality");

const connection = db();

await connection
  .prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES (?,?,?,?,?)")
  .run("conv-1", "student-1", "Kiểm tra chẩn đoán", "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");

await connection
  .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
  .run("doc-mydtu", "Hướng dẫn sử dụng myDTU cho sinh viên", "mydtu", "pdf", "Sinh viên đại học", "rev-mydtu-1", "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");

await connection
  .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
  .run("rev-mydtu-1", "doc-mydtu", 1, "sha1", "/tmp/mydtu.pdf", "application/pdf", "Hướng dẫn sử dụng myDTU cho sinh viên", "Sinh viên đại học", "published", "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");

await connection
  .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES (?,?,?,?,?,?,?,?,?)")
  .run("chunk-mydtu-p25", "rev-mydtu-1", "doc-mydtu", 25, 26, "Đăng ký học phần", "Bước 1 vào myDTU chọn Đăng ký học phần", "buoc 1 vao mydtu chon dang ky hoc phan", "{}");

await connection
  .prepare("INSERT INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
  .run("doc-draft", "Thông báo học phí nháp", "tuition", "pdf", "HKII", null, "2026-12-01T00:00:00Z", "2026-12-01T00:00:00Z");

await connection
  .prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
  .run("rev-draft-1", "doc-draft", 1, "sha2", "/tmp/draft.pdf", "application/pdf", "Thông báo học phí nháp", "HKII", "ready", "2026-12-01T00:00:00Z");

await connection
  .prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES (?,?,?,?,?,?,?,?,?)")
  .run("chunk-unpublished", "rev-draft-1", "doc-draft", 1, 1, "Học phí", "Nội dung nháp", "noi dung nhap", "{}");

test("recordRetrievalDiagnostics merges fetchedPages, availableScopes, missingScope and qualitySnapshot persists validation/review errors", async () => {
  let snapshot: ReturnType<typeof qualitySnapshot> | undefined;
  await withChatTiming("req-merge-1", async (timing) => {
    recordRetrievalDiagnostics({
      queryCount: 1,
      matchedPublished: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", page: 25, score: 0.09 }],
      fetchedPages: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26], revisionId: "rev-mydtu-1" }],
      availableScopes: ["Học kỳ I năm 2026-2027"],
    });
    recordRetrievalDiagnostics({
      fetchedPages: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [27, 26, 28] }],
      availableScopes: ["Học kỳ I năm 2026-2027", "Khóa K30"],
      missingScope: "Học kỳ II năm 2026-2027",
      outcome: "found_doc_missing_passage",
    });
    timing.status = "insufficient";
    timing.reason = "grounding_rejected";
    timing.validationErrors = ["claim_0:url_not_in_cited_sources"];
    timing.reviewFailed = [{ index: 0, reason: "URL không thuộc tài liệu được trích dẫn" }];
    const diag = getRetrievalDiagnostics();
    assert.deepEqual(diag?.fetchedPages, [
      { title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26, 27, 28], revisionId: "rev-mydtu-1" },
    ]);
    assert.deepEqual(diag?.availableScopes, ["Học kỳ I năm 2026-2027", "Khóa K30"]);
    assert.equal(diag?.missingScope, "Học kỳ II năm 2026-2027");
    snapshot = qualitySnapshot(timing, { citations: 0, verified: false });
  });

  assert.deepEqual(snapshot?.validationErrors, ["claim_0:url_not_in_cited_sources"]);
  assert.deepEqual(snapshot?.reviewFailed, [{ index: 0, reason: "URL không thuộc tài liệu được trích dẫn" }]);
  assert.equal(snapshot?.suspectedStage, "verification");
});

test("parseTraceReasonMarkers parses ;review JSON containing semicolons and trailing ;validation markers", () => {
  const raw = traceWithDiagnostic(
    'insufficient;web:not_requested;coverage:none;review:{"attempt":2,"complete":false,"failed":[{"index":0,"reason":"URL sai; không khớp nguồn"}]};validation:claim_0:url_not_in_cited_sources,claim_1:missing_or_invalid_quote',
    { kind: "source_gap", missing: "Thiếu dữ liệu" },
  );
  const parsed = parseTraceReasonMarkers(raw);
  assert.equal(parsed.baseReason, "insufficient");
  assert.equal(parsed.diagnostic?.kind, "source_gap");
  assert.equal(parsed.review?.complete, false);
  assert.deepEqual(parsed.review?.failed, [{ index: 0, reason: "URL sai; không khớp nguồn" }]);
  assert.deepEqual(parsed.validationErrors, ["claim_0:url_not_in_cited_sources", "claim_1:missing_or_invalid_quote"]);
});

test("adminAuditPage classifies all 4 failure causes with legacy fallback and precedence", async () => {
  // 1. document_not_found
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "trace-not-found",
      "student-1",
      "conv-1",
      "Thông báo học phí HKII 2026-2027?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-unpublished", score: 0.42 }]),
      "ai-provider",
      640,
      traceWithDiagnostic("no_evidence;web:not_requested;coverage:none", {
        kind: "source_missing",
        scope: "HKII 2026-2027",
        missing: "Chưa có thông báo học phí HKII 2026-2027",
      }),
      JSON.stringify({
        spans: [{ stage: "search", step: "indexed_documents", ms: 45, failed: false }],
        usage: [],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [],
          filteredReasons: { unpublished: 1 },
          unpublishedMatches: [{ title: "Thông báo học phí nháp", status: "ready" }],
          availableScopes: ["HKI 2026-2027"],
          missingScope: "HKII 2026-2027",
          outcome: "unpublished_pending",
        },
      }),
      "2026-12-01T01:00:00Z",
    );

  // 2. right_file_missing_pages
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "trace-missing-pages",
      "student-1",
      "conv-1",
      "Kiểm tra đăng ký thành công trên myDTU ở đâu?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-mydtu-p25", score: 0.81 }]),
      "ai-provider",
      1420,
      traceWithDiagnostic("insufficient;web:not_requested;coverage:none;validation:missing_documented_result_list", {
        kind: "source_gap",
        missing: "Thiếu trang xác nhận kết quả đăng ký",
      }),
      JSON.stringify({
        spans: [
          { stage: "search", step: "indexed_documents", ms: 120, failed: false },
          { stage: "ai", step: "grounded_draft", ms: 800, failed: false },
          { stage: "verify", step: "citation_contract", ms: 20, failed: false },
        ],
        usage: [],
        validationErrors: ["missing_documented_result_list"],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", page: 25, pageEnd: 26, score: 0.088 }],
          fetchedPages: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26], revisionId: "rev-mydtu-1" }],
          filteredReasons: {},
          unpublishedMatches: [],
          outcome: "found_doc_missing_passage",
        },
      }),
      "2026-12-01T02:00:00Z",
    );

  // 3. sufficient_sources_wrong_draft (legacy trace: quality_json = NULL, reason starts with 'insufficient' + ;review:{complete:false,...})
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "trace-wrong-draft-legacy",
      "student-1",
      "conv-1",
      "Đăng ký học phần myDTU bước nào?",
      "insufficient",
      JSON.stringify([{ chunkId: "chunk-mydtu-p25", score: 0.79 }]),
      "ai-provider",
      2350,
      traceWithDiagnostic(
        'insufficient;web:not_requested;coverage:none;review:{"attempt":2,"complete":false,"failed":[{"index":0,"reason":"Link không thuộc nguồn trích dẫn"}]}',
        { kind: "source_gap" },
      ),
      null,
      "2026-12-01T03:00:00Z",
    );

  // 4. model_call_error (precedence over matchedDocs > 0)
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "trace-model-error",
      "student-1",
      "conv-1",
      "Hướng dẫn myDTU chi tiết",
      "error",
      JSON.stringify([{ chunkId: "chunk-mydtu-p25", score: 0.9 }]),
      "ai-provider",
      9500,
      traceWithDiagnostic("chat_timeout", { kind: "processing_failed" }),
      JSON.stringify({
        spans: [
          { stage: "search", step: "indexed_documents", ms: 95, failed: false },
          { stage: "ai", step: "grounded_draft", ms: 9200, failed: true, error: "timeout" },
        ],
        usage: [],
        retrievalDiagnostics: {
          queryCount: 1,
          matchedPublished: [{ title: "Hướng dẫn sử dụng myDTU cho sinh viên", page: 25, score: 0.09 }],
          filteredReasons: {},
          unpublishedMatches: [],
        },
        suspectedStage: "provider",
      }),
      "2026-12-01T04:00:00Z",
    );

  // 5. answered trace should NOT include failureDiagnosis
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,retrieval_json,model,latency_ms,reason,quality_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run(
      "trace-answered",
      "student-1",
      "conv-1",
      "Câu hỏi đã trả lời",
      "answered",
      "[]",
      "ai-provider",
      500,
      "grounded;web:not_requested;coverage:none",
      null,
      "2026-12-01T05:00:00Z",
    );

  const page = await adminAuditPage(new URLSearchParams("view=questions&page=1"));
  assert.equal(page.total, 5);

  const byId = new Map(page.traces.map((t) => [t.id, t]));

  const answered = byId.get("trace-answered")!;
  assert.equal(answered.failureDiagnosis, undefined);

  const notFound = byId.get("trace-not-found")!;
  assert.equal(notFound.failureDiagnosis?.cause, "document_not_found");
  assert.equal(notFound.failureDiagnosis?.label, failureCauseLabels.document_not_found);
  assert.equal(notFound.failureDiagnosis?.label, "không tìm được tài liệu");
  assert.deepEqual(notFound.failureDiagnosis?.retrievedDocuments, []);
  assert.match(notFound.failureDiagnosis?.summary ?? "", /HKII 2026-2027/);
  assert.match(notFound.failureDiagnosis?.summary ?? "", /Thông báo học phí nháp/);

  const missingPages = byId.get("trace-missing-pages")!;
  assert.equal(missingPages.failureDiagnosis?.cause, "right_file_missing_pages");
  assert.equal(missingPages.failureDiagnosis?.label, "tìm đúng file nhưng thiếu trang");
  assert.deepEqual(missingPages.failureDiagnosis?.retrievedDocuments, [
    { title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26], score: 0.088 },
  ]);
  assert.deepEqual(missingPages.failureDiagnosis?.fetchedPages, [
    { title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26] },
  ]);
  assert.equal(missingPages.failureDiagnosis?.stageTimings.searchMs, 120);
  assert.equal(missingPages.failureDiagnosis?.stageTimings.aiMs, 800);
  assert.equal(missingPages.failureDiagnosis?.stageTimings.verifyMs, 20);
  assert.equal(missingPages.failureDiagnosis?.stageTimings.totalMs, 1420);
  assert.equal(missingPages.failureDiagnosis?.stageTimings.steps.length, 3);

  const wrongDraft = byId.get("trace-wrong-draft-legacy")!;
  assert.equal(wrongDraft.failureDiagnosis?.cause, "sufficient_sources_wrong_draft");
  assert.equal(wrongDraft.failureDiagnosis?.label, "có đủ nguồn nhưng bản nháp sai");
  assert.deepEqual(wrongDraft.failureDiagnosis?.retrievedDocuments, [
    { title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26], score: 0.79 },
  ]);
  assert.deepEqual(wrongDraft.failureDiagnosis?.fetchedPages, [
    { title: "Hướng dẫn sử dụng myDTU cho sinh viên", pages: [25, 26] },
  ]);
  assert.match(wrongDraft.failureDiagnosis?.summary ?? "", /Link không thuộc nguồn trích dẫn/);

  const modelError = byId.get("trace-model-error")!;
  assert.equal(modelError.failureDiagnosis?.cause, "model_call_error");
  assert.equal(modelError.failureDiagnosis?.label, "lỗi gọi model");
  assert.equal(modelError.failureDiagnosis?.stageTimings.aiMs, 9200);
  assert.equal(modelError.failureDiagnosis?.stageTimings.steps[1]?.failed, true);
  assert.equal(modelError.failureDiagnosis?.stageTimings.steps[1]?.error, "timeout");
});

test("citation_contract verification step failing does not trigger model_call_error", async () => {
  const diagnosis = buildFailureDiagnosis({
    status: "insufficient",
    rawReason: "invalid_evidence;web:not_requested;coverage:none",
    latencyMs: 900,
    quality: {
      spans: [
        { stage: "search", step: "indexed_documents", ms: 50, failed: false },
        { stage: "ai", step: "grounded_draft", ms: 400, failed: false },
        { stage: "verify", step: "citation_contract", ms: 5, failed: true, error: "invalid_output" },
      ],
      validationErrors: ["claim_0:url_not_in_cited_sources"],
      retrievalDiagnostics: {
        queryCount: 1,
        matchedPublished: [{ title: "Quy định học vụ", page: 3, score: 0.1 }],
        filteredReasons: {},
        unpublishedMatches: [],
      },
    },
  });
  assert.equal(diagnosis?.cause, "sufficient_sources_wrong_draft");
});

test("chat-timing preserves retrievalDiagnostics and reviewFailed on failed answer inside withChatTiming", async (t) => {
  t.mock.method(console, "info", () => {});
  let traceRecord: ReturnType<typeof qualitySnapshot> | undefined;
  await withChatTiming("req-chat-timing-1", async (timing) => {
    await timeChatStage("search", "indexed_documents", async () => "ok");
    recordRetrievalDiagnostics({
      queryCount: 1,
      matchedPublished: [{ title: "Quy chế đào tạo", page: 4, score: 0.08 }],
      fetchedPages: [{ title: "Quy chế đào tạo", pages: [4, 5], revisionId: "rev-1" }],
    });
    timing.status = "insufficient";
    timing.reason = "insufficient";
    timing.reviewFailed = [{ index: 0, reason: "Trích dẫn không chứng minh được nhận định" }];
    traceRecord = qualitySnapshot(timing, { citations: 0, verified: false });
  });
  const diagnosis = buildFailureDiagnosis({
    status: "insufficient",
    rawReason: "insufficient;web:not_requested;coverage:none",
    latencyMs: 500,
    quality: traceRecord,
  });
  assert.equal(diagnosis?.cause, "sufficient_sources_wrong_draft");
  assert.deepEqual(diagnosis?.fetchedPages, [{ title: "Quy chế đào tạo", pages: [4, 5] }]);
});

test("recovered plan timeout and aborted hedge backup do not falsely trigger model_call_error", async () => {
  const diagnosis = buildFailureDiagnosis({
    status: "insufficient",
    rawReason: "invalid_evidence;web:not_needed;coverage:none;validation:claim_2:missing_source",
    latencyMs: 42000,
    quality: {
      spans: [
        { stage: "ai", step: "plan:xkiro", ms: 10002, failed: true, error: "timeout" },
        { stage: "ai", step: "plan:gemini", ms: 3500, failed: true, error: "timeout" },
        { stage: "search", step: "indexed_documents", ms: 300, failed: false },
        { stage: "ai", step: "grounded_draft:xkiro", ms: 18000, failed: false },
        { stage: "ai", step: "grounded_draft:xkiro-fallback-1", ms: 3800, failed: true, error: "aborted" },
      ],
      validationErrors: ["claim_2:missing_source"],
      retrievalDiagnostics: {
        queryCount: 1,
        matchedPublished: [{ title: "Mô tả môn học CMU", page: 1, score: 0.12 }],
        filteredReasons: {},
        unpublishedMatches: [],
      },
    },
  });
  assert.equal(diagnosis?.cause, "sufficient_sources_wrong_draft");
});

test("history-audit.tsx renders 'Vì sao câu này thất bại?' section and failure details", async () => {
  const source = await readFile(path.join(process.cwd(), "FE/features/audit/history-audit.tsx"), "utf8");
  assert.match(source, /Vì sao câu này thất bại\?/);
  assert.match(source, /t\.failureDiagnosis\.label/);
  assert.match(source, /t\.failureDiagnosis\.summary/);
  assert.match(source, /t\.failureDiagnosis\.retrievedDocuments/);
  assert.match(source, /t\.failureDiagnosis\.fetchedPages/);
  assert.match(source, /t\.failureDiagnosis\.stageTimings/);
});

test.after(async () => {
  await connection.close();
  await rm(directory, { recursive: true, force: true });
});
