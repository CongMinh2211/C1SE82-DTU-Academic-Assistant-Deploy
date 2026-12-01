import test from "node:test";
import assert from "node:assert/strict";
import { conversationSummary } from "../rag/dialogue";

test("summary uses previous replies and ignores provider failure messages", () => {
  const history = [{role:"user" as const,content:"Lịch thi?"},{role:"assistant" as const,content:"MGT 403 lớp Q thi ngày 22/12/2026 lúc 15h30. Địa điểm Hòa Khánh Nam."},{role:"assistant" as const,content:"Mình đang gặp lỗi khi chuẩn bị câu trả lời."}];
  for (const question of ["tóm tắt","tóm tắt ý chính đoạn chat trên"]) {
    const summary = conversationSummary(question,history)!;
    assert.match(summary,/22\/12\/2026/);
    assert.doesNotMatch(summary,/gặp lỗi/);
  }
  assert.equal(conversationSummary("lịch thi",history),null);
  assert.match(conversationSummary("tóm tắt",[])!,/Chưa có nội dung/);
});
