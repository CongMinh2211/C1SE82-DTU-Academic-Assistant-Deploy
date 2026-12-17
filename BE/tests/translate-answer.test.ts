import test from "node:test";
import assert from "node:assert/strict";
import { alreadyInLanguage, preservesReferences, translateAnswer } from "../rag/translate-answer";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";
import { answerQuestion } from "../rag/answer";
import { answerLanguageForQuestion } from "../rag/translate-answer";

test("Vietnamese không dấu can gi does not trigger English auto detection", () => {
  assert.equal(answerLanguageForQuestion("auto", "dk lam kltn hoac datn can gi"), "vi");
  assert.equal(answerLanguageForQuestion("auto", "Can students do a thesis?"), "en");
  assert.equal(answerLanguageForQuestion("en", "dk lam kltn hoac datn can gi"), "en");
});
test("bản dịch phải giữ nguyên số, nguồn và đường dẫn", () => {
  const a="Học phí 2.000 đồng [1] https://example.edu.vn/";
  assert.equal(preservesReferences(a,"Fee 2.000 VND [1] https://example.edu.vn/"),true);
  assert.equal(preservesReferences(a,"Fee 3.000 VND [1] https://example.edu.vn/"),false);
  assert.equal(preservesReferences(a,"Fee 2.000 VND https://example.edu.vn/"),false);
  // Cho phép đổi dấu thập phân và trật tự tỷ lệ GPA theo ngữ pháp tiếng Hàn/Anh/Trung/Hindi nhưng giữ nguyên giá trị số.
  assert.equal(preservesReferences("ĐTBTL từ 2,00/4,00 trở lên [1]", "누적 평점 4.0 만점 기준 2.00 이상 [1]"), true);
  assert.equal(preservesReferences("ĐTBTL từ 2,00/4,00 trở lên [1]", "GPA 2.00/4.00 or higher [1]"), true);
  assert.equal(preservesReferences("ĐTBTL từ 2,00/4,00 trở lên [1]", "GPA 2.50/4.00 or higher [1]"), false);
  assert.equal(preservesReferences("Học phí 2.000 đồng [1]", "Fee 2 VND [1]"), false);
  assert.equal(preservesReferences("Hạn nộp 20/11/2026 [1]", "Deadline 20/12/2026 [1]"), false);
});

test("hội thoại ngắn và hỏi nguồn hoạt động trực tiếp bằng đủ 5 ngôn ngữ không cần dịch", async () => {
  for (const [lang, greet] of [
    ["vi", "xin chào"],
    ["en", "hello"],
    ["hi", "नमस्ते"],
    ["ko", "안녕하세요"],
    ["zh", "你好"],
  ] as const) {
    const reply = await answerQuestion("xin chào", [], false, undefined, false, undefined, [], lang);
    assert.equal(reply.status, "conversation");
    assert.ok(alreadyInLanguage(reply.content, lang), `Expected greeting in ${lang}: ${reply.content}`);
    const nativeGreet = await answerQuestion(greet, [], false);
    assert.equal(nativeGreet.status, "conversation");
    assert.ok(alreadyInLanguage(nativeGreet.content, lang), `Expected auto greeting in ${lang}: ${nativeGreet.content}`);
    const sources = await answerQuestion("nguồn đâu", [
      { role: "user", content: "test" },
      { role: "assistant", status: "answered", content: "ok [1]", citations: [{ id: "1", chunkId: "c1", documentId: "d1", revisionId: "r1", title: "Quy định 3197", version: 1, page: 11, pageEnd: 11, section: "", quote: "q", scope: "s" }] },
    ], false, undefined, false, undefined, [], lang);
    assert.equal(sources.reason, "prior_answer_sources");
    assert.ok(alreadyInLanguage(sources.content, lang), `Expected sources in ${lang}: ${sources.content}`);
  }
});

test("nhận diện tiếng Hàn từ chối đoạn còn nguyên tiếng Việt nhưng chấp nhận tiếng Hàn tự nhiên", () => {
  assert.equal(alreadyInLanguage("졸업논문(KLTN)을 수행하려면 누적 평점이 2.00/4.00 이상이어야 합니다 [1].", "ko"), true);
  assert.equal(
    alreadyInLanguage("번역을 확인하지 못해 아래에 원문을 표시합니다.\n\nSinh viên muốn làm Khóa luận tốt nghiệp cần đạt điểm trung bình tích lũy và không bị kỷ luật [1].", "ko"),
    false,
  );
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

test("five languages select the same reviewed library and registration sources", async () => {
  for (const [language, library, registration] of [
    ["vi", "Thư viện DTU ở đâu?", "đkhp dtu ntn"],
    ["en", "Where is the DTU library?", "How do I register for courses at DTU?"],
    ["hi", "DTU का पुस्तकालय कहाँ है?", "DTU में पाठ्यक्रमों के लिए पंजीकरण कैसे करूँ?"],
    ["ko", "DTU 도서관은 어디에 있나요?", "DTU 수강 신청은 어떻게 하나요?"],
    ["zh", "DTU 的图书馆在哪里？", "在 DTU 如何选课？"],
  ] as const) {
    for (const [question, url, pages] of [
      [library, /sbe\.duytan\.edu\.vn\/library-services\/19$/, 1],
      [registration, /sotaydangkyhoctapsv\.pdf$/, 5],
    ] as const) {
      assert.equal(answerLanguageForQuestion("auto", question), language);
      const answer = await answerQuestion(question, []);
      assert.equal(answer.status, "answered", question);
      assert.match(answer.citations[0]?.url ?? "", url);
      assert.equal(answer.citations[0]?.page, pages);
      const text = answer.localizedContent?.[language] ?? "";
      assert.ok(alreadyInLanguage(text, language), question);
      assert.match(text, /\[1\]/);
    }
  }
});

test("answering a translated capability follow-up keeps the same topic on every turn", async () => {
  for (const [language, question, followUp] of [
    ["hi", "आप क्या कर सकते हैं?", "फिर से समझाइए।"],
    ["ko", "어떤 기능이 있나요?", "다시 설명해 주세요."],
    ["zh", "你有什么功能？", "请再解释一下。"],
  ] as const) {
    const first = await answerQuestion(question, []);
    const answer = await answerQuestion(followUp, [{ role: "user", content: question }, { role: "assistant", ...first }]);
    assert.equal(first.reason, "capabilities");
    assert.equal(answer.reason, "capabilities_explanation");
    assert.ok(alreadyInLanguage(answer.localizedContent?.[language] ?? "", language));
    assert.deepEqual(answer.citations, []);
  }
});

test("a short sourced Vietnamese reply about a defense room skips the translator", async () => {
  const text = "Nhóm **C1SE.11** bảo vệ tại **phòng 505G**, Hội đồng 1 [1], Tòa G, cơ sở 120 Hoàng Minh Thảo [2].";
  assert.deepEqual(await translateAnswer(text, "vi"), { text, translated: false });
  assert.equal(alreadyInLanguage("Meet at Hoa Khanh Nam in room 505G [1].", "vi"), false);
  const sourceReplay = "Nguồn mình đã dùng trong câu trả lời đó\n\n• Hướng dẫn cấp giấy xác nhận sinh viên online · Trang 2 [1]";
  assert.equal(alreadyInLanguage(sourceReplay, "vi"), true);
  assert.deepEqual(await translateAnswer(sourceReplay, "vi"), { text: sourceReplay, translated: false });
});

test("preservesReferences tolerates dash/thousand/decimal formatting variants across KO/ZH/HI/EN", () => {
  assert.equal(preservesReferences("Học phí năm học 2026–2027 là 18.160.000 đồng [1]", "2026-2027학년도 등록금은 18,160,000동입니다 [1]"), true);
  assert.equal(preservesReferences("Giỏi từ 3,34–3,67 trên thang 4,00 [1]", "우수(Giỏi)는 4.0 만점 기준 3.34~3.67입니다 [1]"), true);
  assert.equal(preservesReferences("Học phí 2026–2027 là 18.160.000 đồng [1]", "2026-2027 Tuition is 19,160,000 VND [1]"), false);
  assert.equal(preservesReferences("Xem tại https://duytan.edu.vn [1]", "请查看 https://duytan.edu.vn。[1]"), true);
  assert.equal(preservesReferences("Xem tại https://duytan.edu.vn [1]", "See https://duytan.edu.vn. [1]"), true);
});

test("alreadyInLanguage accepts English answers citing Vietnamese document titles while rejecting untranslated Vietnamese", () => {
  assert.equal(
    alreadyInLanguage("Please check Thông tư 56/2026/TT-BGDĐT and Đơn đề nghị hoãn thi và thi ghép học phần for details. [1]", "en"),
    true,
  );
  assert.equal(
    alreadyInLanguage("According to Quy định 3197 về đào tạo theo tín chỉ, students must register on myDTU before the deadline. [1]", "en"),
    true,
  );
  assert.equal(alreadyInLanguage("Xin chào! Hello", "en"), false);
  assert.equal(alreadyInLanguage("Theo Quy định 3197, sinh viên phải đăng ký học phần trước hạn. [1]", "en"), false);
});

test("translateQueryToVietnamese translates KO/ZH/HI/EN queries with a provider and returns null when offline", async () => {
  const { translateQueryToVietnamese } = await import("../rag/translate-answer");
  const { createServer } = await import("node:http");
  const oldKey = process.env.SAVEGATE_API_KEY;
  const oldUrl = process.env.SAVEGATE_BASE_URL;
  delete process.env.SAVEGATE_API_KEY;
  for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];
  assert.equal(await translateQueryToVietnamese("K30 102(CMU) 등록금 얼마인가요?", "ko"), null);

  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const msg = JSON.parse(raw).messages.at(-1).content;
    const parsed = JSON.parse(typeof msg === "string" ? msg : msg[0].text);
    const out = { vi: `Học phí K30 mã 102(CMU) năm học 2026-2027 (${parsed.sourceLanguage})` };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "tq", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No port");
  process.env.SAVEGATE_API_KEY = "fixture";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  try {
    const vi = await translateQueryToVietnamese("2026-2027 K30 102(CMU) 등록금 얼마인가요?", "ko");
    assert.match(vi ?? "", /K30.*102\(CMU\).*2026-2027/);
  } finally {
    if (oldKey === undefined) delete process.env.SAVEGATE_API_KEY; else process.env.SAVEGATE_API_KEY = oldKey;
    if (oldUrl === undefined) delete process.env.SAVEGATE_BASE_URL; else process.env.SAVEGATE_BASE_URL = oldUrl;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("resolveChatTargetLanguage detects non-Vietnamese user prompts even when savedPreference is default vi", async () => {
  const { resolveChatTargetLanguage } = await import("../rag/translate-answer");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "What is the tuition fee for Software Engineering CMU K29?"), "en");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "DTU 등록 학비는 얼마인가요? 소프트웨어 공학 K30"), "ko");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "在 DTU 如何选课？"), "zh");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "DTU का पुस्तकालय कहाँ है?"), "hi");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "dk lam kltn can gi"), "vi");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "Học phí K30 bao nhiêu?"), "vi");
  assert.equal(resolveChatTargetLanguage(undefined, "vi", "Answer in Vietnamese: What is the tuition fee?"), "vi");
  assert.equal(resolveChatTargetLanguage("vi", "en", "What is the tuition fee for Software Engineering CMU K29?"), "vi");
  assert.equal(resolveChatTargetLanguage(undefined, "ko", "Học phí K30 bao nhiêu?"), "ko");
});

test("alreadyInLanguage('ko') rejects stray Han/Chinese characters leaked inside Korean text", async () => {
  const { alreadyInLanguage } = await import("../rag/translate-answer");
  assert.equal(alreadyInLanguage("형사责任追究 대상이 아니고 졸업 시험을 볼 수 있습니다.", "ko"), false);
  assert.equal(alreadyInLanguage("형사 책임 추궁 대상이 아니고 졸업 시험을 볼 수 있습니다.", "ko"), true);
});
