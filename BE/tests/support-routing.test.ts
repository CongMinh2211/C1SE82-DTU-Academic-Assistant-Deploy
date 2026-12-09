import { gradeReviewEmailDraft, registrationInquiryDraft } from "../../BE/rag/email-context";
import { answerQuestion } from "../rag/answer";
import type { Turn } from "../rag/dialogue";
import { answerLanguageForQuestion } from "../rag/translate-answer";
// Mục đích file: Kiểm thử: Phân biệt yêu cầu hỗ trợ học tập với yêu cầu cần truy xuất nguồn.
import test from "node:test";
import assert from "node:assert/strict";
import { obviousStudyTask, structuredStudyPlan } from "../../BE/rag/dialogue";
// Yêu cầu học tập hoặc dữ liệu cá nhân không bị chuyển nhầm thành tra cứu quy định.
test("clear learning and user-data tasks cannot fall into institutional retrieval", () => {
  for (const q of [
    "Tính trung bình hệ 10: A 8 điểm 3 tín chỉ, B 6 điểm 2 tín chỉ. Không quy đổi hệ 4.",
    "Giúp em lập lịch ôn thi 7 ngày, mỗi ngày 2 giờ.",
    "I have 3 days to revise sorting algorithms. Give me a practical plan.",
    "Soạn email hỏi cách đăng ký học cải thiện, để trống người nhận.",
  ])
    assert.equal(obviousStudyTask(q, []), true, q);
  for (const q of [
    "Tính tổng học phí K31 mã 102 cho 20 tín chỉ",
    "Điều kiện đăng ký học phần theo quy định DTU là gì?",
    "Calculate average grades under the official DTU policy and convert to GPA.",
    "Theo quy định, giúp em xem hạn đăng ký tốt nghiệp ngày nào?",
  ])
    assert.equal(obviousStudyTask(q, []), false, q);
  assert.equal(
    obviousStudyTask("Rút lại còn 3 ngày, 60 phút mỗi ngày", [
      { role: "user", content: "Lập lịch ôn thi 7 ngày" },
    ]),
    true,
  );
});

test("short SQL practice plans respect both numbers without consulting a model", () => {
  const plan = structuredStudyPlan("Giúp mình lập kế hoạch ôn tập SQL trong 3 ngày, mỗi ngày 25 phút.");
  assert.match(plan || "", /3 ngày, mỗi ngày 25 phút/);
  assert.match(plan || "", /Ngày 3.*GROUP BY/);
  assert.match(plan || "", /5 phút xem lại.*15 phút tự viết.*5 phút chạy thử/);
  assert.equal(structuredStudyPlan("lập lịch ôn SQL trong 3 ngày mỗi ngày 25 phút và cho mình lịch thi DTU"), null);
  assert.equal(structuredStudyPlan("lập kế hoạch ôn thi SQL trong 3 ngày mỗi ngày 02 phút"), null);
});

test("study plans accept data structures and daily duration at the end", () => {
  const plan = structuredStudyPlan("Lập lịch ôn tập cấu trúc dữ liệu trong 3 ngày, 40 phút mỗi ngày.");
  assert.match(plan ?? "", /cấu trúc dữ liệu.*3 ngày, mỗi ngày 40 phút/);
  assert.match(plan ?? "", /Ngày 3 · Cây tìm kiếm nhị phân/);
});

test("a routine registration inquiry is a draft with no fabricated university details", () => {
  const reply = registrationInquiryDraft("Soạn giúp mình email ngắn hỏi Ban Đào tạo về cách đăng ký học phần học lại. Để trống tên, mã sinh viên và thông tin lớp.");
  assert.match(reply || "", /Kính gửi Ban Đào tạo/);
  assert.match(reply || "", /đăng ký học phần học lại/);
  assert.match(reply || "", /\[Mã sinh viên\].*\[Lớp\]/);
  assert.doesNotMatch(reply || "", /@|https?:|\b20\d{2}\b/);
  assert.equal(registrationInquiryDraft("Đăng ký học phần học lại ở đâu?"), null);
});

test("a myDTU grade email keeps separately labeled scores and the course across corrections", async () => {
  const draft = "soan mail gui bdt vi co kq pk kthp ma mydtu van diem cu";
  const history: Turn[] = [];
  const submit = (content: string) => history.push({ role: "user", content });
  const first = await answerQuestion(draft, history, true);
  assert.equal(first.status, "conversation");
  assert.match(first.content, /Kính gửi Ban Đào tạo/);
  assert.equal(first.citations[0].url, "https://duytan.edu.vn/ContactUs");
  assert.match(first.content, /\[Điểm hiện trên myDTU\]/);
  submit(draft);
  history.push({ role: "assistant", content: "Mã môn ABC 123, điểm cũ 1,0 và điểm mới 2,0." });
  assert.match(gradeReviewEmailDraft("ma mon CMU-CS 246", history) ?? "", /Mã học phần: CMU-CS 246/);
  submit("ma mon CMU-CS 246");
  const gradeUpdate = "diem cu 6,5 diem sau pk 7.5";
  const graded = gradeReviewEmailDraft(gradeUpdate, history) ?? "";
  assert.match(graded, /myDTU: 6,5/);
  assert.match(graded, /sau khi xem lại: 7\.5/);
  assert.match(graded, /Mã học phần: CMU-CS 246/);
  assert.doesNotMatch(graded, /ABC 123|1,0|2,0/);
  submit(gradeUpdate);
  const correction = gradeReviewEmailDraft("sua diem moi thanh 8,0", history) ?? "";
  assert.match(correction, /myDTU: 6,5/);
  assert.match(correction, /sau khi xem lại: 8,0/);
  assert.doesNotMatch(correction, /7\.5/);
  assert.equal(gradeReviewEmailDraft("5,5", history), null);
  submit("Cho mình xem lịch học");
  assert.equal(gradeReviewEmailDraft("ma mon CS 246", history), null);
});

test("a draft for the previous dispute accepts compact course and grade fields in Vietnamese", () => {
  const history: Turn[] = [
    { role: "user", content: "co kq pk kthp ma mydtu van diem cu lh ai?" },
    { role: "user", content: "gui giay to gi?" },
    { role: "user", content: "soan gmail gui ban dao tao truong hop tren" },
  ];
  const details = "bs ma hp IS-ENG 141; mydtu 5.0; kq pk 6,25";
  const answer = gradeReviewEmailDraft(details, history) ?? "";
  assert.equal(answerLanguageForQuestion("auto", details), "vi");
  assert.match(answer, /Mã học phần: IS-ENG 141/);
  assert.match(answer, /myDTU: 5\.0/);
  assert.match(answer, /sau khi xem lại: 6,25/);
  const correction = gradeReviewEmailDraft("diem mydtu sua lai 5,5", [...history, { role: "user", content: details }]) ?? "";
  assert.match(correction, /Mã học phần: IS-ENG 141/);
  assert.match(correction, /myDTU: 5,5/);
  assert.match(correction, /sau khi xem lại: 6,25/);
  assert.doesNotMatch(correction, /5\.0/);
  assert.equal(gradeReviewEmailDraft("soan mail gui bdt truong hop tren", [{ role: "user", content: "đăng ký môn học thế nào?" }]), null);
});

test("a reminder carries the previous course and each score while the date and reference are edited", async () => {
  const history: Turn[] = [
    { role: "user", content: "soan mail gui bdt vi co kq pk kthp ma mydtu van diem cu" },
    { role: "user", content: "ma mon CMU-CS 246" },
    { role: "user", content: "diem cu 6,5 diem sau pk 8,0" },
    { role: "user", content: "soan mail nhac bdt, gui roi chua rep" },
  ];
  const draft = gradeReviewEmailDraft("ng gui 02/12/2026", history) ?? "";
  assert.match(draft, /Tiêu đề: Nhắc phản hồi.*CMU-CS 246/);
  assert.match(draft, /đã gửi.*02\/12\/2026.*chưa nhận được phản hồi/);
  assert.match(draft, /Số đơn: \[Số đơn, nếu có\]/);
  history.push({ role: "user", content: "ng gui 02/12/2026" }, { role: "user", content: "so don PK-0246/26" });
  assert.match(gradeReviewEmailDraft("ng gui 31/02/2026", history) ?? "", /Ngày gửi vừa nhập chưa hợp lệ/);
  history.push({ role: "user", content: "ng gui 31/02/2026" });
  const revised = await answerQuestion("sua ng gui thanh 03/12/2026", history.slice(-5), true, undefined, false, undefined, history);
  assert.equal(revised.status, "conversation");
  assert.match(revised.content, /CMU-CS 246/);
  assert.match(revised.content, /myDTU: 6,5/);
  assert.match(revised.content, /xem lại: 8,0/);
  assert.match(revised.content, /03\/12\/2026/);
  assert.match(revised.content, /Số đơn: PK-0246\/26/);
  assert.doesNotMatch(revised.content, /02\/12\/2026|31\/02\/2026|chưa hợp lệ/);
  assert.match(revised.citations[0].url ?? "", /duytan\.edu\.vn\/ContactUs$/);
  assert.equal(gradeReviewEmailDraft("soan mail nhac bdt ve hoc phi", history), null);
});

test("a standalone reminder keeps its send date when only the reference changes", () => {
  const initial = "soan gmail nhac ban dao tao da gui don nhung chua phan hoi ve diem pk va mydtu van diem cu; ma hp IS-ENG 141; mydtu 5,5; kq pk 6,25";
  const history: Turn[] = [
    { role: "user", content: initial },
    { role: "user", content: "bo sung ngay gui 01/12/2026; sd DP-141.26" },
    { role: "assistant", content: "Đã gửi ngày 04/12/2026, số đơn 99." },
  ];
  const updated = gradeReviewEmailDraft("sua so don thanh DP-142.26", history) ?? "";
  assert.match(updated, /Nhắc phản hồi.*IS-ENG 141/);
  assert.match(updated, /01\/12\/2026/);
  assert.match(updated, /myDTU: 5,5/);
  assert.match(updated, /xem lại: 6,25/);
  assert.match(updated, /Số đơn: DP-142\.26/);
  assert.doesNotMatch(updated, /DP-141\.26|04\/12\/2026|Số đơn: 99/);
  const newCourse = gradeReviewEmailDraft("soan mail nhac bdt, ma mon CS 247", history) ?? "";
  assert.match(newCourse, /Mã học phần: CS 247/);
  assert.doesNotMatch(newCourse, /5,5|6,25|01\/12\/2026|DP-141\.26/);
  assert.equal(gradeReviewEmailDraft("so don DP-142.26", [...history, { role: "user", content: "lịch học hôm nay" }]), null);
});

test("a compact draft can become a chat message without losing details in a provider outage", async () => {
  const { shortenMessageDraft } = await import("../rag/email-context");
  const old = {
    role: "assistant" as const, status: "conversation",
    content: "Tiêu đề: Hỏi về điểm\n\nKính gửi cô Hoa,\n\nEm xin hỏi về điểm học phần CS201 từ 6,5 lên 7,5.\n\nTrân trọng,\n[Họ tên]",
  };
  const compact = shortenMessageDraft("ngắn lại để gửi Zalo", [old]);
  assert.match(compact ?? "", /Em chào cô Hoa[\s\S]*CS201.*6,5.*7,5/);
  assert.doesNotMatch(compact ?? "", /Tiêu đề|Trân trọng/);
  assert.equal(shortenMessageDraft("có quy định nào về điểm không?", [old]), undefined);
});

test("a request to shorten a previous email with a subject heading stays a writing task", async () => {
  const { editingDraft } = await import("../rag/email-context");
  const history: Turn[] = [{ role: "assistant", status: "conversation", content: "Dưới đây là email.\n\n**Chủ đề:** Xin tư vấn\n\nKính gửi thầy,\nEm muốn hỏi về chương trình học." }];
  assert.equal(editingDraft("Ngắn lại để gửi Zalo cho thầy nhé", history), true);
  assert.equal(editingDraft("Học phí năm tới bao nhiêu?", history), false);
});

test("an incomplete offline email template retains the user's request and is not presented as a finished draft", async () => {
  const { offlineWritingTemplate, shortenMessageDraft } = await import("../rag/email-context");
  const question = "Nhờ viết email xin giảng viên cho em nghỉ thứ Hai vì có buổi khám";
  const fallback = offlineWritingTemplate(question)!;
  assert.match(fallback, /chưa soạn được thư hoàn chỉnh/);
  assert.ok(fallback.includes(question));
  assert.equal(shortenMessageDraft("ngắn lại để gửi Zalo", [{ role: "assistant", status: "conversation", content: fallback }]), undefined);
});

test("revising a draft cannot invent that a previous message was sent", async () => {
  const { reviewDialogue } = await import("../rag/intent");
  const result = await reviewDialogue("Sửa ngày trong thư sang thứ Tư", "Trước đây em đã gửi thư xin nghỉ.", undefined,
    [{ role: "user", content: "Viết giúp em email xin nghỉ học" }], "study_support");
  assert.equal(result.allowed, false);
  assert.match(result.reason, /sent or submitted/);
});

test("a writing draft cannot state an uncited university rule as confirmation", async () => {
  const { reviewDialogue } = await import("../rag/intent");
  const result = await reviewDialogue("Viết email xin hướng dẫn", "Theo hướng dẫn chung, trường cho phép đổi môn.", undefined, [], "study_support");
  assert.equal(result.allowed,false);
});
