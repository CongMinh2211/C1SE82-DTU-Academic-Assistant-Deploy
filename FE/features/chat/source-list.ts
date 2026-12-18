import type { Citation, Message } from "../../lib/contracts";

function normalizeSourceUrl(url: string | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url.trim());
    parsed.hash = "";
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return `${parsed.origin.toLowerCase()}${pathname}${parsed.search}`;
  } catch {
    return url.trim().toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
  }
}

export function sourceDedupeKey(citation: Pick<Citation, "documentId" | "revisionId" | "url" | "title">): string {
  const normUrl = normalizeSourceUrl(citation.url);
  if (normUrl) return `url:${normUrl}`;
  if (citation.documentId && citation.documentId !== "web") {
    return `doc:${citation.documentId}:${citation.revisionId || ""}`;
  }
  return `title:${(citation.title || "").trim().toLowerCase()}`;
}

export type DisplayCitation = Citation & {
  displayId: string;
  originalId: string;
};

export function deduplicateMessageCitations(
  content: string,
  citations: Citation[],
): {
  content: string;
  citations: DisplayCitation[];
  byDisplayId: Map<string, DisplayCitation>;
} {
  if (!citations.length) {
    return { content, citations: [], byDisplayId: new Map() };
  }
  const unique: DisplayCitation[] = [];
  const keyToDisplay = new Map<string, DisplayCitation>();
  const oldToDisplayId = new Map<string, string>();
  const byDisplayId = new Map<string, DisplayCitation>();

  for (const citation of citations) {
    const key = sourceDedupeKey(citation);
    let existing = keyToDisplay.get(key);
    if (!existing) {
      const displayId = String(unique.length + 1);
      existing = { ...citation, displayId, originalId: citation.id };
      keyToDisplay.set(key, existing);
      byDisplayId.set(displayId, existing);
      unique.push(existing);
    } else if (existing.documentId === "web" && citation.documentId !== "web") {
      existing.documentId = citation.documentId;
      existing.revisionId = citation.revisionId;
      existing.chunkId = citation.chunkId;
      existing.version = citation.version;
      existing.originalId = citation.id;
    }
    oldToDisplayId.set(citation.id, existing.displayId);
  }

  const normalizedContent = content
    .replace(/\[(\d+)\]/g, (full, oldId: string) => {
      const mapped = oldToDisplayId.get(oldId);
      return mapped ? `[${mapped}]` : full;
    })
    .replace(/(\[\d+\])(?:\s*\1)+/g, "$1");

  return { content: normalizedContent, citations: unique, byDisplayId };
}

export function recentSources(answer: Message | undefined, messages: Message[] = []) {
  const seen = new Set<string>();
  const result: { citation: Message["citations"][number]; messageId: string }[] = [];
  for (const message of [answer, ...[...messages].reverse()]) {
    if (!message || message.role !== "assistant") continue;
    for (const citation of message.citations) {
      const key = sourceDedupeKey(citation);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({ citation, messageId: message.id });
      if (result.length === 3) return result;
    }
  }
  return result;
}
