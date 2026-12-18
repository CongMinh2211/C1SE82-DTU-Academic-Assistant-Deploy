// Mục đích file: Hiển thị câu trả lời, trích dẫn, liên kết và thao tác sao chép hoặc góp ý.
"use client";
import Link from "next/link";
import { studentCopy } from "@/lib/student-copy";
import { studentPageText } from "@/lib/student-page-text";
import { routes } from "@/lib/routes";
import type { ChatStage, Message } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { Status } from "@/components/live-shared";
import { ProcessingElapsed, TypingDots } from "./waiting-answer";
import { isGoogleMapsLink } from "@/lib/map-link";
import { diagnosticLabel } from "@/lib/answer-diagnostic";
import { Badge } from "@/components/ui";
import { AnswerMarkdown } from "./answer-markdown";
import { deduplicateMessageCitations } from "../source-list";

export function AnswerBubble({
  message,
  question,
  onShowSources,
  onRetry,
  busy,
  processingStage,
  documentOnly = false,
}: {
  message: Message;
  question: string;
  onShowSources: () => void;
  onRetry?: () => void;
  busy: boolean;
  processingStage?: ChatStage;
  documentOnly?: boolean;
}) {
  const { notify, language } = useApp();
  const t = (value: string) => studentPageText(language, value);
  if (message.status === "processing") {
    const stages: Record<ChatStage, string> = {
      understanding: "Đang hiểu câu hỏi",
      searching: "Đang tìm nguồn",
      drafting: "Đang soạn câu trả lời",
      verifying: "Đang kiểm chứng",
      saving: "Đang lưu câu trả lời",
    };
    return (
      <div className="answer-bubble">
        <div className="answer-progress" role="status">
          {processingStage ? <span>{t(stages[processingStage])}</span> : <Status value={message.status} language={language} />}
          <TypingDots />
          <ProcessingElapsed startedAt={message.created_at} />
        </div>
      </div>
    );
  }
  // Chỉ gợi ý khoa khi người dùng nêu rõ tên khoa; không đoán từ tên giảng viên.
  const normalized = question.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();
  const english = !/[àáạảãâăèéẹẻẽêìíịỉĩòóọỏõôơùúụủũưỳýỵỷỹđ]/i.test(question) &&
    !/\b(?:ban|minh|em|toi|hoc|giup|khoa|nam hoc|diem)\b/.test(normalized) &&
    /\b(?:what|how|can|when|where|is|are|tuition|graduation|please|my|help|do|exam|schedule)\b/.test(normalized);
  const departments = [
    { key:"khoa dao tao quoc te", name:"Khoa Đào tạo Quốc tế", phone:"0236 710 9922 (máy lẻ 137)", tel:"02367109922", url:"https://is.duytan.edu.vn/contact" },
    { key:"khoa duoc", name:"Khoa Dược", phone:"0236 710 9922 (máy lẻ 302)", tel:"02367109922", url:"https://cmp.duytan.edu.vn/khoa-duoc-1ea/gioi-thieu-khoa-duoc-x2s" },
    { key:"khoa kien truc", name:"Khoa Kiến trúc", phone:"0236 382 7111 (máy lẻ 203)", tel:"02363827111", url:"https://kkientruc.duytan.edu.vn/lien-he/" },
    { key:"khoa kinh te tai chinh", name:"Khoa Kinh tế - Tài chính", phone:"0236 365 0403 (máy lẻ 129/405)", tel:"02363650403", url:"https://kkttc.duytan.edu.vn/contact" },
    { key:"khoa tieng trung", name:"Khoa Tiếng Trung", phone:"0236 365 0403 (máy lẻ 621)", tel:"02363650403", url:"https://ktiengtrung.duytan.edu.vn/contact" },
  ].filter((item) => normalized.includes(item.key));
  const department = departments.length === 1 ? departments[0] : null;
  // Gom các trích dẫn trùng cùng tài liệu/đường dẫn thành 1 số duy nhất khi hiển thị.
  const {
    content: displayContent,
    citations: uniqueCitations,
    byDisplayId,
  } = deduplicateMessageCitations(message.content, message.citations);
  // Tách văn bản thành các đoạn thường, số trích dẫn và URL để xử lý từng loại.

  return (
    <div
      className={`answer-bubble ${message.status === "insufficient" ? "fallback-answer" : ""}`}
    >
      <div className="answer-progress">
        {message.diagnostic
          ? <Badge tone={message.status === "error" ? "red" : "amber"}>{diagnosticLabel(message.diagnostic.kind, language)}</Badge>
          : <Status value={message.status} language={language} />}
        {typeof message.response_ms === "number" && message.response_ms >= 0 && (
          <span className="answer-time" title={studentCopy[language].processingTime}>
            {new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(message.response_ms / 1000)}s
          </span>
        )}
      </div>
      <div className="answer-text">
        <AnswerMarkdown content={displayContent} inline={text => text.split(/(\[[^\]\n]+\]\(https:\/\/[^\s<>()]+\)|\[\d+\]|https:\/\/[^\s<>]+)/g).map((part, i) => {
          // Chỉ biến số trích dẫn có thật thành liên kết xem nguồn.
          const id = part.match(/^\[(\d+)\]$/)?.[1];
          const citationRef = id ? byDisplayId.get(id) : undefined;
          // Bỏ dấu câu cuối URL khi kiểm tra; chỉ tạo link nếu URL thuộc nguồn đã trích.
          const link = part.match(/^\[[^\]\n]+\]\((https:\/\/[^\s<>()]+)\)$/)?.[1] ?? part.replace(/[.,;!?]+$/, "");
          // Chỉ cho phép đường dẫn bản đồ do hệ thống tạo với đích cụ thể, không mở URL lạ.
          if (isGoogleMapsLink(link))
            return <a className="answer-map-link" key={i} href={link} target="_blank" rel="noopener noreferrer">{t("Xem bản đồ ↗")}</a>;
          if (link.startsWith("https://") && uniqueCitations.some((c) => c.url === link))
            return <a key={i} href={link} target="_blank" rel="noopener noreferrer">{link}{part.startsWith(link) && part.slice(link.length)}</a>;
          return citationRef ? (
            <Link
              className="inline-citation"
              aria-label={`Xem nguồn ${citationRef.displayId}`}
              href={`${routes.source}?message=${message.id}&citation=${citationRef.originalId}`}
              key={i}
            >
              {part}
            </Link>
          ) : (
            part
          );
        })} />
      </div>
      {message.status === "insufficient" && !message.diagnostic && !documentOnly && !message.citations.length && (
        <div className="answer-text">
          {english ? <p>For confirmation, contact DTU Academic Affairs: <a href="tel:02362243775">0236 224 3775</a>, <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>, or your academic advisor. <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">Official DTU contact directory ↗</a></p> : department ? <p>Để xác nhận, bạn có thể liên hệ <a href={department.url} target="_blank" rel="noreferrer">{department.name}</a>: <a href={`tel:${department.tel}`}>{department.phone}</a> hoặc cố vấn học tập.</p> : <>
          <p>Nếu cần xác nhận, bạn có thể liên hệ:</p>
          <p>
            Ban Đào tạo: K7/25 Quang Trung, Đà Nẵng. Điện thoại:{" "}
            <a href="tel:02362243775">0236 2 243 775</a>; email:{" "}
            <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
            . Thông tin liên hệ theo{" "}
            <a
              href="https://duytan.edu.vn/ContactUs"
              target="_blank"
              rel="noreferrer"
            >
              danh bạ chính thức của DTU
            </a>
            .
          </p>
          <p>
            Bạn cũng có thể liên hệ cố vấn học tập hoặc văn phòng khoa của mình.
          </p>
          </>}
        </div>
      )}
      {uniqueCitations.some((c) => c.url?.startsWith("https://")) && (
        <div className="answer-tools" aria-label="Liên kết nguồn">
          {uniqueCitations
            .filter((c) => c.url?.startsWith("https://"))
            .map((c) => (
              <a
                key={c.displayId}
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Nguồn [{c.displayId}]: {c.title} ↗
              </a>
            ))}
        </div>
      )}
      <div className="answer-tools">
        <button
          type="button"
          onClick={async () => {
            // Sao chép nguyên văn câu trả lời và thông báo nếu trình duyệt từ chối quyền clipboard.
            try {
              await navigator.clipboard.writeText(displayContent);
              notify(t("Đã sao chép câu trả lời."));
            } catch {
              notify(
                "Trình duyệt không cho phép sao chép. Bạn có thể chọn và sao chép văn bản.",
              );
            }
          }}
        >
          {t("Sao chép")}
        </button>
        {(message.status === "error" || message.diagnostic?.kind === "ai_unavailable" || message.diagnostic?.kind === "lookup_failed") && onRetry && (
          <button type="button" onClick={onRetry} disabled={busy}>
            {t("Thử lại câu hỏi")}
          </button>
        )}
        {message.status !== "error" && <>
          <Link href={routes.feedback + "?message=" + encodeURIComponent(message.id) + "&rating=helpful"}>{t("Hữu ích")}</Link>
          <Link href={routes.feedback + "?message=" + encodeURIComponent(message.id) + "&rating=unhelpful"}>{t("Chưa tốt")}</Link>
        </>}
        <Link href={`${routes.feedback}?message=${message.id}`}>
          {t("Đánh giá / Góp ý")}
        </Link>
        {uniqueCitations.length > 0 && (
          <button
            type="button"
            className="show-answer-sources"
            onClick={onShowSources}
          >
            {language === "en" ? `View ${uniqueCitations.length} sources` : language === "hi" ? `${uniqueCitations.length} स्रोत देखें` : `Xem ${uniqueCitations.length} nguồn`}
          </button>
        )}
      </div>
    </div>
  );
}
