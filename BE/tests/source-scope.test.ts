import test from "node:test";
import assert from "node:assert/strict";
import { matchesExplicitDocumentScope } from "../rag/source-scope";
import { retrieveFacets } from "../rag/retrieval-plan";
import type { Evidence } from "../rag/retrieve";

test("filter explicit conflicting semester, academic year and cohort without excluding generic rules", () => {
  const q = "Đăng ký học phần HK2 năm học 2026–2027 cho K29";
  assert.equal(matchesExplicitDocumentScope(q, "Đăng ký học phần Học kỳ II – Năm học 2026–2027"), true);
  assert.equal(matchesExplicitDocumentScope(q, "Đăng ký học phần HK I năm học 2026–2027"), false);
  assert.equal(matchesExplicitDocumentScope(q, "Đăng ký học phần HK II năm học 2025–2026"), false);
  assert.equal(matchesExplicitDocumentScope(q, "Học phí khóa K30 năm học 2026–2027"), false);
  assert.equal(matchesExplicitDocumentScope(q, "Quy chế đào tạo theo tín chỉ"), true);
  assert.equal(matchesExplicitDocumentScope("So sánh HK1 và HK2 2026–2027", "Lịch đăng ký học kỳ I 2026–2027"), true);
});

test("single and multiple query retrieval apply scope to original question", async () => {
  const item = (id: string, title: string) => ({ chunkId: id, documentId: id, title, score: 1 }) as Evidence;
  const search = async () => [item("wrong", "Lịch đăng ký HK1 2026–2027"), item("right", "Lịch đăng ký HK2 2026–2027"), item("generic", "Quy chế đào tạo")];
  for (const facets of [[], ["đăng ký tín chỉ học kỳ hai"]]) {
    const results = await retrieveFacets("Đăng ký HK2 2026–2027", facets, search);
    assert.deepEqual(results.map(x => x.chunkId), ["right", "generic"]);
  }
});
