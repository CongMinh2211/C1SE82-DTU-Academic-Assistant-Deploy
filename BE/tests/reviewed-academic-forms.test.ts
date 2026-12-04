import assert from "node:assert/strict";
import test from "node:test";
import { reviewedDtuAnswer, reviewedExamFollowUp } from "../rag/reviewed-dtu-answer";
import { answerQuestion } from "../rag/answer";
import { answerLanguageForQuestion } from "../rag/translate-answer";
import { academicForms } from "../../FE/lib/academic-forms";

test("student form lookups cite the matching official PDF and page", () => {
  const cases = [
    ["xin giấy xác nhận đang học", "certificate", 3],
    ["xac nhan dang hoc tra no", "certificate-retake", 1],
    ["xin mẫu in bảng điểm ở đâu", "transcript", 1],
    ["mau don chuyen lop hoc phan", "course", 5],
    ["rút bớt học phần", "course", 4],
    ["phuc khao bai thi", "exam-review", 1],
  ] as const;
  for (const [question, id, page] of cases) {
    const answer = reviewedDtuAnswer(question);
    assert.equal(answer?.status, "answered", question);
    assert.equal(answer?.citations[0].url, academicForms.find((form) => form.id === id)?.url);
    assert.equal(answer?.citations[0].page, page);
    assert.match(answer?.content ?? "", /\[1\]/);
  }
});

test("form lookup defers questions about deadlines or another exam scope", () => {
  for (const question of ["Hạn chót phúc khảo bài thi?", "Phúc khảo tuyển sinh", "Xin bảng điểm và phúc khảo bài thi"]) {
    assert.equal(reviewedDtuAnswer(question), null, question);
  }
});

test("abbreviated exam review and two follow-ups keep the course and the official form", async () => {
  const initial = "pk diem thi ntn";
  const first = await answerQuestion(initial, []);
  const examForm = academicForms.find(form => form.id === "exam-review");
  assert.equal(first.citations[0]?.url, examForm?.url);
  const request = "mon CSDL, nop o dau va can ghi gi?";
  const turns = [{ role: "user" as const, content: initial }, { role: "assistant" as const, ...first }];
  const submitted = await answerQuestion(request, turns);
  assert.match(submitted.content, /CSDL.*Trung tâm Khảo thí/);
  assert.match(submitted.content, /mã học phần.*lý do/);
  const code = await answerQuestion("co can ghi ma hp k?", [
    ...turns, { role: "user", content: request }, { role: "assistant", ...submitted },
  ]);
  assert.match(code.content, /CSDL.*mã học phần/);
  assert.deepEqual(code.citations, first.citations);
  assert.equal(reviewedExamFollowUp("co can ghi ma hp k?", [...turns, { role: "user", content: "mẫu đơn bảo lưu" }]), null);
  assert.equal(reviewedDtuAnswer("pk diem qua trinh"), null);
});

const user = (content: string) => ({ role: "user" as const, content });

test("course exam questions retain the 7-day window but never borrow a VSTEP fee", () => {
  const course = [user("pk diem thi kthp ntn"), user("mon CSDL, nop o dau va can ghi gi?")];
  const date = "2026-12-05";
  const deadline = reviewedExamFollowUp("han nop bn ngay?", course, date);
  assert.equal(deadline?.status, "answered");
  assert.match(deadline?.content ?? "", /7 ngày kể từ ngày công bố điểm tổng kết học phần/);
  assert.equal(deadline?.citations[0].page, 30);
  assert.equal(deadline?.citations[0].pageEnd, 31);
  const fee = reviewedExamFollowUp("le phi bn?", [...course, user("han nop bn ngay?")], date);
  assert.equal(fee?.status, "partial");
  assert.match(fee?.content ?? "", /không nêu mức lệ phí/);
  assert.doesNotMatch(fee?.content ?? "", /400\.000|miễn phí/);
  assert.equal(reviewedExamFollowUp("le phi bn?", [...course, user("học phí K29")], date), null);
  assert.equal(reviewedExamFollowUp("han pk bn ngay?", [], date)?.status, "clarification");
});

test("VSTEP exact test dates preserve the correct notice on fee and round follow-ups", () => {
  const start = "han nop pk vstep dot 05/09/2026?";
  const date = "2026-12-05";
  const first = reviewedExamFollowUp(start, [], date);
  assert.match(first?.content ?? "", /17h00 ngày 13\/09\/2026/);
  assert.match(first?.content ?? "", /đã kết thúc/);
  const fee = reviewedExamFollowUp("phi bn?", [user(start)], date);
  assert.match(fee?.content ?? "", /400\.000 đồng\/kỹ năng/);
  assert.equal(fee?.citations[0].url, first?.citations[0].url);
  const nov = reviewedExamFollowUp("con dot 12/11/2026?", [user(start), user("phi bn?")], date);
  assert.match(nov?.content ?? "", /17h00 ngày 19\/11\/2026/);
  assert.doesNotMatch(nov?.content ?? "", /13\/09\/2026/);
  assert.match(nov?.citations[0].url ?? "", /^https:\/\/ltc\.duytan\.edu\.vn\//);
  assert.equal(reviewedExamFollowUp("han pk vstep dot 06/09/2026?", [], date), null);
  assert.equal(reviewedDtuAnswer("phúc khảo VSTEP"), null);
});

test("graduation notices do not substitute one month for another or price an unspecified fee", () => {
  const dec = "han pk thi tn t12/2026?";
  const date = "2026-12-05";
  const first = reviewedExamFollowUp(dec, [], date);
  assert.equal(first?.status, "partial");
  assert.match(first?.content ?? "", /12\/2026.*chưa nêu hạn nộp/);
  assert.equal(reviewedExamFollowUp(dec, [], "2026-12-17"), null);
  const history = [user(dec), user("le phi bn?")];
  const sep = reviewedExamFollowUp("con dot t9/2026?", history, date);
  assert.match(sep?.content ?? "", /16h00 ngày 23\/09\/2026/);
  assert.match(sep?.content ?? "", /không nêu số tiền/);
  const fee = reviewedExamFollowUp("phi bn?", [...history, user("con dot t9/2026?")], date);
  assert.equal(fee?.status, "partial");
  assert.match(fee?.citations[0].url ?? "", /639254021031138881/);
  assert.match(fee?.content ?? "", /150\.000 đồng/);
  assert.match(fee?.citations[1].url ?? "", /639031974186059635/);
  assert.doesNotMatch(fee?.content ?? "", /400\.000|12\/2026/);
});

test("exam review result follow-ups keep the exam and distinguish its result date from the submission window", () => {
  const date = "2026-12-05";
  const course = [user("pk diem thi kthp ntn"), user("nop don o dau va can ghi gi?")];
  const courseResult = reviewedExamFollowUp("bao lau co kq?", course, date);
  assert.equal(courseResult?.status, "partial");
  assert.match(courseResult?.content ?? "", /không nêu thời gian trả kết quả/);
  assert.match(courseResult?.citations[0].url ?? "", /300daotaotinchi\.pdf$/);
  assert.equal(reviewedExamFollowUp("bao lau co kq?", [...course, user("lịch thi Toán")], date), null);

  const vstep = "nop don pk vstep dot 05/09/2026 ntn?";
  const vstepSubmit = reviewedExamFollowUp(vstep, [], date);
  assert.match(vstepSubmit?.content ?? "", /phòng 501, tầng 5, cơ sở 254 Nguyễn Văn Linh/);
  const vstepResult = reviewedExamFollowUp("khi nao co kq pk?", [user(vstep)], date);
  assert.equal(vstepResult?.status, "partial");
  assert.match(vstepResult?.content ?? "", /không nêu ngày trả kết quả/);
  assert.equal(vstepResult?.citations[0].url, vstepSubmit?.citations[0].url);
  assert.doesNotMatch(vstepResult?.content ?? "", /13\/09\/2026|137 Nguyễn Văn Linh/);

  const grad = "nop don pk thi tn t9/2026 ntn?";
  assert.match(reviewedExamFollowUp(grad, [], date)?.content ?? "", /137 Nguyễn Văn Linh/);
  const gradResult = reviewedExamFollowUp("bn ngay co kq?", [user(grad)], date);
  assert.equal(gradResult?.status, "answered");
  assert.match(gradResult?.content ?? "", /sau ngày 25\/09\/2026/);
  assert.match(gradResult?.content ?? "", /02\/10\/2026.*9 ngày theo lịch/);
  assert.match(gradResult?.citations[1].url ?? "", /ID=11791/);
  const beforePosting = reviewedExamFollowUp("bn ngay co kq?", [user(grad)], "2026-09-25");
  assert.doesNotMatch(beforePosting?.content ?? "", /02\/10\/2026/);
  const it = "nop don pk khao sat tin hoc t9/2026 ntn?";
  assert.match(reviewedExamFollowUp("kq khi nao?", [user(it)], date)?.citations[1].url ?? "", /ID=11796/);

  const dec = "con dot t12/2026 nop o dau?";
  const history = [user(grad), user("bn ngay co kq?")];
  assert.match(reviewedExamFollowUp(dec, history, date)?.content ?? "", /12\/2026.*chưa nêu nơi và cách nộp/);
  const decResult = reviewedExamFollowUp("kq khi nao?", [...history, user(dec)], date);
  assert.match(decResult?.content ?? "", /12\/2026.*chưa nêu ngày trả kết quả/);
  assert.doesNotMatch(decResult?.content ?? "", /02\/10\/2026|137 Nguyễn Văn Linh/);
});

test("exam review lookup distinguishes the result channel from changes to the myDTU grade", () => {
  const date = "2026-12-05";
  const check = (question: string, ...prior: string[]) => reviewedExamFollowUp(question, prior.map(user), date);
  const course = "pk diem thi kthp ntn";
  const courseLookup = check("tra kq pk o dau?", course);
  assert.match(courseLookup?.content ?? "", /phản hồi kết quả của đơn qua email.*cột 6/);
  assert.match(courseLookup?.citations[1].url ?? "", /khaothi\.duytan\.edu\.vn\/uploads\/.*\.pdf$/);
  const courseGrade = check("diem co cap nhat tren mydtu ko?", course, "tra kq pk o dau?");
  assert.match(courseGrade?.content ?? "", /Ban Đào tạo.*điều chỉnh điểm/);
  assert.match(courseGrade?.content ?? "", /Học tập → Bảng điểm/);
  assert.equal(courseGrade?.citations[1].page, 5);
  assert.equal(check("diem co cap nhat tren mydtu ko?", course, "điểm rèn luyện"), null);
  assert.equal(check("xem điểm rèn luyện trên myDTU", course), null);

  const vstep = "nop don pk vstep dot 05/09/2026 ntn?";
  const vstepLookup = check("xem kq o dau?", vstep);
  assert.match(vstepLookup?.content ?? "", /số báo danh hoặc mã hồ sơ/);
  assert.match(vstepLookup?.citations[1].url ?? "", /ltc\.duytan\.edu\.vn\/vi\/tra-cuu-42t2u$/);
  const vstepGrade = check("diem len mydtu k?", vstep, "xem kq o dau?");
  assert.equal(vstepGrade?.status, "answered");
  assert.match(vstepGrade?.content ?? "", /nộp chứng chỉ về khoa/);
  assert.match(vstepGrade?.citations[1].url ?? "", /nhan-chung-chi-vstep-dot-thi-ngay-05092026/);
  assert.doesNotMatch(check("diem len mydtu k?", "han nop pk vstep dot 12/11/2026?")?.content ?? "", /nộp chứng chỉ về khoa|05\/09\/2026/);

  const sep = "tra kq pk thi tn t9/2026 o dau?";
  assert.match(check(sep)?.content ?? "", /02\/10\/2026.*mở tệp PDF/);
  const sepGrade = check("diem co tu cap nhat mydtu ko?", sep);
  assert.equal(sepGrade?.status, "partial");
  assert.match(sepGrade?.content ?? "", /không nêu việc tự cập nhật điểm lên myDTU/);
  const dec = "con dot t12/2026 tra kq o dau?";
  const decLookup = check(dec, sep, "diem co tu cap nhat mydtu ko?");
  assert.match(decLookup?.content ?? "", /12\/2026.*chưa nêu cách tra kết quả/);
  assert.match(decLookup?.citations[0].url ?? "", /a5b4b174-2287/);
  const decGrade = check("tren mydtu ko?", sep, "diem co tu cap nhat mydtu ko?", dec);
  assert.match(decGrade?.content ?? "", /12\/2026.*chưa nêu việc cập nhật điểm phúc khảo lên myDTU/);
  assert.doesNotMatch(decGrade?.content ?? "", /02\/10\/2026|09\/2026/);
});

test("outdated exam grades keep the correct contact and evidence in follow-ups", () => {
  const date = "2026-12-05";
  const check = (question: string, ...prior: string[]) => reviewedExamFollowUp(question, prior.map(user), date);
  const course = "co kq pk kthp ma mydtu van diem cu lh ai?";
  const first = check(course);
  assert.match(first?.content ?? "", /làm đơn gửi Ban Đào tạo/);
  assert.equal(first?.citations[0].pageEnd, 31);
  const docs = check("gui giay to gi?", course);
  assert.match(docs?.content ?? "", /ảnh chụp dòng điểm trên myDTU/);
  assert.match(docs?.content ?? "", /email phản hồi của Trung tâm Khảo thí/);
  assert.match(docs?.content ?? "", /chưa liệt kê tệp đính kèm bắt buộc/);
  const email = check("email nao?", course, "gui giay to gi?");
  assert.match(email?.content ?? "", /bandaotao@duytan\.edu\.vn/);
  assert.match(email?.citations[1].url ?? "", /duytan\.edu\.vn\/ContactUs$/);
  assert.doesNotMatch(email?.content ?? "", /ảnh chụp/);
  assert.equal(check("can gui gi?", course, "thủ tục bảo lưu"), null);
  assert.equal(check("can gui gi?", "nop don pk thi tn t9/2026 ntn?"), null);
  assert.equal(answerLanguageForQuestion("auto", "can gui gi?"), "vi");

  const grad = "tra kq pk thi tn t9/2026 o dau?";
  const mismatch = "mydtu van diem cu lh ai?";
  assert.match(check(mismatch, grad)?.content ?? "", /09\/2026.*Ban Đào tạo/);
  const gradDocs = check("can gui gi?", grad, mismatch);
  assert.match(gradDocs?.content ?? "", /PDF hoặc đường dẫn kết quả phúc khảo đúng đợt/);
  assert.match(gradDocs?.citations[0].url ?? "", /639254021031138881/);
  const dec = check(mismatch, grad, "con dot t12/2026 tra kq o dau?");
  assert.match(dec?.content ?? "", /12\/2026/);
  assert.doesNotMatch(dec?.content ?? "", /09\/2026/);

  const vstep = "diem pk vstep dot 05/09/2026 co len mydtu k?";
  assert.match(check(vstep)?.content ?? "", /nộp chứng chỉ về khoa/);
  const vstepContact = check("diem cu thi lh ai?", vstep);
  assert.match(vstepContact?.content ?? "", /trungtamkhaothi@dtu\.edu\.vn/);
  assert.doesNotMatch(vstepContact?.content ?? "", /bandaotao@/);
  const vstepDocs = check("gui j cho khoa?", vstep, "diem cu thi lh ai?");
  assert.match(vstepDocs?.content ?? "", /nộp chứng chỉ về khoa/);
  assert.match(vstepDocs?.citations[1].url ?? "", /nhan-chung-chi-vstep-dot-thi-ngay-05092026/);
});
