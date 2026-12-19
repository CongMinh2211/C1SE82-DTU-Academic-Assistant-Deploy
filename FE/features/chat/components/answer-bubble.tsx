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
import {
  detectFallbackContactLocale,
  detectFallbackDepartment,
  shouldShowFallbackContact,
} from "../fallback-contact";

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
  const department = detectFallbackDepartment(question);
  // Gom các trích dẫn trùng cùng tài liệu/đường dẫn thành 1 số duy nhất khi hiển thị.
  const {
    content: displayContent,
    citations: uniqueCitations,
    byDisplayId,
  } = deduplicateMessageCitations(message.content, message.citations);
  const contactLocale = detectFallbackContactLocale(question, displayContent, language);
  const showFallbackContact = shouldShowFallbackContact(message, displayContent, documentOnly);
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
      {showFallbackContact && (
        <div className="answer-text">
          {contactLocale === "en" ? (
            <p>
              For confirmation, contact DTU Academic Affairs:{" "}
              <a href="tel:02362243775">0236 224 3775</a>,{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              , your faculty office, or your academic advisor.{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                Official DTU contact directory ↗
              </a>
            </p>
          ) : contactLocale === "th" ? (
            <p>
              หากต้องการยืนยันข้อมูล กรุณาติดต่อฝ่ายวิชาการ DTU โทร{" "}
              <a href="tel:02362243775">0236 224 3775</a>, อีเมล{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              , สำนักงานคณะ หรืออาจารย์ที่ปรึกษาวิชาการ{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                รายชื่อติดต่ออย่างเป็นทางการของ DTU ↗
              </a>
            </p>
          ) : contactLocale === "ja" ? (
            <p>
              確認が必要な場合は、DTU教務部（電話:{" "}
              <a href="tel:02362243775">0236 224 3775</a>、メール:{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              ）、所属学部事務室、または指導教員（アカデミックアドバイザー）までお問い合わせください。{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                DTU公式連絡先一覧 ↗
              </a>
            </p>
          ) : contactLocale === "lo" ? (
            <p>
              ຫາກຕ້ອງການຢືນຢັນຂໍ້ມູນ, ກະລຸນາຕິດຕໍ່ພະແນກວິຊາການ DTU ໂທ{" "}
              <a href="tel:02362243775">0236 224 3775</a>, ອີເມວ{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              , ຫ້ອງການຄະນະ ຫຼື ອາຈານທີ່ປຶກສາການຮຽນ.{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                ລາຍຊື່ຕິດຕໍ່ທາງການຂອງ DTU ↗
              </a>
            </p>
          ) : contactLocale === "ko" ? (
            <p>
              확인이 필요하시면 DTU 교무처(전화:{" "}
              <a href="tel:02362243775">0236 224 3775</a>, 이메일:{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              ), 소속 학부 사무실 또는 지도교수(학업 상담 교수)에게 문의해 주세요.{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                DTU 공식 연락처 안내 ↗
              </a>
            </p>
          ) : contactLocale === "zh" ? (
            <p>
              如需进一步确认，请联系维新大学教务处（电话：{" "}
              <a href="tel:02362243775">0236 224 3775</a>，邮箱：{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              ）、所属学院办公室或学业导师。{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                DTU 官方通讯录 ↗
              </a>
            </p>
          ) : contactLocale === "hi" ? (
            <p>
              पुष्टि के लिए DTU शैक्षणिक कार्यालय (फ़ोन:{" "}
              <a href="tel:02362243775">0236 224 3775</a>, ईमेल:{" "}
              <a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a>
              ), अपने संकाय कार्यालय या शैक्षणिक सलाहकार से संपर्क करें।{" "}
              <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noreferrer">
                DTU आधिकारिक संपर्क निर्देशिका ↗
              </a>
            </p>
          ) : department ? (
            <p>
              Để xác nhận, bạn có thể liên hệ{" "}
              <a href={department.url} target="_blank" rel="noreferrer">
                {department.name}
              </a>
              : <a href={`tel:${department.tel}`}>{department.phone}</a> hoặc cố vấn học tập.
            </p>
          ) : (
            <>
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
            </>
          )}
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
