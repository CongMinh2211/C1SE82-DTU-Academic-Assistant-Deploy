import test from "node:test";
import assert from "node:assert/strict";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";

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
