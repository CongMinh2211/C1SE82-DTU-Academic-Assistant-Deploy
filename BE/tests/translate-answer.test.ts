import test from "node:test";
import assert from "node:assert/strict";
import { alreadyInLanguage, preservesReferences, translateAnswer } from "../rag/translate-answer";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";
test("bản dịch phải giữ nguyên số, nguồn và đường dẫn", () => {
  const a="Học phí 2.000 đồng [1] https://example.edu.vn/";
  assert.equal(preservesReferences(a,"Fee 2.000 VND [1] https://example.edu.vn/"),true);
  assert.equal(preservesReferences(a,"Fee 3.000 VND [1] https://example.edu.vn/"),false);
  assert.equal(preservesReferences(a,"Fee 2.000 VND https://example.edu.vn/"),false);
});
test("chế độ tự động không gọi AI và giữ nguyên câu trả lời", async () => {
  assert.deepEqual(await translateAnswer("Nội dung [1]", "auto"),{text:"Nội dung [1]",translated:false});
});

test("phép tính thuần số được giữ nguyên khi chọn bất kỳ ngôn ngữ", async () => {
  const text = "1 + 1 = 2";
  for (const language of ["vi", "en", "hi", "ko", "zh"] as const)
    assert.deepEqual(await translateAnswer(text, language), { text, translated: false });
  assert.equal(alreadyInLanguage("1 + 1 = 2 because one plus one is two.", "vi"), false);
});

// Không gọi dịch lại khi câu đã đúng ngôn ngữ; nội dung mơ hồ vẫn phải qua kiểm tra dịch.
test("nhận diện câu trả lời đã đúng ngôn ngữ một cách thận trọng", async () => {
  assert.equal(alreadyInLanguage("Bạn có thể xem học phí của bạn tại trường [1].", "vi"), true);
  assert.equal(alreadyInLanguage("You can view the tuition information [1].", "en"), true);
  assert.equal(alreadyInLanguage("आप अपनी जानकारी यहाँ देख सकते हैं।", "hi"), true);
  assert.equal(alreadyInLanguage("K29 CMU 2026 [1]", "vi"), false);
  assert.deepEqual(await translateAnswer("You can view the tuition information [1].", "en"), {text:"You can view the tuition information [1].", translated:false});
});

test("an accented Vietnamese word at a token boundary skips unnecessary translation", async () => {
  const answer = "Trung tâm Giáo dục thể chất – Quốc phòng DTU có văn phòng tại 120 Hoàng Minh Thảo, Hòa Khánh Nam, Đà Nẵng [1].";
  assert.equal(alreadyInLanguage(answer, "vi"), true);
  assert.deepEqual(await translateAnswer(answer, "vi"), { text: answer, translated: false });
});

test("English payment instructions keep the literal Vietnamese transfer reference without translation", async () => {
  const answer = reviewedDtuAnswer("For the 2026-2027 academic year, I need to provide the payment reference details.", "2026-12-04");
  assert.ok(answer);
  assert.match(answer.content, /`nộp học phí HK I năm học 2026–2027`/);
  assert.equal(alreadyInLanguage(answer.content, "vi"), false);
  assert.deepEqual(await translateAnswer(answer.content, "en"), { text: answer.content, translated: false });
});
