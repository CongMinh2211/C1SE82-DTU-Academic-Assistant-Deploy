import test from "node:test";
import assert from "node:assert/strict";
import { conversationSummary } from "../rag/dialogue";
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
