import { db } from "../BE/db";
import { backfillDocumentIndexes } from "../BE/rag/backfill-document-indexes";

try {
  const outcome = await backfillDocumentIndexes();
  console.log(JSON.stringify(outcome));
  if (outcome.failed) process.exitCode = 1;
} finally {
  await db().close();
}
