// Mục đích file: Chuyển đoạn bằng chứng thành cấu trúc trích dẫn có tài liệu, phiên bản và số trang.
import type { Citation } from "@/lib/contracts";
import type { Evidence } from "./retrieve";

export function normalizeCitationUrl(url: string | undefined): string {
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

export function canonicalSourceKey(source: {
  documentId?: string;
  revisionId?: string;
  url?: string;
  title?: string;
}): string {
  const normUrl = normalizeCitationUrl(source.url);
  if (normUrl) return `url:${normUrl}`;
  if (source.documentId && source.documentId !== "web") {
    return `doc:${source.documentId}:${source.revisionId || ""}`;
  }
  return `title:${(source.title || "").trim().toLowerCase()}`;
}

export function citationFromEvidence(source: Evidence, id: string): Citation {
  // Giữ ID đoạn, phiên bản và trang; chỉ thêm metadata web khi nguồn cung cấp.
  // Chuyển metadata của đoạn đã truy xuất thành citation; giữ ID và vị trí của phiên bản nguồn.
  return {
    id,
    chunkId: source.chunkId,
    documentId: source.documentId,
    revisionId: source.revisionId,
    title: source.title,
    version: source.version,
    page: source.page,
    pageEnd: source.pageEnd,
    section: source.section,
    quote: source.text,
    scope: source.scope,
    ...(source.issuedOn ? { issuedOn: source.issuedOn } : {}),
    ...(source.effectiveFrom ? { effectiveFrom: source.effectiveFrom } : {}),
    ...(source.effectiveUntil ? { effectiveUntil: source.effectiveUntil } : {}),
    ...(source.url ? { url: source.url } : {}),
    ...(source.retrievedAt ? { retrievedAt: source.retrievedAt } : {}),
    ...(source.publishedAt ? { publishedAt: source.publishedAt } : {}),
    ...(source.sourceTier ? { sourceTier: source.sourceTier } : {}),
    ...(source.assessment ? { assessment: source.assessment } : {}),
    ...(source.discoveredBy ? { discoveredBy: source.discoveredBy } : {}),
  };
}
