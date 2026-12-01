import test from "node:test";
import assert from "node:assert/strict";
import { examQuery, matchesExamRow, resolveExamQuestion } from "../rag/exam-query";

const row = "Mã môn (G544): MGT 403 | Khối thi (J544): MGT 403 (A-AA-AC-AG-AI-Q-S-W)";
test("class follow-ups retain course context and stop after topic changes", () => {
  const history = [{role:"user",content:"lịch thi MGT 403"},{role:"assistant",content:"Bạn thuộc lớp nào?"}];
  assert.equal(resolveExamQuestion("Q",history),"lịch thi MGT 403 lớp q");
  assert.equal(resolveExamQuestion("lớp AA",history),"lịch thi MGT 403 lớp aa");
  assert.equal(resolveExamQuestion("MGT 403Q",history),"lịch thi MGT 403Q");
  assert.equal(resolveExamQuestion("Q",[...history,{role:"user",content:"học phí bao nhiêu"}]),null);
  assert.equal(examQuery("lịch thi MGT 403 tất cả các lớp")?.group,"");
});
test("exam query separates course code and class suffix", () => {
  assert.deepEqual(examQuery("lịch thi môn Mgt 403q"), {course:"MGT 403",group:"Q"});
  assert.ok(matchesExamRow(row, examQuery("lịch thi môn Mgt 403q")!));
  assert.ok(matchesExamRow(row, examQuery("lịch thi MGT 403 lớp AA")!));
  assert.equal(matchesExamRow(row, examQuery("lịch thi MGT 403 lớp C")!), false);
});
test("exact course matching keeps programme prefixes and all matching schedules", () => {
  assert.equal(matchesExamRow(row, examQuery("lịch thi PSU-MGT 403")!), false);
  const second = "Mã môn (G462): MGT 403 | Khối thi (J462): MGT 403 (AE-C-E-G-I-K-M-O-U)";
  assert.equal([row,second].filter(r=>matchesExamRow(r,examQuery("lịch thi MGT 403")!)).length,2);
  assert.equal([row,second].filter(r=>matchesExamRow(r,examQuery("lịch thi MGT 403Q")!)).length,1);
});
