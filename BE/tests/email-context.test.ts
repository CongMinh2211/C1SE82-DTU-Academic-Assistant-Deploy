// Mục đích file: Kiểm thử: Giữ đúng dữ kiện đã biết khi soạn email và không dùng lại chủ đề cũ.
import test from "node:test";
import assert from "node:assert/strict";
import {
  academicEmailDraft,
  fillKnownEmailContext,
  knownEmailCase,
} from "../../BE/rag/email-context";
import { answerQuestion } from "../../BE/rag/answer";
const history = [
  {
    role: "user" as const,
    content:
      "K31 mã 102, năm học 2026-2027, đóng học phí trễ 45 ngày bị phạt bao nhiêu?",
  },
];
// Điền các dữ kiện đã biết vào thư, giữ trống thông tin người nhận và mã cá nhân chưa biết.
test("an email draft fills known case fields while leaving recipient and personal IDs unknown", () => {
  const q =
    "Soạn email hỏi mức phạt cho trường hợp vừa rồi, để trống thông tin chưa biết.";
  const draft =
    "Chủ đề: Hỏi về mức phạt\n\nKính gửi [Người nhận],\n\nEm thuộc khóa [Khóa], MSSV [MSSV], năm học [Năm học], đóng học phí trễ [số ngày] ngày.\n\nEm cảm ơn.";
  const result = fillKnownEmailContext(draft, q, history);
  for (const value of [
    "K31",
    "102",
    "2026-2027",
    "45",
    "[Người nhận]",
    "[MSSV]",
  ])
    assert.ok(result.includes(value), value);
  assert.deepEqual(knownEmailCase(q, history), {
    cohort: "K31",
    programmeCode: "102",
    academicYear: "2026-2027",
    tuitionLateDays: 45,
  });
});
// Yêu cầu email mới không được mang thông tin học phí của chủ đề trước.
test("a new email topic does not inherit an unrelated prior tuition case", () => {
  const q = "Soạn email xin phép vắng một buổi học vì việc gia đình.";
  const draft = "Kính gửi [Thầy/Cô],\nEm thuộc khóa [Khóa], MSSV [MSSV].";
  assert.equal(fillKnownEmailContext(draft, q, history), draft);
});
// Hỏi tiếp về chủ đề học tập gần nhất không được khôi phục ngữ cảnh học phí cũ.
test("a reference to the latest study topic does not resurrect an older tuition case", () => {
  const q = "Soạn email cho giảng viên về kế hoạch vừa rồi.";
  assert.deepEqual(
    knownEmailCase(q, [
      ...history,
      { role: "user", content: "Giúp em lập kế hoạch ôn thi trong 3 ngày." },
    ]),
    {},
  );
});
// Khi yêu cầu mẫu thư trống, không chèn lại dữ kiện cá nhân từng cung cấp.
test("an explicitly anonymous blank template does not get case details reinserted", () => {
  const q = "Soạn email ẩn danh, để trống tất cả chi tiết trường hợp vừa rồi.";
  const draft = "Kính gửi [Người nhận],\nEm thuộc khóa [Khóa].";
  assert.equal(fillKnownEmailContext(draft, q, history), draft);
});

test("email and Gmail requests without a purpose return a draft without looking up the lecturer", async () => {
  for (const question of ["soạn email gửi thầy mận sao", "soạn gmail gửi thầy mận"]) {
    const reply = await answerQuestion(question, history);
    assert.equal(reply.status, "conversation");
    assert.equal(reply.webStatus, "not_needed");
    assert.deepEqual(reply.citations, []);
    assert.match(reply.content, /Kính gửi thầy Mận,/);
    assert.match(reply.content, /\[Chủ đề cần trao đổi\]/);
    assert.match(reply.content, /\[Họ và tên\]/);
    assert.doesNotMatch(reply.content, /@|https?:|K31|45 ngày/);
  }
});

test("a purpose supplied after the draft keeps the lecturer and does not swallow a new lookup", async () => {
  const question = "soạn gmail gửi thầy mận";
  const first = await answerQuestion(question, []);
  const turns = [{ role: "user" as const, content: question }, { role: "assistant" as const, ...first }];
  const draft = await answerQuestion("xin học cap1", turns);
  assert.equal(draft.status, "conversation");
  assert.match(draft.content, /Kính gửi thầy Mận,/);
  assert.match(draft.content, /Capstone 1/);
  assert.match(draft.content, /\[Học kỳ\]/);
  assert.match(draft.content, /Em cảm ơn thầy\./);
  assert.doesNotMatch(draft.content, /thầy\/cô/);
  assert.equal(academicEmailDraft("hỏi học phí K31 bao nhiêu", turns), null);
  assert.equal(academicEmailDraft("email thầy Mận", turns), null);
  assert.equal(academicEmailDraft("xin học cap1", [...turns, { role: "user", content: "lịch thi ở đâu" }]), null);
});

test("drafts honor a different lecturer and an explicit purpose", async () => {
  const extension = await answerQuestion("viết gmail gửi cô An xin gia hạn nộp bài", []);
  assert.match(extension.content, /Kính gửi cô An,/);
  assert.match(extension.content, /Xin gia hạn nộp bài/);
  assert.match(extension.content, /\[Ngày và giờ đề xuất\]/);
  assert.doesNotMatch(extension.content, /thầy|@|https?:/);
  const appointment = await answerQuestion("soạn email gửi thầy Mận để hẹn gặp trao đổi về bài tập", []);
  assert.equal(appointment.status, "conversation");
  assert.match(appointment.content, /Em viết email để hẹn gặp trao đổi về bài tập/);
});

test("a short absence request is a draft and fills the course, session and reason from the next turn", async () => {
  const question = "soan mail xin nghi hoc 1 buoi";
  const first = await answerQuestion(question, []);
  assert.match(first.content, /Xin phép nghỉ học một buổi/);
  assert.match(first.content, /\[Lý do\]/);
  const details = "gui co An, mon CSDL, tiet 1 ngay 07/12/2026, vi viec gd";
  const turns = [{ role: "user" as const, content: question }, { role: "assistant" as const, ...first }];
  const result = await answerQuestion(details, turns);
  assert.equal(result.status, "conversation");
  assert.deepEqual(result.citations, []);
  assert.match(result.content, /Kính gửi cô An/);
  assert.match(result.content, /tiết 1 ngày 07\/12\/2026 môn CSDL vì việc gia đình/);
  assert.equal(academicEmailDraft(details, [...turns, { role: "user", content: "lịch thi môn CSDL ở đâu" }]), null);
});

test("a short extension request keeps assignment and reason when a later turn changes only the deadline", async () => {
  const question = "viet gmail xin gh nop bai";
  const first = await answerQuestion(question, []);
  assert.match(first.content, /Xin gia hạn nộp bài/);
  const details = "gui thầy Mận, bai bao cao cap1, han moi 17h ngay 09/12/2026, vi may tinh bi hong";
  const turns = [{ role: "user" as const, content: question }, { role: "assistant" as const, ...first }];
  const result = await answerQuestion(details, turns);
  assert.match(result.content, /báo cáo Capstone 1 vì máy tính bị hỏng/);
  assert.match(result.content, /17h ngày 09\/12\/2026/);
  const revised = await answerQuestion("han moi 18h ngay 10/12/2026", [...turns, { role: "user", content: details }, { role: "assistant", ...result }]);
  assert.equal(revised.status, "conversation");
  assert.match(revised.content, /Kính gửi thầy Mận/);
  assert.match(revised.content, /báo cáo Capstone 1 vì máy tính bị hỏng/);
  assert.match(revised.content, /18h ngày 10\/12\/2026/);
  assert.doesNotMatch(revised.content, /09\/12\/2026/);
});
