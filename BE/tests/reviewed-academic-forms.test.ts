import assert from "node:assert/strict";
import test from "node:test";
import { reviewedDtuAnswer, reviewedExamFollowUp } from "../rag/reviewed-dtu-answer";
import { answerQuestion } from "../rag/answer";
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
  assert.doesNotMatch(fee?.content ?? "", /400\.000|12\/2026/);
});
