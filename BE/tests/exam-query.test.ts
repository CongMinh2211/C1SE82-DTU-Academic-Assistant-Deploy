import test from "node:test";
import assert from "node:assert/strict";
import { examQuery, examRowDetails, matchesExamRow, resolveExamQuestion } from "../rag/exam-query";

const row = "Mã môn (G544): MGT 403 | Khối thi (J544): MGT 403 (A-AA-AC-AG-AI-Q-S-W)";
test("a complete exam row preserves fields and an incomplete row does not imply a schedule", () => {
  const details = examRowDetails(row + " | Tên môn (H544): Quản trị | Ngày thi (K544): 22/12/2026 | Giờ thi (L544): 15g30 | Phòng thi (M544): A706 | Cơ sở (N544): 120 Hoàng Minh Thảo");
  assert.deepEqual(details, {day:"22/12/2026",time:"15g30",room:"A706",location:"120 Hoàng Minh Thảo",courseName:"Quản trị"});
  assert.equal(examRowDetails(row + " | Ngày thi (K544): 22/12/2026"), null);
});
test("class follow-ups retain course context and stop after topic changes", () => {
  const history = [{role:"user",content:"lịch thi MGT 403"},{role:"assistant",content:"Bạn thuộc lớp nào?"}];
  assert.equal(resolveExamQuestion("Q",history),"lịch thi MGT 403 lớp q");
  assert.equal(resolveExamQuestion("lớp AA",history),"lịch thi MGT 403 lớp aa");
  assert.equal(resolveExamQuestion("MGT 403Q",history),"lịch thi MGT 403Q");
  assert.equal(resolveExamQuestion("Q",[...history,{role:"user",content:"học phí bao nhiêu"}]),null);
  assert.equal(examQuery("lịch thi MGT 403 tất cả các lớp")?.group,"");
});
test("exam query separates course code and class suffix", () => {
  assert.deepEqual(examQuery("lịch thi môn Mgt 403q"), {course:"MGT 403",group:"Q",semester:undefined,year:undefined,phase:undefined});
  assert.ok(matchesExamRow(row, examQuery("lịch thi môn Mgt 403q")!));
  assert.ok(matchesExamRow(row, examQuery("lịch thi MGT 403 lớp AA")!));
  assert.equal(matchesExamRow(row, examQuery("lịch thi MGT 403 lớp C")!), false);
});
test("exact course matching keeps programme prefixes and all matching schedules", () => {
  assert.equal(matchesExamRow(row, examQuery("lịch thi PSU-MGT 403")!), false);
  assert.equal(examQuery("lịch thi IMD-I 508")?.course, "IMD-I 508");
  const second = "Mã môn (G462): MGT 403 | Khối thi (J462): MGT 403 (AE-C-E-G-I-K-M-O-U)";
  assert.equal([row,second].filter(r=>matchesExamRow(r,examQuery("lịch thi MGT 403")!)).length,2);
  assert.equal([row,second].filter(r=>matchesExamRow(r,examQuery("lịch thi MGT 403Q")!)).length,1);
});

test("a short follow-up keeps the exam context and accepts a phase or a dated week range", () => {
  const history = [{ role: "user", content: "Lịch thi MGT 403 khối Q HK I 2026-2027" }];
  const phase = examQuery(resolveExamQuestion("Vậy giai đoạn 1 khối Q có lịch không?", history)!);
  assert.equal(phase?.phase, "1");
  assert.equal(phase?.group, "Q");

  const withPhase = [...history, { role: "user", content: "Còn giai đoạn 2?" }];
  const weeks = examQuery(resolveExamQuestion("Còn tuần 9–10?", withPhase)!);
  assert.equal(weeks?.weeks, "09–10");
  assert.equal(weeks?.phase, undefined);
  assert.equal(weeks?.group, "Q");
  assert.equal(weeks?.year, "2026–2027");
});

test("course codes and standalone class groups follow an end-of-course exam clarification", () => {
  const history = ["Tôi muốn tra lịch thi", "Kết thúc học phần", "KTHP"].map(content => ({ role: "user", content }));
  const resolve = (q: string) => resolveExamQuestion(q, history);
  const first = examQuery(resolve("ABC-SE 407 QIT")!);
  assert.equal(first?.course, "ABC-SE 407");
  assert.equal(first?.group, "QIT");
  history.push({ role: "user", content: "ABC-SE 407 QIT" });
  assert.equal(examQuery(resolve("Môn đó thi ngày nào?")!)?.group, "QIT");
  history.push({ role: "user", content: "Còn môn ABC-IS 401 thì sao?" });
  const different = examQuery(resolve("Môn đó thi khi nào?")!);
  assert.equal(different?.course, "ABC-IS 401");
  assert.equal(different?.group, "");
  assert.equal(resolve("Học phí lớp nào được miễn?"), null);
  history.push({ role: "user", content: "Học phí học kỳ này" });
  assert.equal(resolve("ABC-SE 407 QIT"), null);
  assert.equal(examQuery("lịch thi ABC-SE 407 QIT")?.group, "QIT");
});
