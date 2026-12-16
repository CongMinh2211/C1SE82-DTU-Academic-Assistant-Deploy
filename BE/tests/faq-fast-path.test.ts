// Mục đích file: Kiểm thử: FAQ trùng câu hỏi chỉ được trả trực tiếp khi có nguồn hợp lệ.
import test from "node:test";
import assert from "node:assert/strict";
import { approvedFaqAnswer, currentFaqAnswer } from "../../BE/rag/faq-answer";

const faq = {
  question: "Đăng ký học phần ở đâu?",
  answer: "Xem trên cổng đào tạo.",
  chunk_id: "c1",
  document_id: "d1",
  revision_id: "r1",
  title: "Hướng dẫn",
  version: 1,
  page: 2,
  page_end: 2,
  section: "Đăng ký",
  text: "Xem trên cổng đào tạo.",
  scope: "Sinh viên",
  source_url: "https://pdaotao.duytan.edu.vn/",
};

// FAQ trùng sau chuẩn hóa phải trả câu đã duyệt và thông tin phiên bản nguồn.
test("FAQ đã duyệt trả lời ngay với nguồn khi câu hỏi trùng sau chuẩn hóa", () => {
  const result = approvedFaqAnswer("dang ky hoc phan o dau!", [faq]);
  assert.equal(result?.reason, "approved_faq");
  assert.equal(result?.citations[0].revisionId, "r1");
  assert.match(result!.content, /\[1\]/);
});
// Các FAQ không khớp, trùng hoặc thiếu đoạn nguồn không được đi tắt.
test("không trả lời FAQ khi khác câu hỏi, trùng mâu thuẫn hoặc thiếu nội dung nguồn", () => {
  assert.equal(approvedFaqAnswer("đăng ký học phần khi nào?", [faq]), null);
  assert.equal(
    approvedFaqAnswer(faq.question, [faq, { ...faq, answer: "Khác" }]),
    null,
  );
  assert.equal(approvedFaqAnswer(faq.question, [{ ...faq, text: "" }]), null);
});

test("an older graduation FAQ cannot answer an unscoped starter for a later round", () => {
  const question = "Cần điều kiện gì để được xét tốt nghiệp?";
  const historical = { ...faq, question, answer: "Theo kế hoạch tốt nghiệp DTU đợt tháng 9/2026." };
  assert.equal(currentFaqAnswer(question, [historical], "2026-12-15"), null);
  assert.equal(currentFaqAnswer(question, [historical], "2026-09-15")?.status, "answered");
  const explicit = "Điều kiện tốt nghiệp đợt tháng 9/2026?";
  assert.equal(currentFaqAnswer(explicit, [{ ...historical, question: explicit }], "2026-12-15")?.status, "answered");
});

test("approved aliases retain cohort and semester, and refuse ambiguous matches", () => {
  const reviewed = {
    ...faq,
    question: "K29 đăng ký học phần học kỳ II ở đâu?",
    aliases: ["dk hp K29 hk2 ở đâu", "dk hp K30 hk2 ở đâu"],
  };
  assert.equal(currentFaqAnswer("DK HP K29 HK2 o dau?", [reviewed], "2026-12-16")?.citations[0].chunkId, "c1");
  assert.equal(currentFaqAnswer("dk hp K30 hk2 ở đâu", [reviewed], "2026-12-16"), null);
  assert.equal(currentFaqAnswer("dk hp K29 hk1 ở đâu", [reviewed], "2026-12-16"), null);
  assert.equal(currentFaqAnswer("dk hp K29 hk2 ở đâu", [reviewed, { ...reviewed, id: "other" }], "2026-12-16"), null);
});

test("a graduation recognition question cannot reuse a thesis defense alias", () => {
  const question = "Thiếu GDQP có được công nhận tốt nghiệp không?";
  const reviewed = { ...faq, question: "Thiếu GDQP có được bảo vệ khóa luận không?", aliases: [question] };
  assert.equal(currentFaqAnswer(question, [reviewed], "2026-12-16"), null);
});
