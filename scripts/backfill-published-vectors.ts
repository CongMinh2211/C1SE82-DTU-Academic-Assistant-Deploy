import { parseArgs } from "node:util";
import { cloudDatabase, pool } from "../BE/db";
import { auditVectorCoverage } from "../BE/queries/source-audit";
import { closePostgresVectorStore } from "../BE/rag/vectors";

const { values } = parseArgs({
  options: {
    apply: { type: "boolean" },
    benchmark: { type: "boolean" },
    limit: { type: "string" },
    help: { type: "boolean" },
  },
});
if (values.help) {
  console.log("node --import tsx scripts/backfill-published-vectors.ts [--apply --limit 1024 | --benchmark]");
} else if (!cloudDatabase()) {
  console.error("DATABASE_URL is required");
  process.exitCode = 1;
} else {
  const limit = Number(values.limit ?? 1024);
  if ((values.apply && values.benchmark) || (values.limit && !values.apply) ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 10000) {
    console.error("Choose one operation. --limit accepts 1–10000 with --apply.");
    process.exitCode = 1;
  } else {
    try {
      if (values.apply) {
        const { backfillPublishedVectors } = await import("../BE/rag/backfill-vectors");
        const outcome = await backfillPublishedVectors(limit);
        console.log(JSON.stringify(outcome));
        if (outcome.status === "failed" || outcome.status === "busy") process.exitCode = 1;
      } else if (values.benchmark) {
        const { benchmarkPublishedRetrieval } = await import("../BE/rag/benchmark-retrieval");
        const outcome = await benchmarkPublishedRetrieval();
        console.log(JSON.stringify(outcome));
        if (outcome.status !== "complete") process.exitCode = 1;
      } else {
        console.log(JSON.stringify(await auditVectorCoverage()));
      }
    } catch (error) {
      console.error("Vector maintenance failed", error instanceof Error ? error.name : "unknown");
      process.exitCode = 1;
    } finally {
      await Promise.all([closePostgresVectorStore(), pool().end()]);
    }
  }
}
