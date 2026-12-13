import { setTimeout as pause } from "node:timers/promises";
import { row, rows, pool } from "../db";
import { embedTexts } from "./embeddings";
import { vectorIndex, vectors } from "./vectors";

const batchSize = 16;
const timeBudgetMs = 8 * 60 * 1000;
const memoryBudgetMiB = 700;
const lockId = 824025;
const missingPublishedChunks = `
  FROM chunks c
  JOIN revisions r ON r.id=c.revision_id AND r.document_id=c.document_id
  JOIN documents d ON d.id=c.document_id AND d.active_revision=r.id
  WHERE r.status='published' AND d.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM "${vectorIndex}" v
      WHERE v.namespace='default' AND v.vector_id=c.id AND v.embedding IS NOT NULL
        AND v.metadata->>'revisionId'=r.id AND v.metadata->>'documentId'=d.id
    )`;

type Chunk = { id: string; title: string; section: string; text: string; page: number; revision_id: string; document_id: string };

export async function backfillPublishedVectors(limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000)
    throw new Error("Vector backfill limit must be 1–10000 chunks");

  const client = await pool().connect();
  let locked = false;
  let discard = false;
  const rssMiB = () => Math.ceil(process.memoryUsage.rss() / 2 ** 20);
  const stats = { scanned: 0, written: 0, embeddingMs: 0, databaseMs: 0, peakRssMiB: rssMiB() };
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  let phase = "database";
  try {
    locked = (await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [lockId])).rows[0].locked;
    if (!locked) return { status: "busy", ...stats };
    phase = "index";
    const store = await vectors();
    let after: string | null = null;
    while (stats.scanned < limit && elapsed() < timeBudgetMs && rssMiB() < memoryBudgetMiB) {
      phase = "database";
      let step = performance.now();
      const batch: Chunk[] = await rows<Chunk>(
        `SELECT c.id,r.title_snapshot AS title,c.section,c.text,c.page,c.revision_id,c.document_id
         ${missingPublishedChunks}
         AND (?::text IS NULL OR c.id>?) ORDER BY c.id LIMIT ?`,
        after, after, Math.min(batchSize, limit - stats.scanned),
      );
      stats.databaseMs += Math.round(performance.now() - step);
      if (!batch.length) break;
      after = batch[batch.length - 1].id;
      stats.scanned += batch.length;
      phase = "embedding";
      step = performance.now();
      const embeddings = await embedTexts(batch.map(c => `${c.title}\n${c.section}\n${c.text}`), "passage");
      stats.embeddingMs += Math.round(performance.now() - step);
      stats.peakRssMiB = Math.max(stats.peakRssMiB, rssMiB());

      phase = "database";
      step = performance.now();
      const current = await rows<Chunk>(
        `SELECT c.id,r.title_snapshot AS title,c.section,c.text,c.page,c.revision_id,c.document_id
         ${missingPublishedChunks} AND c.id IN (${batch.map(() => "?").join(",")})`,
        ...batch.map(c => c.id),
      );
      const byId = new Map(current.map(c => [c.id, c]));
      const ready = batch.flatMap((c, i) => {
        const live = byId.get(c.id);
        return live && live.revision_id === c.revision_id && live.document_id === c.document_id && live.page === c.page &&
          live.title === c.title && live.section === c.section && live.text === c.text ? [{ chunk: c, embedding: embeddings[i] }] : [];
      });
      if (ready.length) await store.upsert({
        indexName: vectorIndex,
        ids: ready.map(({ chunk }) => chunk.id),
        vectors: ready.map(({ embedding }) => embedding),
        metadata: ready.map(({ chunk }) => ({ revisionId: chunk.revision_id, documentId: chunk.document_id, page: chunk.page })),
      });
      stats.written += ready.length;
      stats.databaseMs += Math.round(performance.now() - step);
      if (stats.scanned % 256 === 0)
        console.info("rag_vector_backfill_progress", JSON.stringify({ ...stats, elapsedMs: elapsed() }));
      if (stats.scanned < limit) await pause(150);
    }
    const remaining = (await row<{ total: number }>(`SELECT count(*)::int AS total ${missingPublishedChunks}`))!.total;
    const stop = rssMiB() >= memoryBudgetMiB ? "memory_budget" : elapsed() >= timeBudgetMs ? "time_budget" : "batch_limit";
    return { status: remaining ? "partial" : "complete", ...(remaining ? { stop } : {}), ...stats, remaining, elapsedMs: elapsed() };
  } catch (error) {
    const name = error instanceof Error ? error.name : "unknown";
    const code = (error as { code?: unknown } | null)?.code;
    return { status: "failed", phase, ...stats, elapsedMs: elapsed(), error: name, ...(typeof code === "string" && /^[A-Z0-9_]+$/.test(code) ? { code } : {}) };
  } finally {
    if (locked) {
      try { await client.query("SELECT pg_advisory_unlock($1)", [lockId]); }
      catch { discard = true; }
    }
    client.release(discard);
  }
}
