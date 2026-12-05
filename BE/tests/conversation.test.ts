// Mục đích file: Kiểm thử: Các lời chào và trường hợp hội thoại không cần truy xuất tài liệu.
import test from "node:test";
import assert from "node:assert/strict";
import { quickConversation } from "../../BE/rag/intent";
import { answerQuestion } from "../../BE/rag/answer";
import { reviewedDtuAnswer } from "../../BE/rag/reviewed-dtu-answer";
import { asksCapabilities } from "../../BE/rag/dialogue";
import { tuitionFollowUp } from "../../BE/rag/context";
import { canonicalAcademicQuestion } from "../../BE/rag/academic-query-language";

// Lời chào thông thường được trả lời mà không cần tài liệu, web hay mô hình.
test("ordinary greetings work without retrieval, web or the model", async () => {
  const answer = await answerQuestion("xin chào", []);
  assert.equal(answer.status, "conversation");
  assert.equal(answer.webStatus, "not_needed");
  assert.deepEqual(answer.citations, []);
  assert.equal(answer.retrieval.length, 0);
  assert.ok(!answer.content.includes("chưa"));
});

test("explaining a greeting follows the immediately preceding topic without citations", async () => {
  const history = [
    { role: "user" as const, content: "điều kiện tốt nghiệp" },
    { role: "user" as const, content: "hello" },
    { role: "assistant" as const, content: quickConversation("hello")! },
  ];
  const answer = await answerQuestion("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.", history);
  assert.equal(answer.reason, "greeting_explanation");
  assert.equal(answer.status, "conversation");
  assert.match(answer.content, /Lời chào vừa rồi.*hỗ trợ bạn/);
  assert.deepEqual(answer.citations, []);
});

test("asking what the app can answer stays in capability support", async () => {
  const answer = await answerQuestion("bạn có thể trả lời được những gì?", [
    { role: "user", content: "giảng viên khoa công nghệ thông tin" },
  ]);
  assert.equal(answer.reason, "capabilities");
  assert.equal(answer.status, "conversation");
  assert.match(answer.content, /Tra cứu học vụ/);
  assert.deepEqual(answer.citations, []);
  assert.equal(asksCapabilities("Bạn có thể trả lời giúp mình học phí K29 không?"), false);
});

test("capability follow-ups explain the previous answer without academic retrieval", async () => {
  const question = "bạn có chức năng gì";
  const previous = await answerQuestion(question, []);
  const answer = await answerQuestion("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.", [
    { role: "user", content: "điều kiện tốt nghiệp" },
    { role: "user", content: question },
    { role: "assistant", ...previous },
  ]);
  assert.equal(answer.status, "conversation");
  assert.equal(answer.reason, "capabilities_explanation");
  assert.match(answer.content, /hướng dẫn từng bước.*soạn bản nháp/);
  assert.deepEqual(answer.citations, []);
  assert.equal(answer.webStatus, "not_needed");
});

test("abbreviated course registration uses the reviewed PDF and keeps it in the chat summary", async () => {
  const question = "dk hp dtu ntn";
  const answer = await answerQuestion(question, []);
  assert.equal(answer.status, "answered");
  assert.equal(answer.webStatus, "not_needed");
  assert.match(answer.content, /myDTU.*đợt do trường thông báo/);
  assert.match(answer.content, /Phiếu đăng ký môn học/);
  const [source] = answer.citations;
  assert.match(source.url ?? "", /banctsv-duytan\/.*sotaydangkyhoctapsv\.pdf$/);
  assert.equal(source.page, 5);
  assert.deepEqual(reviewedDtuAnswer("Đăng ký học phần tại DTU như thế nào?")?.citations, answer.citations);
  assert.equal(reviewedDtuAnswer("Đăng ký học phần DTU khi nào?"), null);
  const summary = await answerQuestion("Tóm tắt đoạn chat trên.", [
    { role: "user", content: question },
    { role: "assistant", ...answer },
  ]);
  assert.equal(summary.status, "conversation");
  assert.match(summary.content, /^Tóm tắt nội dung/);
  assert.match(summary.content, /myDTU/);
  assert.deepEqual(summary.citations, answer.citations);
});

test("a repeated explanation keeps the original academic question and source", async () => {
  const question = "giảng viên khoa đào tạo quốc tế";
  const askMore = "cụ thể hơn được không";
  const original = await answerQuestion(question, []);
  const history = [{ role: "user" as const, content: question }, { role: "assistant" as const, ...original }];
  const explained = await answerQuestion(askMore, history);
  const again = await answerQuestion(askMore, [...history, { role: "user", content: askMore }, { role: "assistant", ...explained }]);
  assert.equal(again.status, "answered");
  assert.match(again.content, /Khoa Đào tạo Quốc tế/);
  assert.deepEqual(again.citations, original.citations);
});

test("localized graduation switches topics and explanations preserve the dated DTU PDF", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T12:00:00Z") });
  const tuition = { role: "user" as const, content: "Học phí K29 mã 410(CMU) năm học 2026-2027" };
  for (const [locale, question, followUp, simple] of [
    ["ko", "DTU 2026년 12월 학부 졸업 인정 요건은 무엇인가요?", "방금 답변을 더 쉽게 설명해 주세요.", /^쉽게 말하면/],
    ["zh", "DTU 2026年12月本科毕业认定有哪些条件？", "请把刚才的回答解释得更简单一点。", /^简单说/],
    ["hi", "DTU में दिसंबर 2026 में स्नातक की डिग्री पाने के लिए क्या शर्तें हैं?", "पिछला उत्तर आसान शब्दों में समझाइए।", /^आसान शब्दों में/],
  ] as const) {
    const answer = await answerQuestion(question, [tuition]);
    assert.match(answer.localizedContent?.[locale] ?? "", /2\.00\/4\.00/);
    const history = [tuition, { role: "user" as const, content: question }, { role: "assistant" as const, ...answer }];
    const explanation = await answerQuestion(followUp, history);
    assert.match(explanation.localizedContent?.[locale] ?? "", simple);
    assert.deepEqual(explanation.citations, answer.citations);
    assert.match(explanation.citations[0]?.url ?? "", /639235058923923299-khtn122026\.pdf$/);
    assert.equal(explanation.citations[0]?.page, 6);
    assert.equal(explanation.citations[0]?.pageEnd, 7);
    assert.equal(tuitionFollowUp("Còn K27 thì sao?", [tuition, { role: "user", content: canonicalAcademicQuestion(question) }]), null);
  }
});

test("the general lecturer count uses the 2026 full-time figure, with 2025 as a historical lookup", () => {
  const answer = reviewedDtuAnswer("trường có bao nhiêu giảng viên", "2026-12-04");
  assert.match(answer?.content || "", /1\.013 giảng viên toàn thời gian/);
  assert.match(answer?.content || "", /29\/06\/2026/);
  assert.equal(answer?.citations[0].page, 9);
  assert.match(answer?.citations[0].url || "", /bc-31-bao-cao-thuong-nien-2026\.pdf$/);
  assert.match(reviewedDtuAnswer("trường có bao nhiêu giảng viên năm 2025", "2026-12-04")?.content || "", /1\.142/);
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

test("app orientation completes without document retrieval and leaves concrete policy questions to lookup", async () => {
  const orientation = await answerQuestion("giải đáp thắc mắc", [], false);
  assert.equal(orientation.reason, "capabilities");
  const next = await answerQuestion("bạn làm được gì", [{role:"user",content:"giải đáp thắc mắc"}], false);
  assert.equal(next.reason, "capabilities");
  assert.equal(next.citations.length, 0);
  const { asksCapabilities } = await import("../rag/dialogue");
  assert.equal(asksCapabilities("giải đáp thắc mắc về học phí K30"), false);
});
