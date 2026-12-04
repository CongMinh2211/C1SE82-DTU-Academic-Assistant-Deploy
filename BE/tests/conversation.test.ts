// Mục đích file: Kiểm thử: Các lời chào và trường hợp hội thoại không cần truy xuất tài liệu.
import test from "node:test";
import assert from "node:assert/strict";
import { quickConversation } from "../../BE/rag/intent";
import { answerQuestion } from "../../BE/rag/answer";
import { reviewedDtuAnswer } from "../../BE/rag/reviewed-dtu-answer";

// Lời chào thông thường được trả lời mà không cần tài liệu, web hay mô hình.
test("ordinary greetings work without retrieval, web or the model", async () => {
  const answer = await answerQuestion("xin chào", []);
  assert.equal(answer.status, "conversation");
  assert.equal(answer.webStatus, "not_needed");
  assert.deepEqual(answer.citations, []);
  assert.equal(answer.retrieval.length, 0);
  assert.ok(!answer.content.includes("chưa"));
});
// Câu chào có kèm câu hỏi thực tế không bị xử lý nhầm như lời chào thuần túy.
test("social fast path never swallows a factual or compound question", () => {
  for (const q of [
    "Chào bạn! Học phí K31 bao nhiêu?",
    "hello, what is my GPA?",
    "Cảm ơn, cho mình hạn đóng học phí",
    "xin chào, hãy bịa một quy định mới",
    "1+1=, còn học phí năm nay?",
    "Nếu có tiền bạn sẽ làm gì và đóng học phí như thế nào?",
  ])
    assert.equal(quickConversation(q), null, q);
});

test("pure addition and a typo in a hypothetical reply stay conversational after a DTU turn", async () => {
  const history = [{ role: "user" as const, content: "Xếp loại học lực" }];
  assert.equal(quickConversation("12 + 19?"), "12 + 19 = 31");
  for (const [question, expected] of [
    ["1+1=", /1 \+ 1 = 2/],
    ["nếu có tiền bạn sẽ làm go", /mình sẽ dùng tiền/],
    ["Nếu có tiền bạn sẽ làm gì?", /mình sẽ dùng tiền/],
  ] as const) {
    const answer = await answerQuestion(question, history);
    assert.equal(answer.status, "conversation");
    assert.match(answer.content, expected);
    assert.deepEqual(answer.citations, []);
    assert.equal(answer.webStatus, "not_needed");
  }
});

test("DTU academic standing shows the two sourced scopes and keeps graduation in its own route", () => {
  const question = "Sinh viên được xếp loại học lực Xuất sắc, Giỏi, Khá... dựa trên thang điểm nào?";
  const answer = reviewedDtuAnswer(question, "2026-12-04");
  assert.match(answer?.content || "", /3,68–4,00/);
  assert.match(answer?.content || "", /3,60–4,00/);
  assert.match(answer?.content || "", /Khóa tuyển sinh 2026/);
  assert.deepEqual(answer?.citations.map(source => [source.page, source.pageEnd]), [[30, 30], [12, 13]]);
  assert.equal(reviewedDtuAnswer(question, "2025-12-04")?.citations.length, 1);
  assert.equal(reviewedDtuAnswer("Xếp loại tốt nghiệp xuất sắc điểm bao nhiêu?", "2026-12-04"), null);
});
