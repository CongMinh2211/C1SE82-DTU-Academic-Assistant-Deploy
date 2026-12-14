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
            <span className="share-brand-text">DTU <strong>Academic Assistant</strong></span>
          </Link>
          <div className="share-header-actions">
            {snapshot && <CopyShareLinkButton />}
            <Link href="/" className="share-header-cta">Hỏi Trợ lý DTU <span aria-hidden="true">→</span></Link>
          </div>
        </div>
      </header>
      <main className="share-page">
        {snapshot ? (
          <>
            <section className="share-hero">
              <div className="share-hero-top">
                <span className="share-eyebrow"><span aria-hidden="true">✦</span> HỘI THOẠI ĐƯỢC CHIA SẺ</span>
                <div className="share-meta-pills">
                  <span className="share-meta-pill">{snapshot.messages.length} tin nhắn</span>
                  {totalSources > 0 && <span className="share-meta-pill share-meta-pill-accent">{totalSources} trích dẫn nguồn</span>}
                </div>
              </div>
              <h1>{snapshot.title}</h1>
              <div className="share-notice">
                <span aria-hidden="true">ⓘ</span>
                <span>Đây là bản chụp chỉ đọc tại thời điểm chia sẻ. Nội dung hội thoại sẽ không tự động thay đổi.</span>
              </div>
            </section>

            <section className="share-thread" aria-label="Nội dung hội thoại">
              {snapshot.messages.map((m, i) => (
                <article className={`share-message ${m.role === "user" ? "share-message-user" : "share-message-assistant"}`} key={i}>
                  {m.role === "user" ? (
                    <div className="share-user-wrap">
                      <div className="share-user-meta"><span>Sinh viên</span></div>
                      <div className="share-message-content">{m.content.normalize("NFC")}</div>
                    </div>
                  ) : (
                    <>
                      <div className="share-avatar" aria-hidden="true">✦</div>
                      <div className="share-message-body">
                        <div className="share-message-label">
                          <div className="share-message-author">
                            <strong>Trợ lý DTU</strong>
                            <span className="share-role-badge">TRỢ LÝ HỌC VỤ</span>
                          </div>
                          <CopyMessageButton text={m.content.normalize("NFC")} />
                        </div>
                        <div className="share-message-content">
                          <SharedContent content={m.content} citations={m.citations} index={i} />
                        </div>
                        {m.citations.length > 0 && (
                          <div className="share-sources" aria-label="Nguồn tham khảo">
                            <div className="share-sources-heading">
                              <span>Nguồn tham khảo</span>
                              <span className="share-sources-count">{m.citations.length}</span>
                            </div>
                            <div className="share-source-list">
                              {m.citations.map((c) => (
                                <div className="share-source" id={`share-source-${i}-${c.id}`} key={c.id}>
                                  <span className="share-source-number">{c.id}</span>
                                  <div className="share-source-info">
                                    <strong>{c.title}</strong>
                                    {c.page > 0 && <small>Trang {c.page}</small>}
                                  </div>
                                  {c.url && (
                                    <a className="share-source-link" href={c.url} target="_blank" rel="noopener noreferrer">
                                      Xem nguồn <span aria-hidden="true">↗</span>
                                    </a>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </article>
              ))}
            </section>

            <section className="share-cta-card">
              <div>
                <span className="share-cta-eyebrow">DTU ACADEMIC ASSISTANT</span>
                <h2>Bạn có câu hỏi học vụ khác?</h2>
                <p>Tra cứu quy chế, đăng ký học phần, học phí, lịch thi và thủ tục DTU có trích dẫn nguồn rõ ràng.</p>
              </div>
              <Link href="/" className="share-cta-btn">Bắt đầu hỏi ngay <span aria-hidden="true">→</span></Link>
            </section>
          </>
        ) : (
          <section className="share-unavailable">
            <div className="share-unavailable-icon" aria-hidden="true">↗</div>
            <h1>Liên kết không khả dụng</h1>
            <p>Liên kết đã hết hạn, bị thu hồi hoặc không tồn tại. Bạn hãy liên hệ người chia sẻ để nhận liên kết mới.</p>
            <Link href="/" className="share-cta-btn">Về trang chủ →</Link>
          </section>
        )}
      </main>
    </div>
  );
}
