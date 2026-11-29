import test from "node:test";
import assert from "node:assert/strict";
import { rewriteAcademicFollowUp } from "../rag/context";
const user = (content: string) => ({role: "user" as const, content});
test("giữ thủ tục và câu hỏi bổ sung, tách chủ đề và hội thoại mới", () => {
  const first = user("Hồ sơ tốt nghiệp tháng 12 gồm gì?");
  const more = user("Nộp ở đâu?");
  assert.equal(rewriteAcademicFollowUp(more.content,[first]), first.content+" — "+more.content);
  assert.equal(rewriteAcademicFollowUp("Cụ thể hơn?",[first,more]), first.content+" — "+more.content+" — Cụ thể hơn?");
  assert.equal(rewriteAcademicFollowUp("Nộp ở đâu?",[]),null);
  assert.equal(rewriteAcademicFollowUp("Nộp ở đâu?",[first,user("code html")]),null);
  assert.equal(rewriteAcademicFollowUp("Lịch thi K30?",[first]),null);
});
