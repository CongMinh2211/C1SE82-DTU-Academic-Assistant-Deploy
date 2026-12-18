// Mục đích file: Tự động kiểm tra các FAQ đang xuất bản và chuyển sang hàng đợi rà soát khi nguồn thay đổi, hết hạn, lưu trữ hoặc lệch khóa.
import { audit, db, now, rows } from "./db";
import { normalize } from "./rag/parser";
import { sourceValidityAt, vietnamToday } from "./rag/source-validity";

export type FaqInvalidationReason =
  | "source_archived"
  | "revision_changed"
  | "source_expired"
  | "cohort_mismatch";

type PublishedFaqRow = {
  id: string;
  question: string;
  source_chunk: string | null;
  chunk_revision_id: string | null;
  revision_id: string | null;
  revision_status: string | null;
  title_snapshot: string | null;
  scope_snapshot: string | null;
  issued_on: string | null;
  effective_from: string | null;
  effective_until: string | null;
  scope_key: string | null;
  doc_id: string | null;
  active_revision: string | null;
  deleted_at: string | null;
};

function cohortsOf(value: string) {
  return [
    ...new Set(
      [...normalize(value).matchAll(/\bk\s*(\d{2})\b|\bkhoa\s*(\d{2})\b/g)].map(
        (m) => m[1] || m[2],
      ),
    ),
  ];
}

export async function syncFaqReviewQueue(today = vietnamToday()) {
  const published = await rows<PublishedFaqRow>(
    `SELECT f.id, f.question, f.source_chunk,
            c.revision_id AS chunk_revision_id,
            r.id AS revision_id, r.status AS revision_status,
            r.title_snapshot, r.scope_snapshot,
            r.issued_on, r.effective_from, r.effective_until, r.scope_key,
            d.id AS doc_id, d.active_revision, d.deleted_at
     FROM faqs f
     LEFT JOIN chunks c ON c.id = f.source_chunk
     LEFT JOIN revisions r ON r.id = c.revision_id
     LEFT JOIN documents d ON d.id = c.document_id
     WHERE f.status = 'published'`,
  );
  const reasons: Record<FaqInvalidationReason, number> = {
    source_archived: 0,
    revision_changed: 0,
    source_expired: 0,
    cohort_mismatch: 0,
  };
  if (!published.length) {
    return { invalidated: 0, ids: [] as string[], reasons };
  }

  const aliasRows = await rows<{ faq_id: string; phrase: string }>(
    "SELECT a.faq_id, a.phrase FROM faq_aliases a JOIN faqs f ON f.id = a.faq_id WHERE f.status = 'published'",
  );
  const aliasesByFaq = Map.groupBy(aliasRows, (row) => row.faq_id);

  const pending: {
    id: string;
    reason: FaqInvalidationReason;
    revisionId: string | null;
  }[] = [];

  for (const faq of published) {
    let reason: FaqInvalidationReason | null = null;
    let invalidatedRevisionId: string | null = faq.chunk_revision_id;

    if (!faq.source_chunk || !faq.chunk_revision_id || !faq.doc_id || faq.deleted_at !== null) {
      reason = "source_archived";
    } else if (
      !faq.active_revision ||
      faq.active_revision !== faq.chunk_revision_id ||
      faq.revision_status !== "published"
    ) {
      reason = "revision_changed";
      invalidatedRevisionId = faq.active_revision || faq.chunk_revision_id;
    } else if (
      sourceValidityAt(
        {
          issuedOn: faq.issued_on,
          effectiveFrom: faq.effective_from,
          effectiveUntil: faq.effective_until,
          scopeKey: faq.scope_key,
        },
        today,
      ) === "expired"
    ) {
      reason = "source_expired";
    } else {
      const aliases = aliasesByFaq.get(faq.id)?.map((a) => a.phrase) ?? [];
      const faqCohorts = cohortsOf([faq.question, ...aliases].join(" "));
      const sourceCohorts = cohortsOf(
        `${faq.title_snapshot || ""} ${faq.scope_snapshot || ""}`,
      );
      if (
        faqCohorts.length > 0 &&
        sourceCohorts.length > 0 &&
        !faqCohorts.some((cohort) => sourceCohorts.includes(cohort))
      ) {
        reason = "cohort_mismatch";
      }
    }

    if (reason) {
      pending.push({ id: faq.id, reason, revisionId: invalidatedRevisionId });
    }
  }

  if (!pending.length) {
    return { invalidated: 0, ids: [] as string[], reasons };
  }

  const invalidatedIds: string[] = [];
  await db().transaction(async () => {
    const timestamp = now();
    for (const item of pending) {
      const result = await db()
        .prepare(
          `UPDATE faqs
           SET status='needs_review',
               invalidation_reason=?,
               invalidated_at=?,
               invalidated_revision_id=?,
               updated_at=?
           WHERE id=? AND status='published'`,
        )
        .run(item.reason, timestamp, item.revisionId, timestamp, item.id);
      if (result.changes > 0) {
        invalidatedIds.push(item.id);
        reasons[item.reason] += 1;
        await audit(null, "faq.auto_invalidated", item.id, {
          reason: item.reason,
          invalidatedAt: timestamp,
          revisionId: item.revisionId,
        });
      }
    }
  })();

  return { invalidated: invalidatedIds.length, ids: invalidatedIds, reasons };
}
