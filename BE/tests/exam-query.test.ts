import test from "node:test";
import assert from "node:assert/strict";
import { examQuery, matchesExamRow } from "../rag/exam-query";

const row = "Mã môn (G544): MGT 403 | Khối thi (J544): MGT 403 (A-AA-AC-AG-AI-Q-S-W)";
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
