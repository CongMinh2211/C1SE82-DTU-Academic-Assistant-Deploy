import { rows } from "../db";
import { recordRetrievalDiagnostics, timeChatStage } from "./chat-timing";
import { documentPages } from "./document-pages";
import type { Turn } from "./dialogue";
import { normalize } from "./parser";
import type { Evidence } from "./retrieve";

export function procedureContinuation(question: string) {
  return /^(?:(?:vay|the|con) )?(?:(?:(?:minh|em|toi) )?(?:can|phai|nen) (?:lam|thuc hien) )?(?:sau khi|sau do|tiep theo|buoc (?:gi )?(?:sau|tiep(?: theo)?)|lam gi tiep(?: theo)?|after (?:that|i|clicking)|what(?: is|'s)? (?:the )?next(?: step)?|what (?:next|after))\b/.test(normalize(question).trim());
}

export function procedureRequest(question: string) {
  const text = normalize(question);
  return procedureContinuation(question) ||
    /\b(?:huong dan|thu tuc|quy trinh|(?:cac|nhung|may) buoc|buoc nao|tu dau den|lam the nao|lam sao|cach (?:dang ky|nop|tao)|(?:menu|muc) nao|duong dan menu|how (?:do|to|can)|steps? to|walk me through)\b/.test(text) ||
    /\b(?:dang ky|dk|nop|tao|kich hoat|huy|doi|cap|xin|tra cuu|su dung|dang nhap)\b[^\n?]{0,180}\b(?:nhu the nao|nhu nao|the nao|ra sao|ntn)\b/.test(text);
}

export function procedureQuestion(question: string, history: Turn[]) {
  if (!procedureContinuation(question)) return null;
  const anchor = history.findLast(turn => turn.role === "user" && !procedureContinuation(turn.content));
  return anchor && procedureRequest(anchor.content) ? anchor.content + "\n" + question : null;
}

function interleaveProcedureEvidence(
  expanded: Evidence[],
  remaining: Evidence[],
  anchorRevisionId: string,
  question: string,
): Evidence[] {
  const companion = remaining.find(item => item.sourceTier === "official" && item.chunkId.startsWith("curated:"));
  const isCompound = /\b(?:va|hoac|cung nhu|and|or)\b/.test(normalize(question));
  const distinctCandidates = remaining
    .filter(item => item !== companion && item.revisionId !== anchorRevisionId && item.score > 0)
    .sort((a, b) => b.score - a.score);
  const interleaved: Evidence[] = [];
  if (isCompound || distinctCandidates.length > 0) {
    const seenRevs = new Set<string>();
    for (const item of distinctCandidates) {
      if (interleaved.length >= 3) break;
      const revKey = item.revisionId || item.documentId || item.chunkId;
      if (!seenRevs.has(revKey)) {
        seenRevs.add(revKey);
        interleaved.push(item);
      }
    }
    if (isCompound && interleaved.length < 3) {
      for (const item of distinctCandidates) {
        if (interleaved.length >= 3) break;
        if (!interleaved.includes(item)) interleaved.push(item);
      }
    }
  }
  const interleavedSet = new Set(interleaved);
  const tailRemaining = remaining.filter(item => item !== companion && !interleavedSet.has(item));
  return [
    ...expanded.slice(0, 2),
    ...(companion ? [companion] : []),
    ...expanded.slice(2, 4),
    ...interleaved,
    ...expanded.slice(4),
    ...tailRemaining,
  ];
}

// Load contiguous pages or ordered chunks of the same published revision.
// Multi-page PDFs keep distinct pages; single-page docs keep ordered sections/chunks.
export async function procedureEvidence(evidence: Evidence[], question: string, continuation: boolean) {
  const candidates = evidence.filter(item =>
    item.documentId !== "web" && !item.chunkId.startsWith("curated:") && Boolean(item.revisionId) && item.revisionId !== "curated");
  const questionTerms = [...new Set(normalize(question).split(/[^a-z0-9]+/).filter(word => word.length >= 4))];
  const relevance = (item: Evidence) => {
    const title = normalize(item.title), body = normalize(item.text);
    return questionTerms.filter(word => title.includes(word) || body.includes(word)).length
      + (/\b(?:huong dan|guide|manual|quy trinh|thu tuc)\b/.test(title) ? 3 : 0)
      + (/\b(?:buoc|step)\s*\d+\b/.test(body) ? 3 : 0);
  };
  const indexedSection = candidates.find(item => item.id === "M1");
  const first = indexedSection ?? [...candidates].sort((a, b) => relevance(b) - relevance(a))[0];
  if (!first) return evidence;
  const sameRevision = candidates.filter(item => item.revisionId === first.revisionId);
  const opening = sameRevision.find(item =>
    /\b(?:buoc|step)\s*1\b/.test(normalize(item.matchedText ?? item.text)));
  const anchor = opening ?? first;

  const orderedChunks = await timeChatStage("search", "procedure_chunks", () => rows<{
    id: string; page: number; page_end: number; section: string; text: string;
  }>(
    `SELECT c.id, c.page, c.page_end, c.section, c.text
     FROM chunks c
     JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
     JOIN revisions r ON r.id=c.revision_id AND r.status='published'
     WHERE c.revision_id=? AND d.deleted_at IS NULL
     ORDER BY c.page, c.rowid LIMIT 240`,
    anchor.revisionId,
  ));
  if (!orderedChunks.length) return evidence;

  const key = normalize(question);
  const action = continuation && /\b(?:sau khi|after) (?:(?:bam|nhan|chon|click(?:ing)?|i) )?(.+?)(?:\s+(?:thi|lam gi|what|can|tiep theo)\b|[?.!]|$)/.exec(key)?.[1]?.trim();
  const tokens = key.match(/[a-z0-9]+/g) ?? [];
  const terms = [...new Set(tokens.filter(word => word.length >= 3))];
  const pairs = [...new Set(tokens.slice(0, -1).map((word, i) => word + " " + tokens[i + 1])
    .filter(pair => pair.split(" ").every(word => word.length >= 3)))];
  const score = (text: string) => {
    const normalized = " " + normalize(text).replace(/[^a-z0-9]+/g, " ").trim() + " ";
    return terms.filter(word => normalized.includes(" " + word + " ")).length
      + 3 * pairs.filter(pair => normalized.includes(" " + pair + " ")).length;
  };

  const distinctPages = new Set(orderedChunks.map(chunk => chunk.page)).size;
  const nonPdf = Boolean(anchor.mime) && anchor.mime !== "application/pdf";
  if (orderedChunks.length > 1 && (distinctPages <= 1 || nonPdf)) {
    const groups: { lead: typeof orderedChunks[number]; pageEnd: number; text: string }[] = [];
    for (const chunk of orderedChunks) {
      const text = chunk.text.trim();
      if (!text) continue;
      const last = groups.at(-1);
      const canMerge = last
        && last.lead.page === chunk.page
        && normalize(last.lead.section).trim() === normalize(chunk.section).trim()
        && last.text.length + text.length + 2 <= 1800;
      if (canMerge) {
        last.text += "\n\n" + text;
        last.pageEnd = Math.max(last.pageEnd, chunk.page_end);
        continue;
      }
      groups.push({ lead: chunk, pageEnd: chunk.page_end, text });
    }
    if (!groups.length) return evidence;

    const priorChunkIds = new Set(sameRevision.filter(item => /^P\d+$/.test(item.id)).map(item => item.chunkId));
    let selectedIndices: number[];
    if (continuation) {
      const actionMatch = (group: typeof groups[number]) =>
        Boolean(action && normalize(group.text).replace(/\s+/g, " ").includes(action));
      const priorIdx = groups.findIndex(group => priorChunkIds.has(group.lead.id) && actionMatch(group));
      const actionIdx = priorIdx >= 0 ? priorIdx : groups.findIndex(actionMatch);
      const maxGroupScore = Math.max(...groups.map(group => score(group.text + " " + group.lead.section)));
      const bestIdx = actionIdx >= 0
        ? actionIdx
        : maxGroupScore > 0
          ? groups.findIndex(group => score(group.text + " " + group.lead.section) === maxGroupScore)
          : Math.max(0, groups.findIndex(group => group.lead.id === anchor.chunkId));
      const startIdx = Math.max(0, bestIdx - 1);
      const endIdx = Math.min(groups.length - 1, startIdx + 5);
      selectedIndices = Array.from({ length: endIdx - startIdx + 1 }, (_, i) => startIdx + i);
    } else if (groups.length <= 12) {
      selectedIndices = groups.map((_, i) => i);
    } else {
      const picked = new Set<number>([0, 1, groups.length - 1]);
      const seenSections = new Set<string>();
      const workflowSection = /\b(?:buoc|quy trinh|ho so|nop|nhan|ket qua|phu luc|luu y|van bang|trinh tu)\b/;
      for (let i = 0; i < groups.length && picked.size < 8; i++) {
        const sec = normalize(groups[i].lead.section).trim();
        if (sec && !seenSections.has(sec) && workflowSection.test(sec)) {
          seenSections.add(sec);
          picked.add(i);
        }
      }
      const target = 12;
      for (let slot = 0; slot < target && picked.size < target; slot++) {
        const ideal = Math.round((slot * (groups.length - 1)) / (target - 1));
        const startWin = Math.max(0, ideal - 1);
        const endWin = Math.min(groups.length - 1, ideal + 1);
        let best = ideal;
        let bestScore = -1;
        for (let j = startWin; j <= endWin; j++) {
          if (picked.has(j)) continue;
          const rel = score(groups[j].text + " " + groups[j].lead.section);
          if (rel > bestScore) { bestScore = rel; best = j; }
        }
        picked.add(best);
      }
      selectedIndices = [...picked].sort((a, b) => a - b);
    }

    const expanded: Evidence[] = selectedIndices.map((idx, order) => {
      const group = groups[idx];
      return {
        ...anchor,
        id: `J${order + 1}`,
        chunkId: group.lead.id,
        page: group.lead.page,
        pageEnd: group.pageEnd,
        section: group.lead.section,
        text: group.text,
        matchedText: undefined,
      };
    });
    recordRetrievalDiagnostics({
      fetchedPages: [{
        title: anchor.title,
        pages: orderedChunks.map(chunk => chunk.page),
        revisionId: anchor.revisionId,
      }],
    });
    const remaining = evidence.filter(item => item.revisionId !== anchor.revisionId);
    return interleaveProcedureEvidence(expanded, remaining, anchor.revisionId, question);
  }

  const minDocPage = orderedChunks[0].page;
  const maxDocPage = orderedChunks[orderedChunks.length - 1].page;
  const titleMatchesQuestion = questionTerms.filter(word => normalize(anchor.title).includes(word)).length >= 2;
  const fullDocumentWorkflow = !continuation && (maxDocPage <= 40 || (titleMatchesQuestion && maxDocPage <= 80));
  const ranges = fullDocumentWorkflow
    ? [{ revisionId: anchor.revisionId, first: minDocPage, last: maxDocPage }]
    : sameRevision.slice(0, 4).map(item => ({
        revisionId: item.revisionId, first: Math.max(1, item.page - 2), last: item.page + 11,
      }));
  const pages = (await timeChatStage("search", "procedure_pages", () => documentPages(ranges))).get(anchor.revisionId);
  if (!pages?.length) return evidence;
  // For a complete workflow prefer its first instruction; a continuation
  // instead starts at the matching action and keeps the pages that follow it.
  const related = pages.filter(page => score(page.text) > 0);
  const maxScore = related.length ? Math.max(...related.map(page => score(page.text))) : 0;
  const headingScore = (text: string) => Math.max(0, ...text.split(/\r?\n/)
    .filter(line => /^\s*(?:[IVX]+\.\s*)?\d+\.\s*[^\d]/i.test(line) && !/\.{3,}/.test(line))
    .map(score));
  const heading = [...related].sort((a, b) => headingScore(b.text) - headingScore(a.text))[0];
  // When continuing a documented workflow, prefer the pages actually cited
  // in the preceding answer over an earlier, unrelated page containing the
  // same common action word. Only published, scope-checked evidence reaches P.
  const priorPages = new Set(sameRevision.filter(item => /^P\d+$/.test(item.id)).map(item => item.page));
  const citedActionPage = continuation && action && related.find(page => priorPages.has(page.page)
    && normalize(page.text).replace(/\s+/g, " ").includes(action));
  const openingWorkflowPage = fullDocumentWorkflow && titleMatchesQuestion
    ? related.find(page => /\b(?:buoc|step)\s*1\b|^\s*(?:I\.|1\.)\s+\S/m.test(normalize(page.text)))
    : undefined;
  const start = (!continuation && indexedSection && pages.find(page => page.page === indexedSection.page)) ||
    openingWorkflowPage ||
    (!continuation && heading && headingScore(heading.text) >= 5 && heading) ||
    (!continuation && related.find(page => /\b(?:buoc|step)\s*1\b/.test(normalize(page.text)) && score(page.text) >= maxScore - 2)) ||
    citedActionPage ||
    (continuation && action && related.find(page => normalize(page.text).replace(/\s+/g, " ").includes(action))) ||
    (continuation && related.find(page => score(page.text) === maxScore)) ||
    pages.find(page => page.page === anchor.page);
  if (!start) return evidence;
  const firstPage = continuation ? Math.max(1, start.page - 1) : start.page;
  // A follow-up asks about the next action, not an entire multi-page guide.
  const lastPage = continuation ? firstPage + 5 : fullDocumentWorkflow ? maxDocPage : firstPage + 11;
  let selected = pages.filter(page => page.page >= firstPage && page.page <= lastPage && page.text.trim());
  if (!continuation && selected.length > 12) {
    const picked = new Set<number>([0, 1, 2, selected.length - 2, selected.length - 1]);
    for (let i = 0; i < selected.length && picked.size < 8; i++) {
      if (/\b(?:phu luc|buoc\s*1|hoan tat|ket qua|uy quyen)\b/.test(normalize(selected[i].text))) picked.add(i);
    }
    for (let slot = 0; slot < 12 && picked.size < 12; slot++) {
      const ideal = Math.round((slot * (selected.length - 1)) / 11);
      const startWin = Math.max(0, ideal - 1);
      const endWin = Math.min(selected.length - 1, ideal + 1);
      let best = ideal;
      let bestScore = -1;
      for (let j = startWin; j <= endWin; j++) {
        if (picked.has(j)) continue;
        const rel = score(selected[j].text);
        if (rel > bestScore) { bestScore = rel; best = j; }
      }
      picked.add(best);
    }
    selected = [...picked].sort((a, b) => a - b).map(idx => selected[idx]);
  }
  const selectedPages = selected.map(page => page.page);
  const chunks = selectedPages.length
    ? await timeChatStage("search", "procedure_page_chunks", () => rows<{ page: number; id: string }>(
        `SELECT c.page, MIN(c.id) AS id FROM chunks c
         JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
         JOIN revisions r ON r.id=c.revision_id AND r.status='published'
         WHERE c.revision_id=? AND d.deleted_at IS NULL AND c.page IN (${selectedPages.map(() => "?").join(",")})
        GROUP BY c.page`, anchor.revisionId, ...selectedPages,
      ))
    : [];
  const byPage = new Map(chunks.map(chunk => [chunk.page, chunk.id]));
  const expanded = selected.flatMap(page => {
    const chunkId = byPage.get(page.page);
    if (!chunkId) return [];
    const figure = sameRevision.find(item => item.page === page.page && item.figureText)?.figureText;
    return [{
      ...anchor, id: `J${page.page}`, chunkId, page: page.page, pageEnd: page.page,
      text: figure ? page.text + "\n\n[Chữ trong hình đã đối chiếu]\n" + figure : page.text, figureText: figure, section: "", matchedText: undefined,
    }];
  });
  const used = new Set(expanded.map(page => page.page));
  recordRetrievalDiagnostics({
    fetchedPages: [{
      title: anchor.title,
      pages: [...pages.map(page => page.page), ...expanded.map(page => page.page)],
      revisionId: anchor.revisionId,
    }],
  });
  const isAttachmentStub = (item: Evidence) =>
    item.mime !== "application/pdf"
    && !item.chunkId.startsWith("curated:")
    && /\.pdf\b|tep dinh kem|file dinh kem/i.test(normalize(item.text))
    && !/\b(?:buoc\s*1|step\s*1|dang nhap|chon muc)\b/.test(normalize(item.text));
  const remaining = evidence.filter(item =>
    (item.revisionId !== anchor.revisionId || !used.has(item.page))
    && !(expanded.length >= 2 && isAttachmentStub(item)),
  );
  // Keep the companion and top distinct-document chunks before long trailing PDF pages can exhaust the model window.
  return interleaveProcedureEvidence(expanded, remaining, anchor.revisionId, question);
}

// Keep neighboring pages separate so conditions and exceptions cite the page
// where they actually occur, rather than a different page's metadata.
export async function adjacentQualificationEvidence(evidence: Evidence[]) {
  const anchors = [...new Map(evidence.filter(item => item.mime === "application/pdf" && item.documentId !== "web")
    .slice(0, 6).map(item => [item.revisionId, item])).values()].slice(0, 2);
  if (!anchors.length) return evidence;
  const pages = await timeChatStage("search", "qualification_pages", () => documentPages(anchors.map(item => ({ revisionId: item.revisionId, first: item.page + 1, last: item.page + 1 }))));
  const chunks = await rows<{ revision_id: string; page: number; id: string }>(
    `SELECT c.revision_id,c.page,MIN(c.id) id FROM chunks c JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id JOIN revisions r ON r.id=c.revision_id AND r.status='published' WHERE d.deleted_at IS NULL AND (${anchors.map(() => "(c.revision_id=? AND c.page=?)").join(" OR ")}) GROUP BY c.revision_id,c.page`,
    ...anchors.flatMap(item => [item.revisionId, item.page + 1]),
  );
  const additions: Evidence[] = [];
  for (const anchor of anchors) {
    const page = pages.get(anchor.revisionId)?.find(item => item.page === anchor.page + 1 && item.text.trim());
    const chunk = chunks.find(item => item.revision_id === anchor.revisionId && item.page === page?.page);
    if (!page || !chunk) continue;
    const existing = evidence.find(item => item.revisionId === anchor.revisionId && item.page === page.page);
    additions.push(existing ?? { ...anchor, id: `N${additions.length + 1}`, chunkId: chunk.id, page: page.page, pageEnd: page.page, text: page.text, section: "", matchedText: undefined });
  }
  const fetchedByRev = new Map<string, { title: string; pages: number[]; revisionId: string }>();
  for (const anchor of anchors) {
    const revPages = pages.get(anchor.revisionId)?.map(item => item.page) ?? [];
    if (!revPages.length) continue;
    const entry = fetchedByRev.get(anchor.revisionId) ?? { title: anchor.title, pages: [], revisionId: anchor.revisionId };
    entry.pages.push(...revPages);
    fetchedByRev.set(anchor.revisionId, entry);
  }
  if (fetchedByRev.size) recordRetrievalDiagnostics({ fetchedPages: [...fetchedByRev.values()] });
  const result: Evidence[] = [], seen = new Set<string>();
  const add = (item: Evidence) => { if (!seen.has(item.id)) { seen.add(item.id); result.push(item); } };
  for (const item of evidence) {
    add(item);
    for (const addition of additions) if (addition.revisionId === item.revisionId && addition.page === item.page + 1) add(addition);
  }
  return result;
}

// Prefer a matching section heading when retrieval found several stages of the
// same process. Keep stable ordering when the question does not match a heading.
export function prioritizeQuestionSections(evidence: Evidence[], question: string): Evidence[] {
  const words = normalize(question).match(/[a-z0-9]+/g) ?? [];
  const phrases = words.slice(0, -2)
    .map((word, index) => [word, words[index + 1], words[index + 2]].join(" "))
    .filter(phrase => phrase.split(" ").every(word => word.length >= 3));
  if (!phrases.length) return evidence;
  return [...evidence].sort((a, b) => {
    const match = (item: Evidence) => {
      const section = normalize(item.section).replace(/[^a-z0-9]+/g, " ");
      return phrases.filter(phrase => section.includes(phrase)).length;
    };
    return match(b) - match(a);
  });
}
