import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// Dùng cơ sở dữ liệu tạm để không đọc hoặc sửa dữ liệu của người dùng thật.
const directory = await mkdtemp(path.join(tmpdir(), "dtu-admin-review-"));
process.env.APP_DATA_DIR = directory;
delete process.env.DATABASE_URL;
const { db, row } = await import("../../BE/db");
const { reviewAnswer, adminAuditPage, updateAuditTrace, deleteAuditTrace } = await import("../../BE/admin-audit");
const connection = db();
await connection
  .prepare(
    "INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES (?,?,?,?,?)",
  )
  .run("conversation", "student", "Test", "2026-01-01", "2026-01-01");
await connection
  .prepare(
    "INSERT INTO traces(id,user_id,conversation_id,question,status,created_at) VALUES (?,?,?,?,?,?)",
  )
  .run(
    "trace",
    "student",
    "conversation",
    "Câu hỏi riêng",
    "answered",
    "2026-01-01",
  );
await connection
  .prepare(
    "INSERT INTO messages(id,conversation_id,role,content,status,trace_id,created_at,citations_json) VALUES (?,?,?,?,?,?,?,?)",
  )
  .run(
    "answer",
    "conversation",
    "assistant",
    "Câu trả lời riêng",
    "answered",
    "trace",
    "2026-01-01",
    JSON.stringify([
      { id: "1", title: "Quy định học vụ", quote: "Nội dung nguồn" },
    ]),
  );

test("xem câu trả lời ghi nhật ký mã lượt mà không sao chép nội dung", async () => {
  assert.equal(
    (await reviewAnswer("trace", "admin")).answer,
    "Câu trả lời riêng",
  );
  assert.equal(
    (await reviewAnswer("trace", "admin")).citations[0].title,
    "Quy định học vụ",
  );
  const event = await row<{
    action: string;
    entity_id: string;
    detail: string;
  }>(
    "SELECT action,entity_id,detail FROM audit WHERE actor_id=? LIMIT 1",
    "admin",
  );
  assert.deepEqual(event, {
    action: "question.answer_viewed",
    entity_id: "trace",
    detail: "{}",
  });
});
test("chat exposes stored response time and scopes it to the conversation owner", async () => {
  const { conversationDetail } = await import("../chat");
  await connection.prepare("UPDATE traces SET latency_ms=? WHERE id=?").run(1275, "trace");
  assert.equal((await conversationDetail("conversation", "student")).messages[0].response_ms, 1275);
  await assert.rejects(conversationDetail("conversation", "unknown"), /Không tìm thấy hội thoại/);
});

test("diagnostics survive the conversation and filter the administrator's history", async () => {
  const { traceWithDiagnostic } = await import("../answer-diagnostic");
  const { conversationDetail } = await import("../chat");
  const diagnostic = { kind: "source_missing" as const, missing: "Lịch giai đoạn 1" };
  await connection.prepare("UPDATE traces SET status='insufficient',reason=? WHERE id=?")
    .run(traceWithDiagnostic("exam_schedule_scoped;web:not_needed", diagnostic), "trace");
  assert.deepEqual((await conversationDetail("conversation", "student")).messages[0].diagnostic, diagnostic);
  const matches = await adminAuditPage(new URLSearchParams("view=questions&diagnostic=source_missing"));
  assert.equal(matches.total, 1);
  assert.equal(matches.traces[0].reason, "exam_schedule_scoped;web:not_needed");
  assert.deepEqual(matches.traces[0].diagnostic, diagnostic);
  assert.equal((await adminAuditPage(new URLSearchParams("view=questions&diagnostic=ai_unavailable"))).total, 0);
  assert.equal((await adminAuditPage(new URLSearchParams("view=questions&diagnostic=unclassified"))).total, 0);
});

test("admin can update and delete an audit history trace", async () => {
  await connection
    .prepare("INSERT INTO traces(id,user_id,conversation_id,question,status,created_at) VALUES (?,?,?,?,?,?)")
    .run("trace-edit", "student", "conversation", "Câu hỏi cũ", "insufficient", "2026-01-02");
  await connection
    .prepare("INSERT INTO messages(id,conversation_id,role,content,status,trace_id,created_at,citations_json) VALUES (?,?,?,?,?,?,?,?)")
    .run("answer-edit", "conversation", "assistant", "Câu trả lời cũ", "insufficient", "trace-edit", "2026-01-02", "[]");

  const updated = await updateAuditTrace("trace-edit", "admin", {
    question: "Câu hỏi đã sửa",
    status: "answered",
    answer: "Câu trả lời đã cập nhật",
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.question, "Câu hỏi đã sửa");
  assert.equal(updated.status, "answered");

  const reviewed = await reviewAnswer("trace-edit", "admin");
  assert.equal(reviewed.answer, "Câu trả lời đã cập nhật");
  assert.equal(reviewed.status, "answered");

  const deleted = await deleteAuditTrace("trace-edit", "admin");
  assert.equal(deleted.ok, true);
  await assert.rejects(reviewAnswer("trace-edit", "admin"), /Không tìm thấy/);
});

test("ẩn cả câu hỏi và câu trả lời khi hội thoại đã xóa", async () => {
  await connection
    .prepare("UPDATE conversations SET deleted_at=? WHERE id=?")
    .run("2026-01-02", "conversation");
  await assert.rejects(reviewAnswer("trace", "admin"), /Không tìm thấy/);
  assert.equal(
    (await adminAuditPage(new URLSearchParams("view=questions"))).total,
    0,
  );
});
test.after(async () => {
  await connection.close();
  await rm(directory, { recursive: true, force: true });
});
