import { rows } from "../db";
import { recordRetrievalDiagnostics, timeChatStage } from "./chat-timing";
import { documentPages } from "./document-pages";
import { knownFigureText } from "./mydtu-guide";
import { isTableExcerpt, normalize } from "./parser";
import { procedureContinuation, procedureRequest } from "./procedure";
import { questionMajorCodes, tuitionQuestion, type Evidence } from "./retrieve";
import { sourceValidityAt, vietnamToday } from "./source-validity";

export type GuideFamily =
  | "mydtu"
  | "zoom"
  | "sakai"
  | "exam_review"
  | "tuition"
  | "general_procedure";

export type ContinuationDirection = "backward" | "forward" | "appendices" | "all";

export type ContinuationTarget = {
  revisionId: string;
  title: string;
  direction: ContinuationDirection[];
  reasons: string[];
  existingPages: number[];
  existingChunkIds: string[];
};

export type ContinuationDetection = {
  family: GuideFamily | null;
  missing: boolean;
  reasons: string[];
  targets: ContinuationTarget[];
};

const appendixPattern =
  /\b(?:phu luc|luu y|ghi chu|ngoai le|thanh cong|xac nhan|ket qua|tai khoan|ngan hang|chuyen khoan|han nop|thoi han|mien giam|hoan|danh sach da|danh sach lop|uy quyen)\b/;

const continuationCuePattern =
  /\b(?:trang sau|trang tiep theo|cac trang tiep|xem trang|xem tiep|tiep theo|xem ben duoi|muc tiep|phan tiep|xem phu luc|phu luc kem theo|next page|following page|see below|continued)\b/;

const completionIndicatorPattern =
  /\b(?:thanh cong|da dang ky thanh cong|da nop thanh cong|hoan tat|kiem tra trang thai|trang thai dang ky|danh sach (?:lop |ho so )?da (?:dang ky|gui|nop)|lich su (?:dang ky|thanh toan|nop)|email (?:phan hoi|xac nhan|thong bao)|thong bao xac nhan|da gui thanh cong|da xac nhan|ket qua (?:dang ky|phuc khao|xu ly)|confirmation|successfully|completed)\b/;

const submitOrConfirmActionPattern =
  /\b(?:gui|nop|xac nhan|hoan tat|luu|submit|confirm|finish|ket thuc|dang ky)\b/;

const tuitionNoticeOrExceptionPattern =
  /\b(?:nop|dong|chuyen khoan|so tai khoan|mien giam|hoan tra|hoa don|quyet dinh \d+|thong bao|luu y|ghi chu|ngoai le|han nop|thoi han|phu luc)\b/;

const exceptionOrNoteMarkerPattern =
  /\b(?:phu luc|luu y|ghi chu|ngoai le|dieu kien ap dung|mien giam|so tai khoan|chuyen khoan|han nop|thoi han)\b/;

export function classifyGuideFamily(question: string, evidence: Evidence[]): GuideFamily | null {
  const q = normalize(question);
  const docContext = normalize(
    evidence
      .filter((item) => item.documentId !== "web")
      .slice(0, 6)
      .map((item) => `${item.title} ${item.section}`)
      .join(" "),
  );
  const combined = `${q} ${docContext}`;

  if (/\b(?:phuc khao|xem xet lai bai thi|phuc tra bai thi|don de nghi xem xet lai|exam review|re-?mark)\b/.test(combined)) {
    return "exam_review";
  }
  if (/\bzoom\b/.test(combined)) {
    return "zoom";
  }
  if (/\b(?:sakai|lms|e-?learning)\b/.test(combined)) {
    return "sakai";
  }
  const explicitTuitionDoc =
    /\b(?:thong bao (?:nop|dong|thu) hoc phi|bang hoc phi|muc thu hoc phi|mien giam hoc phi)\b/.test(docContext);
  if (
    !explicitTuitionDoc &&
    (/\b(?:mydtu|my dtu)\b/.test(combined) ||
      (/\b(?:khai bao ngoai tru|dang ky ngoai tru|danh gia giang vien|danh gia ren luyen)\b/.test(q) &&
        /\b(?:mydtu|huong dan)\b/.test(docContext)))
  ) {
    return "mydtu";
  }
  if (tuitionQuestion(question) || /\b(?:hoc phi|mien giam|nop hoc phi|bang hoc phi|tuition)\b/.test(combined)) {
    return "tuition";
  }
  if (procedureRequest(question) || /\b(?:huong dan|quy trinh|thu tuc|buoc\s*\d+|guide|manual|mau don)\b/.test(docContext)) {
    return "general_procedure";
  }
  return null;
}

export function detectMissingContinuation(
  question: string,
  evidence: Evidence[],
  draft?: {
    status?: string;
    claims?: { text?: string; evidence?: { sourceId?: string }[] }[];
    followUp?: string;
  },
  validationErrors?: string[],
): ContinuationDetection {
  const family = classifyGuideFamily(question, evidence);
  const candidates = evidence.filter(
    (item) =>
      item.documentId !== "web" &&
      !item.chunkId.startsWith("curated:") &&
      Boolean(item.revisionId) &&
      item.revisionId !== "web" &&
      item.revisionId !== "curated",
  );
  if (!candidates.length) {
    return { family, missing: false, reasons: [], targets: [] };
  }

  const q = normalize(question);
  const isFollowUpContinuation = procedureContinuation(question);
  const draftForced = Boolean(
    draft &&
      (draft.status === "partial" ||
        (draft.status === "insufficient" && !(draft.claims?.length ?? 0))) ||
      validationErrors?.some(
        (err) => err === "missing_documented_result_list" || err.endsWith(":unresolved_source_gap"),
      ),
  );

  // Keep exact single-row K27-K31 major-code rate lookups isolated unless the user asked
  // about payment notices/notes/exceptions or the draft/verifier reported a gap.
  const isIsolatedMajorRate =
    family === "tuition" &&
    !draftForced &&
    questionMajorCodes(question).length > 0 &&
    !tuitionNoticeOrExceptionPattern.test(q) &&
    candidates.some((item) => /^S\d+$/.test(item.id) && isTableExcerpt(item.text));
  if (isIsolatedMajorRate) {
    return { family, missing: false, reasons: [], targets: [] };
  }

  // Group candidates by published revisionId, prioritizing revisions cited by draft (if any).
  const citedSourceIds = new Set(
    (draft?.claims ?? []).flatMap((claim) => (claim.evidence ?? []).map((ref) => ref.sourceId).filter(Boolean)),
  );
  const byRevision = new Map<string, Evidence[]>();
  for (const item of candidates) {
    const list = byRevision.get(item.revisionId) ?? [];
    list.push(item);
    byRevision.set(item.revisionId, list);
  }
  const orderedRevisions = [...byRevision.entries()]
    .sort((a, b) => {
      const aCited = a[1].some((item) => citedSourceIds.has(item.id)) ? 1 : 0;
      const bCited = b[1].some((item) => citedSourceIds.has(item.id)) ? 1 : 0;
      if (aCited !== bCited) return bCited - aCited;
      return b[1].length - a[1].length;
    })
    .slice(0, 2);

  const targets: ContinuationTarget[] = [];
  const allReasons = new Set<string>();

  for (const [revisionId, revItems] of orderedRevisions) {
    const pageSet = new Set<number>();
    for (const item of revItems) {
      const start = Math.max(1, Math.trunc(item.page || 1));
      const end = Math.max(start, Math.min(start + 10, Math.trunc(item.pageEnd || start)));
      for (let p = start; p <= end; p++) pageSet.add(p);
    }
    const existingPages = [...pageSet].sort((a, b) => a - b);
    const existingChunkIds = [...new Set(revItems.map((item) => item.chunkId).filter(Boolean))];
    const minPage = existingPages[0] ?? 1;
    const maxPage = existingPages[existingPages.length - 1] ?? 1;

    const sortedItems = [...revItems].sort((a, b) => a.page - b.page);
    const firstItemNorm = normalize(sortedItems[0]?.text ?? "");
    const revText = normalize(
      sortedItems.map((item) => [item.section, item.text, item.figureText].filter(Boolean).join("\n")).join("\n\n"),
    );
    const revTextNoCaptcha = revText.replace(/\b(?:ma xac nhan|verification code)\b/g, " ");

    const reasons = new Set<string>();
    const directions = new Set<ContinuationDirection>();

    // 1. Missing menu path / entry point
    if (family && family !== "tuition" && !isFollowUpContinuation) {
      const hasStep1 = /\b(?:buoc|step)\s*1\b/.test(revText);
      const hasMenuPath = /\b(?:menu|muc)\b|->|→|\bdang nhap\b/.test(revText);
      const startsMidWorkflow =
        /\b(?:buoc|step)\s*(?:[2-9]|\d{2,})\b/.test(firstItemNorm) ||
        /^\s*(?:sau khi|tiep theo|after)\b/.test(firstItemNorm);
      const asksEntry =
        /\b(?:menu|muc|o dau|vao dau|bat dau|buoc 1|lam sao|cach|huong dan|quy trinh|thu tuc|how|where)\b/.test(q);
      if ((startsMidWorkflow && !hasStep1) || (minPage > 1 && asksEntry && !hasStep1 && !hasMenuPath)) {
        reasons.add("missing_menu_path");
        directions.add("backward");
      }
    }

    // 2. Missing operation steps / continuation cues / gap pages
    const stepNumbers = [...revText.matchAll(/(?:^|\n|\s)(?:buoc|step)\s*(\d{1,2})\b/g)]
      .map((match) => Number(match[1]))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 30);
    if (stepNumbers.length > 0) {
      const uniqueSteps = new Set(stepNumbers);
      const minStep = Math.min(...uniqueSteps);
      const maxStep = Math.max(...uniqueSteps);
      if (minStep > 1 && !isFollowUpContinuation) {
        reasons.add("missing_menu_path");
        directions.add("backward");
      }
      if (maxStep - minStep + 1 > uniqueSteps.size) {
        reasons.add("missing_steps");
        directions.add("forward");
      }
      if (family !== "tuition" && !submitOrConfirmActionPattern.test(revTextNoCaptcha)) {
        reasons.add("missing_steps");
        directions.add("forward");
      }
    }
    if (continuationCuePattern.test(revText)) {
      reasons.add("continuation_cue");
      directions.add("forward");
      directions.add("appendices");
    }
    if (existingPages.length >= 2 && maxPage - minPage <= 12) {
      for (let i = 0; i < existingPages.length - 1; i++) {
        if (existingPages[i + 1] - existingPages[i] > 1) {
          reasons.add("gap_pages");
          directions.add("forward");
          break;
        }
      }
    }

    // 3. Missing completion / verification indicators
    if (family && family !== "tuition") {
      const asksCompletionOrProcedure =
        family !== "general_procedure" ||
        procedureRequest(question) ||
        /\b(?:thanh cong|xac nhan|kiem tra|trang thai|ket qua|danh sach|lich su|email|hoan tat|xong|check|status|confirm|result)\b/.test(
          q,
        );
      if (asksCompletionOrProcedure && !completionIndicatorPattern.test(revTextNoCaptcha)) {
        reasons.add("missing_completion_indicator");
        directions.add("forward");
        directions.add("appendices");
      }
    }

    // 4. Tabular continuation / exceptions / footnotes
    const hasTable = revItems.some((item) => isTableExcerpt(item.text) || /^\d+\s*\|/m.test(item.text));
    if (family === "tuition" || hasTable) {
      const asksNotesOrConditions = tuitionNoticeOrExceptionPattern.test(q) || /\b(?:dieu kien|quy dinh)\b/.test(q);
      if (family === "tuition" || hasTable || asksNotesOrConditions) {
        if (hasTable || !exceptionOrNoteMarkerPattern.test(revText)) {
          reasons.add("missing_tabular_or_exceptions");
          directions.add("forward");
          directions.add("appendices");
        }
      }
    }

    // 5. Draft / verifier feedback trigger
    if (draftForced) {
      reasons.add("draft_incomplete");
      directions.add("backward");
      directions.add("forward");
      directions.add("appendices");
    }

    if (reasons.size > 0) {
      for (const reason of reasons) allReasons.add(reason);
      targets.push({
        revisionId,
        title: revItems[0].title,
        direction: [...directions],
        reasons: [...reasons],
        existingPages,
        existingChunkIds,
      });
    }
  }

  return {
    family,
    missing: targets.length > 0,
    reasons: [...allReasons],
    targets,
  };
}

type RevisionChunkRow = {
  id: string;
  document_id: string;
  revision_id: string;
  page: number;
  page_end: number;
  section: string;
  text: string;
  title: string;
  scope: string;
  version: number;
  mime: string;
  source_url: string | null;
  sha256: string;
  issued_on: string | null;
  effective_from: string | null;
  effective_until: string | null;
  scope_key: string | null;
};

export async function readContinuationPages(
  revisionId: string,
  existingPages: number[],
  existingChunkIds: string[],
  direction: ContinuationDirection | ContinuationDirection[] = "all",
  maxPagesToAdd = 6,
): Promise<Evidence[]> {
  if (!revisionId || revisionId === "web" || revisionId === "curated" || maxPagesToAdd <= 0) {
    return [];
  }

  const orderedChunks = await timeChatStage("search", "continuation_chunks", () =>
    rows<RevisionChunkRow>(
      `SELECT c.id, c.document_id, c.revision_id, c.page, c.page_end, c.section, c.text,
              r.title_snapshot AS title, r.scope_snapshot AS scope, r.version, r.mime,
              r.source_url, r.sha256, r.issued_on, r.effective_from, r.effective_until, r.scope_key
       FROM chunks c
       JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
       JOIN revisions r ON r.id=c.revision_id AND r.status='published'
       WHERE c.revision_id=? AND d.deleted_at IS NULL
       ORDER BY c.page, c.rowid LIMIT 300`,
      revisionId,
    ),
  );
  if (!orderedChunks.length) return [];

  const dirs = Array.isArray(direction) ? new Set(direction) : new Set([direction]);
  const wantAll = dirs.has("all");
  const wantBackward = wantAll || dirs.has("backward");
  const wantForward = wantAll || dirs.has("forward");
  const wantAppendices = wantAll || dirs.has("appendices");

  const meta = orderedChunks[0];
  const today = vietnamToday();
  const validityMeta = {
    issuedOn: meta.issued_on,
    effectiveFrom: meta.effective_from,
    effectiveUntil: meta.effective_until,
    scopeKey: meta.scope_key,
  };
  const isExpired = sourceValidityAt(validityMeta, today) === "expired";
  const scopeText =
    meta.scope +
    (isExpired
      ? " [Tài liệu đã hết hạn hiệu lực theo ngày ghi nhận; chỉ dùng để tham khảo lịch sử hoặc đối chiếu.]"
      : meta.effective_from && meta.effective_until
        ? ""
        : " [Chưa xác minh đầy đủ thời hạn hiệu lực; không khẳng định đang có hiệu lực.]");

  const existingPageSet = new Set(existingPages.filter((p) => Number.isInteger(p) && p > 0));
  const existingChunkSet = new Set(existingChunkIds.filter(Boolean));

  const distinctPages = new Set(orderedChunks.map((chunk) => chunk.page)).size;
  const isSinglePageOrNonPdf = distinctPages <= 1 || (Boolean(meta.mime) && meta.mime !== "application/pdf");

  const results: Evidence[] = [];

  if (isSinglePageOrNonPdf) {
    const existingIndices = orderedChunks
      .map((chunk, idx) => (existingChunkSet.has(chunk.id) ? idx : -1))
      .filter((idx) => idx >= 0);
    const minIdx = existingIndices.length ? Math.min(...existingIndices) : 0;
    const maxIdx = existingIndices.length ? Math.max(...existingIndices) : 0;

    const picked = new Set<number>();
    const tryAdd = (idx: number) => {
      if (picked.size >= maxPagesToAdd) return;
      if (idx < 0 || idx >= orderedChunks.length) return;
      if (existingChunkSet.has(orderedChunks[idx].id)) return;
      if (!orderedChunks[idx].text.trim()) return;
      picked.add(idx);
    };

    if (wantForward) {
      let gaps = 0;
      for (let i = minIdx + 1; i < maxIdx && gaps < 3; i++) {
        if (!existingChunkSet.has(orderedChunks[i].id) && orderedChunks[i].text.trim()) {
          tryAdd(i);
          gaps++;
        }
      }
    }
    if (wantBackward) {
      for (let i = Math.max(0, minIdx - 2); i < minIdx; i++) tryAdd(i);
    }
    if (wantForward) {
      const forwardEnd = Math.min(orderedChunks.length - 1, maxIdx + 6);
      for (let i = maxIdx + 1; i <= forwardEnd; i++) tryAdd(i);
    }
    if (wantAppendices) {
      let appCount = 0;
      for (let i = 0; i < orderedChunks.length && appCount < 4 && picked.size < maxPagesToAdd; i++) {
        if (picked.has(i) || existingChunkSet.has(orderedChunks[i].id)) continue;
        const norm = normalize(`${orderedChunks[i].section} ${orderedChunks[i].text}`);
        if (appendixPattern.test(norm)) {
          tryAdd(i);
          appCount++;
        }
      }
    }

    const selectedIndices = [...picked].sort((a, b) => a - b);
    for (const idx of selectedIndices) {
      const chunk = orderedChunks[idx];
      results.push({
        id: `K${chunk.page}_${idx + 1}`,
        chunkId: chunk.id,
        documentId: chunk.document_id,
        revisionId: chunk.revision_id,
        title: chunk.title,
        version: chunk.version,
        page: chunk.page,
        pageEnd: chunk.page_end,
        section: chunk.section,
        text: chunk.text.trim(),
        scope: scopeText,
        ...(chunk.source_url ? { url: chunk.source_url } : {}),
        mime: chunk.mime,
        score: 0.052,
        continuationDir: existingIndices.length && idx < minIdx ? "backward" : "forward",
        ...(chunk.issued_on ? { issuedOn: chunk.issued_on } : {}),
        ...(chunk.effective_from ? { effectiveFrom: chunk.effective_from } : {}),
        ...(chunk.effective_until ? { effectiveUntil: chunk.effective_until } : {}),
        ...(chunk.scope_key ? { scopeKey: chunk.scope_key } : {}),
      });
    }
  } else {
    const docMaxPage = Math.max(...orderedChunks.map((chunk) => chunk.page));
    const pageRows =
      (await timeChatStage("search", "continuation_pages", () =>
        documentPages([{ revisionId, first: 1, last: docMaxPage }]),
      )).get(revisionId) ?? [];

    const pageTextByNum = new Map<number, string>();
    for (const p of pageRows) {
      if (p.text.trim()) pageTextByNum.set(p.page, p.text.trim());
    }
    const chunksByPage = new Map<number, RevisionChunkRow[]>();
    for (const chunk of orderedChunks) {
      const list = chunksByPage.get(chunk.page) ?? [];
      list.push(chunk);
      chunksByPage.set(chunk.page, list);
    }
    for (const [page, pageChunks] of chunksByPage) {
      if (!pageTextByNum.has(page)) {
        const joined = pageChunks
          .map((chunk) => chunk.text.trim())
          .filter(Boolean)
          .join("\n\n");
        if (joined) pageTextByNum.set(page, joined);
      }
    }

    const inferredPages = existingPageSet.size
      ? [...existingPageSet]
      : orderedChunks.filter((chunk) => existingChunkSet.has(chunk.id)).map((chunk) => chunk.page);
    const minPage = inferredPages.length ? Math.min(...inferredPages) : 1;
    const maxPage = inferredPages.length ? Math.max(...inferredPages) : 1;

    const alreadyFetchedPage = (page: number) => {
      if (existingPageSet.has(page)) return true;
      const pageChunks = chunksByPage.get(page);
      return Boolean(pageChunks?.length && pageChunks.every((chunk) => existingChunkSet.has(chunk.id)));
    };
    const canReadPage = (page: number) =>
      Boolean(pageTextByNum.get(page)?.trim()) && Boolean(chunksByPage.get(page)?.length) && !alreadyFetchedPage(page);

    const picked = new Set<number>();
    const tryAddPage = (page: number) => {
      if (picked.size >= maxPagesToAdd) return;
      if (canReadPage(page)) picked.add(page);
    };

    if (wantForward) {
      let gaps = 0;
      for (let p = minPage + 1; p < maxPage && gaps < 3; p++) {
        if (canReadPage(p)) {
          tryAddPage(p);
          gaps++;
        }
      }
    }
    if (wantBackward) {
      for (let p = Math.max(1, minPage - 2); p < minPage; p++) tryAddPage(p);
    }
    if (wantForward) {
      const forwardEnd = Math.min(docMaxPage, maxPage + 6);
      for (let p = maxPage + 1; p <= forwardEnd; p++) tryAddPage(p);
    }
    if (wantAppendices) {
      const candidatePages = [...pageTextByNum.keys()].sort((a, b) => a - b);
      let appCount = 0;
      for (const p of candidatePages) {
        if (appCount >= 4 || picked.size >= maxPagesToAdd) break;
        if (picked.has(p) || !canReadPage(p)) continue;
        const fig = knownFigureText(meta.sha256, p) ?? "";
        const norm = normalize(`${pageTextByNum.get(p) ?? ""} ${fig}`);
        if (appendixPattern.test(norm)) {
          tryAddPage(p);
          appCount++;
        }
      }
    }

    const selectedPages = [...picked].sort((a, b) => a - b);
    for (const p of selectedPages) {
      const lead = chunksByPage.get(p)![0];
      const rawText = pageTextByNum.get(p)!;
      const figureText = knownFigureText(meta.sha256, p);
      const text =
        figureText && !rawText.includes(figureText)
          ? rawText + "\n\n[Chữ trong hình đã đối chiếu]\n" + figureText
          : rawText;
      results.push({
        id: `K${p}`,
        chunkId: lead.id,
        documentId: lead.document_id,
        revisionId: lead.revision_id,
        title: lead.title,
        version: lead.version,
        page: p,
        pageEnd: p,
        section: lead.section,
        text,
        ...(figureText ? { figureText } : {}),
        scope: scopeText,
        ...(lead.source_url ? { url: lead.source_url } : {}),
        mime: lead.mime,
        score: 0.052,
        ...(lead.issued_on ? { issuedOn: lead.issued_on } : {}),
        ...(lead.effective_from ? { effectiveFrom: lead.effective_from } : {}),
        ...(lead.effective_until ? { effectiveUntil: lead.effective_until } : {}),
        ...(lead.scope_key ? { scopeKey: lead.scope_key } : {}),
      });
    }
  }

  if (results.length) {
    recordRetrievalDiagnostics({
      fetchedPages: [
        {
          title: meta.title,
          pages: [...new Set(results.map((item) => item.page))],
          revisionId,
        },
      ],
    });
  }
  return results;
}

export function mergeContinuationEvidence(existing: Evidence[], additions: Evidence[]): Evidence[] {
  if (!additions.length) return existing;
  const seenChunks = new Set(existing.map((item) => item.chunkId));
  const seenIds = new Set(existing.map((item) => item.id));
  const freshByRev = new Map<string, Evidence[]>();
  const validAdditions: Evidence[] = [];

  for (const item of additions) {
    if (seenChunks.has(item.chunkId)) continue;
    seenChunks.add(item.chunkId);
    let id = item.id;
    let suffix = 2;
    while (seenIds.has(id)) {
      id = `${item.id}_${suffix++}`;
    }
    seenIds.add(id);
    const normalizedItem = id === item.id ? item : { ...item, id };
    validAdditions.push(normalizedItem);
    const list = freshByRev.get(normalizedItem.revisionId) ?? [];
    list.push(normalizedItem);
    freshByRev.set(normalizedItem.revisionId, list);
  }
  if (!validAdditions.length) return existing;

  const result: Evidence[] = [];
  const emittedRevs = new Set<string>();
  for (const item of existing) {
    if (!emittedRevs.has(item.revisionId) && freshByRev.has(item.revisionId)) {
      emittedRevs.add(item.revisionId);
      const revExisting = existing.filter((e) => e.revisionId === item.revisionId);
      const revFresh = freshByRev.get(item.revisionId)!;
      const chunkOrd = (id: string) => {
        const m = /^K\d+_(\d+)/.exec(id);
        return m ? Number(m[1]) : null;
      };
      const bucket = (e: Evidence) =>
        e.continuationDir === "backward" ? 0 : e.continuationDir === "forward" ? 2 : 1;
      const mergedRev = [...revExisting, ...revFresh].sort((a, b) => {
        if (a.page !== b.page) return a.page - b.page;
        const ba = bucket(a), bb = bucket(b);
        if (ba !== bb) return ba - bb;
        const oa = chunkOrd(a.id), ob = chunkOrd(b.id);
        if (oa !== null && ob !== null) return oa - ob;
        return 0;
      });
      result.push(...mergedRev);
      continue;
    }
    if (emittedRevs.has(item.revisionId)) continue;
    result.push(item);
  }
  for (const [revId, revFresh] of freshByRev) {
    if (!emittedRevs.has(revId)) result.push(...revFresh);
  }
  return result;
}
