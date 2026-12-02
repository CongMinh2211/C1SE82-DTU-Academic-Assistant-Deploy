// Mục đích file: Hiển thị trang chủ sinh viên và các lối vào chức năng học vụ.
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { routes } from "@/lib/routes";
import { useResource, dateText } from "@/lib/api-client";
import type { Conversation } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { homeCopy } from "@/lib/student-copy";
import { ResourceState, topics } from "@/components/live-shared";
import {
  ButtonLink,
  Card,
  EmptyState,
  Icon,
  IconTile,
  Notice,
} from "@/components/ui";

import { HomeHero } from "./home-hero";
import { ContactFooter } from "./contact-footer";
import { savePendingQuestion, sessionStore } from "@/lib/pending-question";

export function StudentHome() {
  // Lấy người dùng và lịch sử để cá nhân hóa trang chủ.
  const router = useRouter(),
    { user, language } = useApp();
  const copy = homeCopy[language];
  const history = useResource<Conversation[]>("conversations");
  // Lưu trong phiên trình duyệt để câu hỏi không xuất hiện trong URL hoặc lịch sử truy cập.
  const ask = (q: string) => {
    if (!q.trim()) return;
    if (savePendingQuestion(sessionStore(),q)) router.push(routes.chat);
    else window.alert("Trình duyệt đang chặn lưu phiên. Hãy mở trang Hỏi đáp để nhập câu hỏi.");
  };
  return (
    <>
      <HomeHero ask={ask} language={language} name={user?.role === "admin" ? "ADMIN" : user?.name.trim().split(/\s+/).at(-1)?.toUpperCase()} />
      <div className="section-heading">
        <h2>{copy.discover}</h2>
        <ButtonLink href={routes.faq}>{copy.faq}</ButtonLink>
      </div>
      <div className="topic-grid">
        {topics.slice(0, 4).map((t, i) => (
          <Link
            key={t}
            className={`topic-card ${["tone-blue", "tone-teal", "topic-purple", "tone-amber"][i]}`}
            href={`${routes.faq}?chu-de=${encodeURIComponent(t)}`}
          >
            <strong>{copy.topics[i]}</strong>
            <p>
              {copy.details[i]}
            </p>
            <span>{copy.explore} →</span>
          </Link>
        ))}
      </div>
      <div className="equal-columns home-info">
        <Card>
          <div className="card-title">
            <Icon name="help" />
            <h2>{copy.suggest}</h2>
          </div>
          {[
            "HKI năm học 2026-2027 được đăng ký tối đa bao nhiêu tín chỉ?",
            "Học phí K31 ngành Công nghệ Phần mềm mã 102 năm học 2026-2027 là bao nhiêu?",
            "Điều kiện công nhận tốt nghiệp đợt tháng 9/2026 là gì?",
          ].map((q) => (
            <button key={q} className="record" onClick={() => ask(q)}>
              <IconTile name="chat" />
              <span className="record-copy">
                <strong>{q}</strong>
                <small>{copy.published}</small>
              </span>
              <Icon name="chevron" tone="muted" size={20} />
            </button>
          ))}
        </Card>
        <Card>
          <h2>Tiếp tục câu chuyện của bạn</h2>
          <ResourceState {...history} retry={history.refresh} />
          {history.data?.slice(0, 3).map((c) => (
            <Link
              key={c.id}
              className="record"
              href={`${routes.chat}?c=${c.id}`}
            >
              <IconTile name="clock" />
              <span className="record-copy">
                <strong>{c.title}</strong>
                <small>{dateText(c.updated_at)}</small>
              </span>
              <Icon name="chevron" tone="muted" size={20} />
            </Link>
          ))}
          {history.data?.length === 0 && (
            <EmptyState>
              Những cuộc trò chuyện của bạn sẽ xuất hiện ở đây.
            </EmptyState>
          )}
          <ButtonLink href={routes.history}>Xem lịch sử hỏi đáp</ButtonLink>
        </Card>
      </div>
      <Notice title="Kiểm tra đúng phạm vi áp dụng">
        Cho biết khóa, ngành/chương trình và học kỳ hoặc đợt xét để trợ lý tìm
        nguồn phù hợp.
      </Notice>
      <ContactFooter />
    </>
  );
}
