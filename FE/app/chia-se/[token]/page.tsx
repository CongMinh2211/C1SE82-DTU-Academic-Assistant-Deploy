import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import assets from "@/lib/figma-assets.json";
import { readConversationShare } from "@/lib/server-api";
import { AnswerMarkdown } from "@/features/chat/components/answer-markdown";
import { CopyMessageButton, CopyShareLinkButton } from "@/components/share-actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Hội thoại được chia sẻ · DTU Academic Assistant",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// Chỉ biến URL có trong danh sách nguồn của câu trả lời thành liên kết có thể nhấn.
function SharedContent({ content, citations, index }: {
  content: string;
  citations: { id: string; url?: string }[];
  index: number;
}) {
  const ids = new Set(citations.map(citation => citation.id));
  const urls = new Set(citations.map(citation => citation.url));
  return <AnswerMarkdown content={content.normalize("NFC")} inline={text =>
    text.split(/(\[[^\]\n]+\]\(https:\/\/[^\s<>()]+\)|\[\d+\]|https:\/\/[^\s<>]+)/g).map((part, i) => {
      const id = part.match(/^\[(\d+)\]$/)?.[1];
      if (id && ids.has(id))
        return <a className="share-inline-citation" href={`#share-source-${index}-${id}`} key={i} aria-label={`Xem nguồn ${id}`}>{part}</a>;

      const markdown = part.match(/^\[([^\]\n]+)\]\((https:\/\/[^\s<>()]+)\)$/);
      const url = markdown?.[2] ?? part.replace(/[.,;!?]+$/, "");
      if (url.startsWith("https://") && urls.has(url))
        return <span key={i}><a href={url} target="_blank" rel="noopener noreferrer">{markdown?.[1] ?? url}</a>{!markdown && part.slice(url.length)}</span>;
      return part;
    })
  } />;
}

export default async function SharedConversation({ params }: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // Bản chia sẻ là ảnh chụp cố định, không đọc nội dung mới sau khi tạo liên kết.
  const snapshot = await readConversationShare(token);
  const totalSources = snapshot
    ? snapshot.messages.reduce((sum, m) => sum + m.citations.length, 0)
    : 0;
  return (
    <div className="share-shell">
      <header className="share-header">
        <div className="share-header-inner">
          <Link href="/" className="share-brand" aria-label="DTU Academic Assistant - Trang chủ">
            <Image src={assets.logo} alt="Đại học Duy Tân" width={120} height={36} unoptimized />
            <span className="share-brand-divider" aria-hidden="true" />
            <span className="share-brand-text">
              <strong>DTU Academic Assistant</strong>
              <small>Trợ lý học vụ Đại học Duy Tân</small>
            </span>
          </Link>
          <div className="share-header-actions">
            {snapshot && <CopyShareLinkButton />}
            <Link href="/" className="share-header-link">Trang chủ</Link>
          </div>
        </div>
      </header>
      <main className="share-page">
        {snapshot ? (
          <>
            <section className="share-hero">
              <div className="share-hero-top">
                <span className="share-eyebrow">Hội thoại được chia sẻ</span>
                <span className="share-meta-text">
                  {snapshot.messages.length} tin nhắn{totalSources > 0 ? ` · ${totalSources} nguồn trích dẫn` : ""}
                </span>
              </div>
              <h1>{snapshot.title}</h1>
              <p className="share-notice">
                Đây là bản chụp chỉ đọc tại thời điểm chia sẻ. Nội dung hội thoại sẽ không tự động cập nhật.
              </p>
            </section>

            <section className="share-thread" aria-label="Nội dung hội thoại">
              {snapshot.messages.map((m, i) => (
                <article className={`share-message ${m.role === "user" ? "share-message-user" : "share-message-assistant"}`} key={i}>
                  {m.role === "user" ? (
                    <div className="share-user-wrap">
                      <div className="share-user-meta">Sinh viên</div>
                      <div className="share-message-content">{m.content.normalize("NFC")}</div>
                    </div>
                  ) : (
                    <div className="share-message-body">
                      <div className="share-message-label">
                        <div className="share-message-author">
                          <span className="share-avatar" aria-hidden="true">
                            <Image src="/figma/dtu-mark.png" alt="DTU" width={32} height={32} unoptimized />
                          </span>
                          <strong>Trợ lý học vụ DTU</strong>
                        </div>
                        <CopyMessageButton text={m.content.normalize("NFC")} />
                      </div>
                      <div className="share-message-content">
                        <SharedContent content={m.content} citations={m.citations} index={i} />
                      </div>
                      {m.citations.length > 0 && (
                        <div className="share-sources" aria-label="Nguồn tham khảo">
                          <div className="share-sources-heading">
                            <span>Nguồn tham khảo ({m.citations.length})</span>
                          </div>
                          <div className="share-source-list">
                            {m.citations.map((c) => {
                              const pageLabel = c.page > 0
                                ? c.pageEnd && c.pageEnd > c.page
                                  ? `Trang ${c.page}–${c.pageEnd}`
                                  : `Trang ${c.page}`
                                : "";
                              return (
                                <div className="share-source" id={`share-source-${i}-${c.id}`} key={c.id}>
                                  <div className="share-source-row">
                                    <span className="share-source-number">{c.id}</span>
                                    <div className="share-source-info">
                                      <strong>{c.title}</strong>
                                      <div className="share-source-meta">
                                        {pageLabel && <span>{pageLabel}</span>}
                                        {c.section && <span>{pageLabel ? " · " : ""}{c.section}</span>}
                                      </div>
                                    </div>
                                    {c.url && (
                                      <a className="share-source-link" href={c.url} target="_blank" rel="noopener noreferrer">
                                        Mở tài liệu gốc ↗
                                      </a>
                                    )}
                                  </div>
                                  {(c.quote || c.scope) && (
                                    <details className="share-source-details">
                                      <summary>Xem trích đoạn nguồn</summary>
                                      {c.quote && <blockquote className="share-source-quote">{c.quote}</blockquote>}
                                      {c.scope && <p className="share-source-scope">Phạm vi: {c.scope}</p>}
                                    </details>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </section>

            <footer className="share-footer">
              <span>DTU Academic Assistant · Thông tin học vụ có nguồn đối chiếu</span>
              <Link href="/" className="share-footer-link">Mở Trợ lý học vụ →</Link>
            </footer>
          </>
        ) : (
          <section className="share-unavailable">
            <h1>Liên kết không khả dụng</h1>
            <p>Liên kết đã hết hạn, bị thu hồi hoặc không tồn tại. Bạn hãy liên hệ người chia sẻ để nhận liên kết mới.</p>
            <Link href="/" className="share-header-link">Về trang chủ</Link>
          </section>
        )}
      </main>
    </div>
  );
}
