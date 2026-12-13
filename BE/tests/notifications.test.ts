// Phiên thật + CSDL tạm + SMTP giả; không gửi thư hoặc đọc dữ liệu thật.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import nodemailer from "nodemailer";
import { getMigrations } from "better-auth/db/migration";

const directory = await mkdtemp(path.join(tmpdir(), "dtu-notifications-"));
process.env.APP_DATA_DIR = directory;
process.env.DATABASE_URL = "";
delete process.env.DATABASE_URL_UNPOOLED;
delete process.env.VERCEL;
process.env.BETTER_AUTH_SECRET = "test-secret-only-1234567890123456789012345";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.EMAIL_OTP_ENABLED = "false";
process.env.SMTP_HOST = "smtp.example.test";
process.env.SMTP_USER = "sender@example.test";
process.env.SMTP_PASSWORD = "test-only";
process.env.SMTP_FROM = "sender@example.test";
let failMail = false;
let delivered: { to: string; text: string; html: string }[] = [];
let deliveriesStarted = 0;
const originalTransport = nodemailer.createTransport;
nodemailer.createTransport = (() => ({
  async sendMail(mail: typeof delivered[number]) {
    deliveriesStarted++;
    if (failMail) throw new Error("private smtp error must not escape");
    delivered.push(mail);
  }, close() {},
})) as unknown as typeof nodemailer.createTransport;

const { getAuth } = await import("../auth");
const { db, row, id, now } = await import("../db");
const { feedbackEmailAvailable, notificationPreferences, saveNotificationPreferences, resolveFeedback, sendNextFeedbackNotification } = await import("../notifications");
const { getResource } = await import("../api/get");
const { patchResource } = await import("../api/patch");
const { postResource } = await import("../api/post");
const { feedbackResolvedMessage } = await import("../mail");
const auth = getAuth();
await (await getMigrations(auth.options)).runMigrations();
const password = "test-password-123456";
async function account(email: string, role = "user") {
  const value = await auth.api.signUpEmail({ body: { email, password, name: "Test account" } });
  await db().prepare("UPDATE user SET role=? WHERE id=?").run(role, value.user.id);
  const response = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  const cookie = response.headers.getSetCookie().map(v => v.split(";")[0]).join("; ");
  return { id: value.user.id, email, cookie };
}
const first = await account("first@example.test");
const second = await account("second@example.test");
const admin = await account("admin@example.test", "admin");
function request(resource: string, method = "GET", cookie = first.cookie, body?: object, origin = "http://localhost:3000") {
  return new Request(`http://localhost:3000/api/app/${resource}`, { method, headers: { cookie, origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
function status(code: number) { return (e: unknown) => (e as { status?: number }).status === code; }
async function feedback(owner = first.id) {
  const key = id();
  await db().prepare("INSERT INTO feedback(id,user_id,rating,category,content,created_at) VALUES(?,?,?,?,?,?)")
    .run(key, owner, 4, "Test", "Nội dung riêng không được gửi email", now());
  return key;
}
test.beforeEach(async () => {
  await db().prepare("DELETE FROM feedback_email_queue").run();
  await db().prepare("DELETE FROM feedback").run();
  await db().prepare("DELETE FROM user_notification_preferences").run();
  delivered = []; deliveriesStarted = 0; failMail = false;
  process.env.SMTP_HOST = "smtp.example.test";
});

test("API mặc định tắt, lưu riêng từng tài khoản và từ chối dữ liệu giả mạo", async () => {
  assert.deepEqual(await getResource(request("notification-preferences")), { feedback_email: false, email_available: true });
  assert.deepEqual(await patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: true })), { feedback_email: true, email_available: true });
  assert.equal((await notificationPreferences(first.id)).feedback_email, true);
  assert.equal((await notificationPreferences(second.id)).feedback_email, false);
  await assert.rejects(patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: "false" })), status(400));
  await assert.rejects(patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: true, user_id: second.id })), status(400));
  await assert.rejects(getResource(request("notification-preferences", "GET", "")), status(401));
  await assert.rejects(patchResource(request("notification-preferences", "PATCH", "", { feedback_email: true })), status(401));
  await assert.rejects(patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: true }, "https://other.example.test")), status(403));
});

test("Vercel chưa có worker: SMTP đủ vẫn không cho bật hoặc chạy gửi", async () => {
  const previous=process.env.VERCEL;
  process.env.VERCEL="1";
  try {
    assert.equal(feedbackEmailAvailable(),false);
    await assert.rejects(saveNotificationPreferences(first.id,true),status(503));
    assert.equal(await sendNextFeedbackNotification(),false);
    assert.equal(deliveriesStarted,0);
  } finally {
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL=previous;
  }
  assert.equal((await notificationPreferences(first.id)).feedback_email,false);
});

test("SMTP chưa cấu hình: báo không khả dụng, vẫn cho tắt và không mất kết quả phản hồi", async () => {
  await saveNotificationPreferences(first.id, true);
  delete process.env.SMTP_HOST;
  assert.deepEqual(await notificationPreferences(first.id), { feedback_email: true, email_available: false });
  await assert.rejects(patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: true })), status(503));
  const key = await feedback();
  await resolveFeedback(key, admin.id, "Kết quả đã được lưu");
  assert.equal(await sendNextFeedbackNotification(), false);
  assert.equal((await row<{ attempts: number }>("SELECT attempts FROM feedback_email_queue WHERE feedback_id=?", key))?.attempts, 0);
  await patchResource(request("notification-preferences", "PATCH", first.cookie, { feedback_email: false }));
  assert.equal(deliveriesStarted, 0);
  assert.equal((await row<{ status: string }>("SELECT status FROM feedback WHERE id=?", key))?.status, "resolved");
});

test("admin xử lý tạo đúng một email; owner xem chi tiết, người khác bị chặn", async () => {
  await saveNotificationPreferences(first.id, true);
  const key = await feedback();
  await assert.rejects(postResource(request(`admin/feedback/${key}`, "POST", first.cookie, { resolution: "Xử lý không được phép" })), status(403));
  await postResource(request(`admin/feedback/${key}`, "POST", admin.cookie, { resolution: "Kết quả riêng không đưa vào email" }));
  await assert.rejects(postResource(request(`admin/feedback/${key}`, "POST", admin.cookie, { resolution: "Thử giải quyết lần hai" })), status(409));
  assert.equal((await getResource(request(`feedback/${key}`)) as {id:string}).id, key);
  await assert.rejects(getResource(request(`feedback/${key}`, "GET", second.cookie)), status(404));
  await assert.rejects(getResource(request(`feedback/${key}`, "GET", "")), status(401));
  const outcomes = await Promise.all([sendNextFeedbackNotification(), sendNextFeedbackNotification()]);
  assert.deepEqual(outcomes.sort(), [false, true]);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].to, first.email);
  assert.ok(delivered[0].text.includes(`http://localhost:3000/sinh-vien/gop-y?feedback=${key}`));
  assert.ok(!delivered[0].text.includes("Kết quả riêng"));
  assert.ok(!delivered[0].html.includes("Nội dung riêng"));
  assert.equal((await row<{status:string}>("SELECT status FROM feedback_email_queue WHERE feedback_id=?",key))?.status,"sent");
  const record = await getResource(request(`admin/feedback/${key}`, "GET", admin.cookie)) as { email_status: string };
  assert.equal(record.email_status, "sent");
});

test("máy chủ Railway tự gửi thông báo sau khi quản trị lưu câu trả lời", async () => {
  await saveNotificationPreferences(first.id, true);
  const key = await feedback();
  const original = process.env.RAILWAY_ENVIRONMENT_ID;
  process.env.RAILWAY_ENVIRONMENT_ID = "test-railway-environment";
  try {
    await postResource(request(`admin/feedback/${key}`, "POST", admin.cookie, { resolution: "Đã xem và cập nhật nguồn." }));
    await assert.doesNotReject(async () => {
      const deadline = Date.now() + 2000;
      do {
        const status = await row<{ status: string }>("SELECT status FROM feedback_email_queue WHERE feedback_id=?", key);
        if (status?.status === "sent") return;
        await new Promise(resolve => setTimeout(resolve, 25));
      } while (Date.now() < deadline);
      throw new Error("Hàng đợi chưa gửi email");
    });
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].to, first.email);
    assert.match(delivered[0].text, /Góp ý của bạn đã được quản trị viên xử lý/);
  } finally {
    if (original === undefined) delete process.env.RAILWAY_ENVIRONMENT_ID;
    else process.env.RAILWAY_ENVIRONMENT_ID = original;
  }
});

test("mặc định không gửi và tắt sau khi xếp hàng hủy thư kể cả bật lại", async () => {
  const off = await feedback();
  await resolveFeedback(off, admin.id, "Đã xử lý trường hợp mặc định");
  assert.equal(await row("SELECT feedback_id FROM feedback_email_queue WHERE feedback_id=?", off), undefined);
  await saveNotificationPreferences(first.id, true);
  const key = await feedback();
  await resolveFeedback(key, admin.id, "Đã xử lý trước khi tắt");
  await saveNotificationPreferences(first.id, false);
  await saveNotificationPreferences(first.id, true);
  assert.equal(await sendNextFeedbackNotification(), false);
  assert.equal(deliveriesStarted, 0);
  assert.equal((await row<{status:string}>("SELECT status FROM feedback_email_queue WHERE feedback_id=?",key))?.status,"cancelled");
});

test("lỗi SMTP thử tối đa ba lần và không đảo ngược trạng thái đã xử lý", async () => {
  await saveNotificationPreferences(first.id, true);
  const key = await feedback();
  await resolveFeedback(key, admin.id, "Đã xử lý dù email lỗi");
  failMail = true;
  for (let attempt = 1; attempt <= 3; attempt++) {
    assert.equal(await sendNextFeedbackNotification(), true);
    const queued = await row<{status:string;attempts:number}>("SELECT status,attempts FROM feedback_email_queue WHERE feedback_id=?",key);
    assert.equal(queued?.attempts, attempt);
    assert.equal(queued?.status, attempt === 3 ? "failed" : "queued");
    if (attempt < 3) {
      assert.equal(await sendNextFeedbackNotification(),false);
      await db().prepare("UPDATE feedback_email_queue SET next_attempt_at=0 WHERE feedback_id=?").run(key);
    }
  }
  assert.equal(await sendNextFeedbackNotification(), false);
  assert.equal(deliveriesStarted, 3);
  assert.equal((await row<{status:string}>("SELECT status FROM feedback WHERE id=?",key))?.status,"resolved");
});

test("khôi phục job hết lease nhưng không gửi job đang có worker khác", async () => {
  await saveNotificationPreferences(first.id,true);
  const key=await feedback();
  await resolveFeedback(key,admin.id,"Đã xử lý để kiểm lease");
  await db().prepare("UPDATE feedback_email_queue SET status='sending',attempts=1,claim_token='old',lease_until=? WHERE feedback_id=?").run(Date.now()+60000,key);
  assert.equal(await sendNextFeedbackNotification(),false);
  await db().prepare("UPDATE feedback_email_queue SET lease_until=0 WHERE feedback_id=?").run(key);
  assert.equal(await sendNextFeedbackNotification(),true);
  assert.equal(delivered.length,1);
});

test("giao dịch hoàn tác kết quả và hàng đợi nếu ghi audit thất bại", async () => {
  await saveNotificationPreferences(first.id,true);
  const key=await feedback();
  const {db: localDb}=await import("../sqlite");
  localDb().exec("CREATE TRIGGER fail_feedback_audit BEFORE INSERT ON audit WHEN NEW.action='feedback.resolved' BEGIN SELECT RAISE(ABORT,'test failure'); END");
  try {
    await assert.rejects(resolveFeedback(key,admin.id,"Kết quả phải hoàn tác"));
    assert.equal((await row<{status:string}>("SELECT status FROM feedback WHERE id=?",key))?.status,"pending");
    assert.equal(await row("SELECT feedback_id FROM feedback_email_queue WHERE feedback_id=?",key),undefined);
  } finally { localDb().exec("DROP TRIGGER fail_feedback_audit"); }
});

test("kiểm tra lại tài khoản bị khóa trước khi gửi thư đang chờ", async () => {
  await saveNotificationPreferences(first.id,true);
  const key=await feedback();
  await resolveFeedback(key,admin.id,"Đã xử lý trước khi khóa");
  await db().prepare("UPDATE user SET banned=1 WHERE id=?").run(first.id);
  try {
    assert.equal(await sendNextFeedbackNotification(),true);
    assert.equal(deliveriesStarted,0);
    assert.equal((await row<{status:string}>("SELECT status FROM feedback_email_queue WHERE feedback_id=?",key))?.status,"cancelled");
  } finally { await db().prepare("UPDATE user SET banned=0 WHERE id=?").run(first.id); }
});

test("mẫu email escape URL và từ chối giao thức không an toàn", () => {
  const mail=feedbackResolvedMessage(first.email,'https://example.test/sinh-vien/gop-y?feedback=a&x="value"');
  assert.match(mail.html,/&amp;x=&quot;value&quot;/);
  assert.throws(()=>feedbackResolvedMessage(first.email,"javascript:alert(1)"));
});

test.after(async () => {
  nodemailer.createTransport=originalTransport;
  await db().close();
  await rm(directory,{recursive:true,force:true});
});

test("feedback quality review, telemetry and source-linked example approval are separated by role", async () => {
  const requestId = id();
  const conversation = await postResource(request("chat", "POST", first.cookie, {
    question: "xin chào", requestId, answerLanguage: "vi", useWeb: false,
  })) as { id: string };
  const message = await row<{ trace_id: string }>("SELECT trace_id FROM messages WHERE id=?", requestId);
  const trace = await row<{ quality_json: string }>("SELECT quality_json FROM traces WHERE id=?", message!.trace_id);
  assert.equal(JSON.parse(trace!.quality_json).citations, 0);
  assert.ok(conversation.id);
  await assert.rejects(getResource(request("admin/ai-quality")), status(403));
  const input = { messageId: requestId, rating: 2, category: "Mất ngữ cảnh",
    content: "Cần kiểm tra tình huống", expectedAnswer: "Ý kiến sinh viên chưa được duyệt" };
  await assert.rejects(postResource(request("feedback", "POST", second.cookie, input)), status(404));
  const { id: feedbackId } = await postResource(request("feedback", "POST", first.cookie, input)) as { id: string };
  const review = { scores: { intent: "pass", context: "fail" }, failureStage: "memory" };
  await assert.rejects(postResource(request("admin/feedback/" + feedbackId, "POST", first.cookie, { resolution: "Đã kiểm tra", review })), status(403));
  await postResource(request("admin/feedback/" + feedbackId, "POST", admin.cookie, { resolution: "Đã xem lại câu hỏi", review }));
  const record = await getResource(request("admin/feedback/" + feedbackId, "GET", admin.cookie)) as { expected_answer: string; quality_trace: unknown };
  assert.equal(record.expected_answer, input.expectedAnswer);
  assert.ok(record.quality_trace);
  const dashboard = await getResource(request("admin/ai-quality", "GET", admin.cookie)) as import("@/lib/chat-quality").QualitySummary;
  assert.deepEqual(dashboard.axis.context, { pass: 0, total: 1 });
  assert.deepEqual(dashboard.failureStages, [{ stage: "memory", count: 1 }]);
  assert.ok(dashboard.measured >= 1);
  assert.equal(dashboard.estimatedUsd, null);
  const document = id(), revision = id(), chunk = id(), nowTime = now();
  await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,?,?)")
    .run(document,"Nguồn học vụ kiểm thử","Học vụ",revision,nowTime,nowTime);
  await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,1,?,'test.pdf','application/pdf','Nguồn học vụ kiểm thử','Nguồn fixture','published',?)")
    .run(revision,document,revision,nowTime);
  await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,2,2,'Mục thử','Đọc phần mô tả học phần.','doc phan mo ta','{}')")
    .run(chunk,revision,document);
  const approved = { fromFeedback: feedbackId, status: "draft", question: "Phần mô tả ở đâu?",
    answer: "Xem phần mô tả học phần trong tài liệu.", topic: "Học vụ", sourceChunk: chunk };
  const { id: exampleId } = await postResource(request("admin/faqs", "POST", admin.cookie, approved)) as { id: string };
  const { eligibleFaqs } = await import("../rag/faq-answer");
  assert.ok(!(await eligibleFaqs()).some(entry => entry.id === exampleId));
  const publish = { ...approved, id: exampleId, fromFeedback: undefined, status: "published" };
  await assert.rejects(postResource(request("admin/faqs", "POST", admin.cookie, publish)), status(400));
  await postResource(request("admin/faqs", "POST", admin.cookie, { ...publish, checkedSource: true }));
  const example = (await eligibleFaqs()).find(entry => entry.id === exampleId);
  assert.equal(example?.answer, approved.answer);
  assert.doesNotMatch(example?.answer || "", /chưa được duyệt/);
  await db().prepare("UPDATE documents SET active_revision=NULL WHERE id=?").run(document);
  assert.ok(!(await eligibleFaqs()).some(entry => entry.id === exampleId));
});
