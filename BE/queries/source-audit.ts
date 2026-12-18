import { cloudDatabase, row, rows } from "../db";
import { openSource } from "../source-storage";
import { retrieve } from "../rag/retrieve";
import type { SourcePage } from "../rag/parser";
import { usableForQuestion } from "../rag/source-validity";
import { vectorIndex } from "../rag/vectors";

export async function auditVectorCoverage() {
  const mode = process.env.RAG_LEXICAL_ONLY === "true" ? "lexical" : "hybrid";
  if (!cloudDatabase()) return { status: "not_postgres" as const, mode };
  // Inspect the existing index without calling vectors(), which could create it.
  const existing = await row<{ present: boolean }>("SELECT to_regclass(?) IS NOT NULL AS present", vectorIndex);
  const vectors = existing?.present ? `EXISTS (
    SELECT 1 FROM "${vectorIndex}" v
    WHERE v.namespace='default' AND v.vector_id=c.id AND v.embedding IS NOT NULL
      AND v.metadata->>'revisionId'=r.id AND v.metadata->>'documentId'=d.id
  )` : "FALSE";
  const counts = await row<{ documents: number; activeChunks: number; lexicalChunks: number; vectorChunks: number; incompleteDocuments: number }>(
    `WITH coverage AS (
       SELECT d.id, COUNT(c.id)::int AS total,
         COUNT(c.id) FILTER (WHERE f.id IS NOT NULL)::int AS lexical,
         COUNT(c.id) FILTER (WHERE ${vectors})::int AS semantic
       FROM documents d JOIN revisions r ON r.id=d.active_revision AND r.document_id=d.id
       LEFT JOIN chunks c ON c.revision_id=r.id AND c.document_id=d.id
       LEFT JOIN chunks_fts f ON f.id=c.id
       WHERE d.deleted_at IS NULL AND r.status='published'
       GROUP BY d.id
     )
     SELECT COUNT(*)::int AS documents, COALESCE(SUM(total),0)::int AS "activeChunks",
       COALESCE(SUM(lexical),0)::int AS "lexicalChunks", COALESCE(SUM(semantic),0)::int AS "vectorChunks",
       COUNT(*) FILTER (WHERE semantic<total OR total=0)::int AS "incompleteDocuments"
     FROM coverage`,
  );
  return { status: existing?.present ? "indexed" as const : "vector_index_missing" as const, mode, ...counts };
}

type Source = {
  id: string;
  title: string;
  active_revision: string | null;
  status: string;
  raw_path: string;
  pages_json: string | null;
  section: string | null;
  chunk_count: number;
  indexed_count: number;
  error: string | null;
  issued_on: string | null;
  effective_from: string | null;
  effective_until: string | null;
  scope_key: string | null;
};

export async function auditSources(page: number) {
  const limit = 10;
  const total = (await row<{ total: number }>(
    "SELECT COUNT(*) AS total FROM documents WHERE deleted_at IS NULL",
  ))?.total || 0;
  const sources = await rows<Source>(`
    SELECT d.id,d.title,d.active_revision,r.status,r.raw_path,r.pages_json,r.error,
      r.issued_on,r.effective_from,r.effective_until,r.scope_key,
      (SELECT COUNT(*) FROM chunks c WHERE c.revision_id=r.id) chunk_count,
      (SELECT COUNT(*) FROM chunks c JOIN chunks_fts f ON f.id=c.id WHERE c.revision_id=r.id) indexed_count,
      (SELECT c.section FROM chunks c WHERE c.revision_id=r.id AND length(c.section) BETWEEN 18 AND 120 ORDER BY c.rowid LIMIT 1) section
    FROM documents d LEFT JOIN revisions r ON r.id=coalesce(d.active_revision,
      (SELECT newest.id FROM revisions newest WHERE newest.document_id=d.id ORDER BY newest.version DESC LIMIT 1))
    WHERE d.deleted_at IS NULL ORDER BY d.id LIMIT ? OFFSET ?`,
    limit, (page - 1) * limit,
  );
  async function check(source: Source) {
    const { id, title, status, active_revision: revision, section, chunk_count: chunks, indexed_count: indexed } = source;
    let original = false, pages = 0;
    if (source.raw_path) {
      try {
        const reader = (await openSource(source.raw_path)).getReader();
        try { original = !!(await reader.read()).value?.byteLength; }
        finally { await reader.cancel(); }
      } catch { /* Báo file không đọc được để quản trị viên kiểm tra. */ }
    }
    try {
      pages = (JSON.parse(source.pages_json || "[]") as SourcePage[])
        .filter((item) => typeof item.text === "string" && item.text.trim()).length;
    } catch { /* Báo bản trích xuất thiếu hoặc lỗi định dạng. */ }
    const question = [title, section && section !== title ? section : null].filter(Boolean).join(" — ").slice(0, 450);
    let retrieval = "unpublished";
    let retrievalMs: number | null = null;
    if (revision && status === "published") {
      retrieval = "unavailable";
      if (!usableForQuestion(source, question)) retrieval = "outside_validity";
      else if (pages && indexed) {
        const started = performance.now();
        try {
          const found = await retrieve(question);
          retrieval = found.some((source) => source.revisionId === revision) ? "found" : "miss";
        } catch { retrieval = "error"; }
        retrievalMs = Math.round(performance.now() - started);
      }
    }
    return { id, title, status, original, pages, chunks, indexed, question, retrieval, retrievalMs,
      ...(status === "failed" ? { error: source.error } : {}) };
  }
  const reports = [];
  for (let offset = 0; offset < sources.length; offset += 3)
    reports.push(...await Promise.all(sources.slice(offset, offset + 3).map(check)));
  const vectorCoverage = page === 1 ? await auditVectorCoverage().catch(() => undefined) : undefined;
  return { total, page, limit, reports, ...(vectorCoverage ? { vectorCoverage } : {}) };
}
