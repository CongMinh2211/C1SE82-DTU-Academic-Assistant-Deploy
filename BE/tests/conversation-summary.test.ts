import test from "node:test";
import assert from "node:assert/strict";
import { conversationSummary, type Turn } from "../rag/dialogue";
import { answerQuestion } from "../rag/answer";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";

test("summary uses previous replies and ignores provider failure messages", () => {
  const history = [{role:"user" as const,content:"Lịch thi?"},{role:"assistant" as const,content:"MGT 403 lớp Q thi ngày 22/12/2026 lúc 15h30. Địa điểm Hòa Khánh Nam."},{role:"assistant" as const,content:"Mình đang gặp lỗi khi chuẩn bị câu trả lời."}];
  for (const question of ["tóm tắt","tóm tắt ý chính đoạn chat trên"]) {
    const summary = conversationSummary(question,history)!.content;
    assert.match(summary,/22\/12\/2026/);
    assert.doesNotMatch(summary,/gặp lỗi/);
  }
  assert.equal(conversationSummary("lịch thi",history),null);
  assert.match(conversationSummary("tóm tắt",[])!.content,/Chưa có nội dung/);
});

test("summary keeps the five latest substantive exchanges in order, including after a failed turn", () => {
  const topics = ["Bảng điểm", "Học lại", "Học bổng", "Đổi lớp", "Cấp giấy xác nhận", "Thư viện"];
  const history: Turn[] = topics.flatMap(topic => [
    { role: "user", content: topic },
    { role: "assistant", content: `Giải đáp cho mục ${topic}.`, status: "answered" },
  ]);
  history.push({ role: "user", content: "Email giảng viên" }, { role: "assistant", content: "Thiếu nguồn.", status: "insufficient" });
  const summary = conversationSummary("Tóm tắt 5 lượt gần nhất của cuộc hội thoại", history)!;
  assert.deepEqual(summary.content.match(/^• .+$/gm), topics.slice(1).map(topic => "• " + topic));
});

test("summary keeps the figures below the headings in a structured answer", () => {
  const source = reviewedDtuAnswer("in bảng điểm")!.citations[0];
  const summary = conversationSummary("Tóm tắt đoạn chat trên", [
    { role: "user", content: "Học phí mã ngành 102?" },
    { role: "assistant", status: "answered", content: "Khóa K29 · Công nghệ Phần mềm\nNăm học 2026–2027\n• Học phí học kỳ: 17.600.000 đồng.\n• Đơn giá tín chỉ: 1.100.000 đồng. [1]", citations: [source] },
  ])!;
  assert.match(summary.content, /17\.600\.000 đồng/);
  assert.match(summary.content, /1\.100\.000 đồng\. \[1\]/);
  assert.deepEqual(summary.citations, [source]);
});

test("step recap keeps the full cited procedure after a focused follow-up and source request", async () => {
  const base = reviewedDtuAnswer("in bảng điểm")!.citations[0];
  const pdf = [3, 4, 5].map((page, i) => ({
    ...base, id: String(i + 1), documentId: "guide", revisionId: "guide-v1", chunkId: "guide-" + page, page, pageEnd: page, quote: "Bước " + (i + 1),
  }));
  const history: Turn[] = [
    { role: "user", content: "Hướng dẫn nộp phiếu cho đến khi được xác nhận" },
    { role: "assistant", status: "answered", content: "Bước 1: Đầu tiên, mở biểu mẫu. [1]\n\nBước 2: Tiếp theo, điền và nộp phiếu. [2]\n\nBước 3: Sau đó, xác nhận trên email. [3]", citations: pdf },
    { role: "user", content: "Sau khi nộp phiếu thì làm gì tiếp?" },
    { role: "assistant", status: "answered", content: "Sau khi nộp phiếu, xác nhận trên email. [1]", citations: [{ ...pdf[2], id: "1" }] },
  ];
  const sources = await answerQuestion("Nguồn của bước đó ở trang nào?", history, false);
  assert.deepEqual(sources.citations.map(c => c.page), [5]);
  history.push({ role: "user", content: "Nguồn của bước đó ở trang nào?" }, { role: "assistant", ...sources });
  const recap = await answerQuestion("Tóm tắt các bước vừa nói để em làm theo.", history, false);
  assert.equal(recap.reason, "conversation_summary");
  assert.doesNotMatch(recap.content, /^\d+\. Bước \d+/m);
  assert.match(recap.content, /xác nhận trên email\. \[3\]/);
  assert.deepEqual(recap.citations.map(c => c.page), [3, 4, 5]);
});

test("summary renumbers citations from separate replies and removes unknown markers", () => {
  const transcript = reviewedDtuAnswer("in bảng điểm")!;
  const exam = reviewedDtuAnswer("phúc khảo bài thi")!;
  const summary = conversationSummary("Tóm tắt đoạn chat trên và giữ nguồn.", [
    { role: "user", content: "in bảng điểm" },
    { role: "assistant", ...transcript },
    { role: "user", content: "phúc khảo bài thi" },
    { role: "assistant", ...exam, content: exam.content + " [99]" },
  ])!;
  assert.deepEqual(summary.citations.map(c => [c.id, c.url]), [
    ["1", transcript.citations[0].url], ["2", exam.citations[0].url],
  ]);
  assert.match(summary.content, /Ban Đào tạo\. \[1\]/);
  assert.match(summary.content, /Trung tâm Khảo thí\. \[2\]/);
  assert.doesNotMatch(summary.content, /\[99\]/);
});

test("the reported thesis conversation gives an example, a compact summary and a simpler explanation", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-04T12:00:00Z") });
  const history: Turn[] = [];
  const ask = async (question: string) => {
    const answer = await answerQuestion(question, history);
    history.push({ role: "user", content: question }, { role: "assistant", ...answer });
    return answer;
  };
  const original = await ask("Sinh viên muốn làm Khóa luận tốt nghiệp (KLTN) hoặc Đồ án tốt nghiệp (ĐATN) thì cần điều kiện gì?");
  const [source] = original.citations;
  assert.match(source.url ?? "", /639235058923923299-khtn122026\.pdf$/);
  assert.equal(source.page, 2);
  assert.equal(source.pageEnd, 3);
  const example = await ask("Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.");
  assert.match(example.content, /Ví dụ minh họa/);
  assert.match(example.content, /3,10.*2,00.*chưa đạt.*3,20/);
  assert.match(example.content, /6 tín chỉ.*120 tín chỉ.*5%/);
  assert.deepEqual(example.citations, original.citations);
  const explained = await ask("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.");
  assert.match(explained.content, /Chuyên ngành của bạn có cho chọn/);
  assert.match(explained.content, /cộng tín chỉ.*chia cho/);
  assert.notEqual(explained.content, original.content);
  assert.deepEqual(explained.citations, original.citations);
  const recap = await ask("Tóm tắt đoạn chat trên");
  assert.ok(recap.content.length < original.content.length);
  assert.ok(recap.content.length < explained.content.length);
  assert.equal((recap.content.match(/3,20/g) ?? []).length, 1);
  assert.doesNotMatch(recap.content, /3,10|Ví dụ minh họa/);
  assert.deepEqual(recap.citations, original.citations);
  const simple = await ask("Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.");
  assert.match(simple.content, /2,00.*ngưỡng GPA chung/);
  assert.match(simple.content, /chuyên ngành cho chọn.*3,20/);
  assert.match(simple.content, /Ví dụ minh họa.*3,10/);
  assert.ok(simple.content.length < explained.content.length);
  assert.deepEqual(simple.citations, original.citations);
  const shorthand = await ask("cho vd di");
  assert.match(shorthand.content, /Giả sử chuyên ngành/);
  assert.deepEqual(shorthand.citations, original.citations);
});

test("summary skips repeated questions and source links from failed follow-ups", () => {
  const good = reviewedDtuAnswer("in bảng điểm")!;
  const bad = reviewedDtuAnswer("phúc khảo bài thi")!;
  const summary = conversationSummary("tóm tắt", [
    { role: "user", content: "in bảng điểm" },
    { role: "assistant", ...good },
    { role: "user", content: "in bảng điểm?" },
    { role: "assistant", ...good },
    { role: "user", content: "cho vd" },
    { role: "assistant", status: "insufficient", content: "Chưa đủ nguồn [1].", citations: bad.citations },
    { role: "user", content: "Giải thích kỹ hơn" },
    { role: "assistant", status: "answered", content: "Nói lại toàn bộ phần trước [1].", citations: good.citations },
  ])!;
  assert.equal((summary.content.match(/in bảng điểm/gi) ?? []).length, 1);
  assert.doesNotMatch(summary.content, /Chưa đủ nguồn|Nói lại toàn bộ/);
  assert.deepEqual(summary.citations, good.citations);
});

test("R2: summary keeps lines beyond paragraph 6 and their citations while preserving char limit and excluding previousAnswerIntent turns", () => {
  const src1 = reviewedDtuAnswer("in bảng điểm")!.citations[0];
  const src2 = reviewedDtuAnswer("phúc khảo bài thi")!.citations[0];
  const multiParagraph = [
    "Đoạn 1: Mở đầu quy trình.",
    "Đoạn 2: Nộp hồ sơ tại Ban Đào tạo. [1]",
    "Đoạn 3: Kiểm tra thông tin cá nhân.",
    "Đoạn 4: Xác nhận mã học phần.",
    "Đoạn 5: Chờ hệ thống ghi nhận.",
    "Đoạn 6: Theo dõi trạng thái.",
    "Đoạn 7: Nếu cần xem lại bài thi, nộp đơn tại Trung tâm Khảo thí. [2]",
    "Đoạn 8: Hoàn tất và lưu biên nhận.",
  ].join("\n");

  const summary = conversationSummary("Tóm tắt đoạn chat trên", [
    { role: "user", content: "Thủ tục in bảng điểm và phúc khảo?" },
    { role: "assistant", status: "answered", content: multiParagraph, citations: [src1, { ...src2, id: "2" }] },
    { role: "user", content: "Cho ví dụ minh họa" },
    { role: "assistant", status: "answered", content: "Ví dụ minh họa riêng không vào tóm tắt [1].", citations: [src1] },
  ])!;

  assert.match(summary.content, /Trung tâm Khảo thí\. \[2\]/);
  assert.match(summary.content, /Hoàn tất và lưu biên nhận\./);
  assert.equal(summary.citations.length, 2);
  assert.deepEqual(summary.citations.map((c) => c.url), [src1.url, src2.url]);
  assert.doesNotMatch(summary.content, /Ví dụ minh họa riêng/);

  // Long multi-paragraph answer (> 1200 chars) still respects the per-exchange char limit (~750 + sentence completion tolerance)
  const veryLong = [
    "Mục 1: Hướng dẫn chi tiết bước một. [1]",
    "Mục 2: " + "Nội dung giải thích bổ sung rất dài. ".repeat(10),
    "Mục 3: " + "Thông tin chi tiết thêm ở đoạn giữa. ".repeat(10),
    "Mục 4: " + "Các lưu ý mở rộng tiếp theo. ".repeat(10),
    "Mục 5: " + "Chi tiết bổ sung ở đoạn thứ năm. ".repeat(6),
    "Mục 6: " + "Chi tiết bổ sung ở đoạn thứ sáu. ".repeat(6),
    "Mục 7: Kết thúc tại Trung tâm Khảo thí. [2]",
  ].join("\n");
  const bounded = conversationSummary("Tóm tắt đoạn chat trên", [
    { role: "user", content: "Quy trình dài?" },
    { role: "assistant", status: "answered", content: veryLong, citations: [src1, { ...src2, id: "2" }] },
  ])!;
  assert.ok(bounded.content.length <= 1150, `expected bounded excerpt length, got ${bounded.content.length}`);
});

test("R2: summary falls back to non-error conversation exchanges when exchanges.size === 0 and stays safe on error-only history", () => {
  const studyPlanHistory: Turn[] = [
    { role: "user", content: "Lập kế hoạch ôn thi SQL 2 ngày mỗi ngày 45 phút" },
    {
      role: "assistant",
      status: "conversation",
      content: "Lịch ôn SQL gợi ý trong 2 ngày, mỗi ngày 45 phút.\n\nNgày 1 · SELECT và WHERE.\n\nNgày 2 · JOIN.",
      citations: [],
    },
  ];
  const summarized = conversationSummary("Tóm tắt đoạn chat trên", studyPlanHistory)!;
  assert.match(summarized.content, /Tóm tắt nội dung đã trao đổi gần đây/);
  assert.match(summarized.content, /SQL/);
  assert.match(summarized.content, /SELECT và WHERE/);
  assert.deepEqual(summarized.citations, []);

  const insufficientOnly = conversationSummary("Tóm tắt đoạn chat trên", [
    { role: "user", content: "Hỏi quy định chưa có" },
    { role: "assistant", status: "insufficient", content: "Mình chưa tìm thấy nguồn phù hợp.", citations: [] },
    { role: "user", content: "Cho ví dụ" },
    { role: "assistant", status: "error", content: "Mình đang gặp lỗi khi chuẩn bị câu trả lời.", citations: [] },
  ])!;
  assert.match(insufficientOnly.content, /Chưa có nội dung/);
  assert.deepEqual(insufficientOnly.citations, []);
});
