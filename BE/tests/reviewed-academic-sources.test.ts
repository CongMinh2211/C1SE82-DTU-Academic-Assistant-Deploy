import test from "node:test";
import { studentInsuranceAmount } from "../rag/reviewed-academic-sources";
import assert from "node:assert/strict";
import { creditScopeAnswer, reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";
import { answerQuestion } from "../rag/answer";

test("BHYT deadlines follow the collection round and publication date", () => {
  const general = "Theo thông báo BHYT sinh viên năm học 2026–2027, hạn nộp là khi nào?";
  assert.match(reviewedDtuAnswer(general, "2026-11-08")?.content ?? "", /17h00 ngày 20\/11\/2026/);
  assert.match(reviewedDtuAnswer(general, "2026-12-04")?.content ?? "", /17h00 ngày 20\/12\/2026/);
  assert.match(reviewedDtuAnswer(general + " Đợt tháng 11.", "2026-12-04")?.content ?? "", /20\/11\/2026/);
  assert.equal(reviewedDtuAnswer(general.replace("2026–2027", "2025–2026"), "2026-12-04"), null);
});

test("graduation source follows the requested round, and recognition includes applicable cutoff scores", () => {
  const september = reviewedDtuAnswer("Điều kiện công nhận tốt nghiệp đợt tháng 9/2026 là gì?", "2026-12-04");
  assert.match(september?.citations[0].title ?? "", /1039/);
  assert.match(september?.content ?? "", /5,5/);
  assert.deepEqual(september?.citations.map(citation => citation.page), [6, 7]);
  assert.match(reviewedDtuAnswer("điều kiện để tốt nghiệp đại học duy tân", "2026-12-04")?.citations[0].title ?? "", /1411/);
  assert.equal(reviewedDtuAnswer("Điều kiện công nhận tốt nghiệp đợt tháng 9/2026 là gì?", "2026-06-24"), null);
});

test("a late tuition question gives the stated sanctions instead of inventing a monetary charge", () => {
  const answer = reviewedDtuAnswer("K31 mã 102, năm học 2026-2027, đóng học phí trễ 45 ngày bị phạt chính xác bao nhiêu tiền?", "2026-12-04");
  assert.match(answer?.content ?? "", /sau 15 ngày/);
  assert.match(answer?.citations[1].title ?? "", /4792/);
  assert.doesNotMatch(answer?.content ?? "", /\d[\d.,]+\s*đồng/);
});

test("DTU tuition reductions distinguish the student eligibility groups from the state policy", () => {
  const answer = reviewedDtuAnswer("Có ngành nào được giảm học phí không", "2026-12-04");
  assert.equal(answer?.status, "answered");
  assert.match(answer?.content ?? "", /8 nhóm sinh viên, không phân theo ngành đào tạo/);
  assert.match(answer?.citations[1].title ?? "", /1229/);
  assert.match(answer?.citations[2].title ?? "", /Hướng dẫn/);
});

test("DTU contact answers match the named lecturer and cite the source of the contact", () => {
  const email = reviewedDtuAnswer("tôi cần email cô Phạm Thị Minh Hằng");
  assert.equal(email?.status, "answered");
  assert.match(email?.content ?? "", /phamthiminhhang@dtu\.edu\.vn/);
  assert.match(email?.citations[0].title ?? "", /Tạp chí/);
  assert.match(email?.citations[1].url ?? "", /ktiengtrung\.duytan/);
  const phone = reviewedDtuAnswer("Số Điện Thoại Đặng Ngọc Trung");
  assert.equal(phone?.status, "answered");
  assert.match(phone?.content ?? "", /0985 001 291/);
  assert.match(phone?.citations[0].url ?? "", /dscap1-22026/);
  assert.match(phone?.citations[1].quote ?? "", /0985\.001\.291/);
});

test("explicit DTU and contextual queries distinguish the unverified name from the sourced lecturer", async () => {
  for (const question of [
    "thầy Huỳnh Bá Hiệu có ở trường này không?",
    "thầy Huỳnh Bá Hiệu có ở DTU không?",
    "Huỳnh Bá Hiệu thuộc khoa nào ở Đại học Duy Tân?",
  ]) {
    const answer = await answerQuestion(question, [], true);
    assert.equal(answer.status, "clarification");
    assert.equal(answer.reason, "lecturer_unit_required");
    assert.match(answer.content, /chưa xác minh được.*Huỳnh Bá Hiệu/);
    assert.match(answer.content, /Khoa Đào tạo Quốc tế.*Huỳnh Bá Diệu/);
    assert.match(answer.citations[0].url ?? "", /70-huynh-ba-dieu/);
    assert.equal(answer.webStatus, "not_needed");
    assert.doesNotMatch(answer.content, /@|\b0\d{9}\b/);
  }
});

test("a bare credit question offers sourced semester limits without guessing the intended total", () => {
  const answer = creditScopeAnswer("cần bao nhiêu tín chỉ?", "2026-12-04");
  assert.equal(answer?.status, "clarification");
  assert.match(answer?.content ?? "", /học kỳ I năm học 2026–2027.*19 tín chỉ.*20 tín chỉ/);
  assert.equal(answer?.citations[0].page, 2);
  assert.equal(creditScopeAnswer("cần bao nhiêu tín chỉ tốt nghiệp K29?", "2026-12-04"), null);
  assert.deepEqual(creditScopeAnswer("cần bao nhiêu tín chỉ?", "2026-07-01")?.citations, []);
});

test("the international school dean and the software engineering lead retain their separate sourced roles", () => {
  const answer = reviewedDtuAnswer("biết trưởng khoa của dtu cmu là ai ko", "2026-12-04");
  assert.equal(answer?.status, "answered");
  assert.match(answer?.content ?? "", /Lim Sang Taek.*Trưởng Khoa Đào tạo Quốc tế/);
  assert.match(answer?.content ?? "", /Nguyễn Đức Mận.*Phó Trưởng khoa Đào tạo Quốc tế/);
  assert.match(answer?.citations[0].url ?? "", /73-lim-sang-taek/);
  assert.match(answer?.citations[1].url ?? "", /dai-hoc-niigata/);
  assert.match(answer?.citations[2].title ?? "", /DevDay/);
  assert.equal(reviewedDtuAnswer("Phó trưởng khoa Đào tạo Quốc tế là ai?", "2026-12-04"), null);
});

test("registration handbook page pointers respect the requested action and semester", () => {
  const answer = reviewedDtuAnswer("Nếu muốn bỏ một lớp vừa đăng ký trên myDTU, mình xem hướng dẫn ở trang nào trong sổ tay đăng ký học tập?");
  assert.equal(answer?.citations[0].page, 5);
  assert.match(answer?.citations[0].url ?? "", /sotaydangkyhoctapsv\.pdf$/);
  assert.match(answer?.content ?? "", /Bước 1/);
  assert.equal(reviewedDtuAnswer("Trong sổ tay đăng ký học tập, đóng học phí ở trang nào?"), null);
  assert.equal(reviewedDtuAnswer("Sổ tay đăng ký học tập năm 2020 hướng dẫn hủy lớp ở trang nào?"), null);
});
test("BHYT distinguishes the requested duration from the school's collection round", () => {
  const amount = studentInsuranceAmount("toi can dong tien bao hiem y te trong 12 thang thi bao nhieu", "2026-12-12");
  assert.equal(amount?.status, "answered");
  assert.match(amount?.content ?? "", /683\.100 đồng/);
  assert.equal(amount?.citations[0].page, 1);
  assert.equal(studentInsuranceAmount("bhyt 12 thang bao nhieu nam 2025", "2026-12-12"), null);
  assert.equal(studentInsuranceAmount("han nop bhyt 12 thang bao nhieu", "2026-12-12"), null);
});
