import test from "node:test";
import assert from "node:assert/strict";
import { extractActiveContext } from "../rag/conversation-memory";
import { conversionTableAnswer, publishedGradeTable } from "../rag/grade-table";
import { withAdjacentTableRows, type Evidence } from "../rag/retrieve";

test("short turns preserve the score scale and device changes without leaking them into another topic", () => {
  const history = [
    { role: "user" as const, content: "Tôi cần tra cứu điểm học phần CMU-IT 145, em K29 HTTTQL trên máy tính" },
    { role: "user" as const, content: "tôi đang 7.2 thì quy ra thang điểm 4 thì được bao nhiêu" },
  ];
  const detail = extractActiveContext(history, "cụ thể số hơn đi");
  assert.equal(detail.scale10Score, "7.2");
  assert.equal(detail.gpa, undefined);
  assert.equal(detail.courseCode, "CMU-IT145");
  assert.equal(detail.requestedDetail, "bảng quy đổi đầy đủ");
  assert.equal(extractActiveContext(history, "còn trên điện thoại?").device, "điện thoại");
  assert.equal(extractActiveContext(history, "đổi sang K30").cohort, "K30");
  const changed = extractActiveContext(history, "đổi chủ đề, cho em hỏi học phí");
  assert.equal(changed.scale10Score, undefined);
  assert.equal(changed.courseCode, undefined);
  assert.equal(changed.device, undefined);
});

test("reassembles adjacent table rows and keeps the original page for each grade band", () => {
  const anchor: Evidence = {
    id: "S1", revisionId: "r3", documentId: "d", chunkId: "c4", version: 3, title: "Quy định thử",
    section: "Bảng quy đổi thang điểm 10", scope: "mẫu", score: 1, page: 4, pageEnd: 4,
    text: "Thang điểm 10 | Cận trên | Điểm chữ | Thang 4\n--- | --- | --- | ---\n0.0 | 4.9 | F | 0.0",
  };
  const last = { ...anchor, chunkId: "c5", page: 5, pageEnd: 5,
    text: "Thang điểm 10 | Cận trên | Điểm chữ | Thang 4\n--- | --- | --- | ---\n5.0 | 7.9 | B | 3.0\n8.0 | 10.0 | A | 4.0" };
  const gap = { ...last, revisionId: "other", page: 6, pageEnd: 6, chunkId: "different" };
  const table = withAdjacentTableRows(anchor, [anchor, last, gap]);
  assert.deepEqual(table.map(source => source.page), [4, 5]);
  assert.equal(conversionTableAnswer([anchor], { scale10Score: "7.2" }, true), null);
  const answer = conversionTableAnswer(table, { scale10Score: "7.2" }, true)!;
  assert.match(answer.content, /7,2\/10 → B → 3,00\/4/);
  assert.match(answer.content, /0,0–4,9 \| F/);
  assert.deepEqual(answer.citations.map(c => c.page), [4, 5]);
});

test("the extracted DTU source returns all eleven bands and cites page five", () => {
  const answer = conversionTableAnswer([publishedGradeTable], { scale10Score: "7.2" }, true)!;
  assert.match(answer.content, /7,2\/10 → B → 3,00\/4/);
  assert.equal(answer.content.split("\n").filter(l => l.startsWith("|")).length, 13);
  assert.equal(answer.citations[0].page, 5);
});
