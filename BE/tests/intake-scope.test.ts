import test from "node:test";
import assert from "node:assert/strict";
import { matchesIntakeScope } from "../rag/retrieval-plan";
import type { Evidence } from "../rag/retrieve";

const source: Evidence = {
  id: "S1", chunkId: "test", documentId: "test", revisionId: "test", title: "Quy chế",
  version: 1, page: 1, pageEnd: 1, section: "", text: "", score: 1,
  scope: "Áp dụng khóa tuyển sinh năm 2026; khóa cũ theo quy chế tại thời điểm tuyển sinh.",
};
const history = [{ role: "assistant", citations: [{ quote: "Tân sinh viên Khóa 2023 (K29)" }] }];

test("only exclude an intake-restricted source when the cited cohort proves it is older", () => {
  assert.equal(matchesIntakeScope(source, "điều kiện K29", history), false);
  assert.equal(matchesIntakeScope(source, "điều kiện K30", history), true);
  assert.equal(matchesIntakeScope(source, "điều kiện K29", []), true);
  assert.equal(matchesIntakeScope({ ...source, scope: "Áp dụng từ khóa tuyển sinh năm 2021" }, "điều kiện K29", history), true);
  assert.equal(matchesIntakeScope(source, "điều kiện K29 và K30", history), true);
});

test("intake scope can also establish cohort year from retrieved evidence or explicit year in question", () => {
  const pool = [{ text: "Thông báo tuyển sinh: K29 thuộc khóa tuyển sinh năm 2023 tại DTU." }];
  assert.equal(matchesIntakeScope(source, "điều kiện K29", [], pool), false);
  assert.equal(matchesIntakeScope(source, "điều kiện cho khóa tuyển sinh năm 2023", []), false);
  assert.equal(matchesIntakeScope(source, "điều kiện cho khóa tuyển sinh năm 2026", []), true);
});
