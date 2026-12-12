// Mục đích file: Hiển thị lịch sử hội thoại, tìm kiếm và các thao tác quản lý lịch sử.
"use client";
import { studentPageText } from "@/lib/student-page-text";
import { ConversationDialog } from "@/features/conversations/components/conversation-dialog";
import Link from "next/link";
import { useEffect, useState } from "react";
import { routes } from "@/lib/routes";
import { api, useResource, dateText } from "@/lib/api-client";
import type { Conversation, RecentConversationSummary } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { ResourceState } from "@/components/live-shared";
import { ConfirmAdminAction } from "@/components/admin-controls";
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Heading,
  IconTile,
  Pagination,
  SearchInput,
} from "@/components/ui";

type HistoryPage = {
  items: Conversation[];
  total: number;
  page: number;
  size: number;
};

const summaryLabels = {
  vi: ["Tóm tắt 5 cuộc gần nhất", "Chưa có câu trả lời để tóm tắt.", "Chưa có cuộc trò chuyện nào."],
  en: ["Summarize 5 recent conversations", "No answer to summarize yet.", "There are no conversations yet."],
  hi: ["पिछली 5 बातचीत का सारांश", "सारांश के लिए अभी कोई उत्तर नहीं है।", "अभी कोई बातचीत नहीं है।"],
} as const;

export function StudentHistory() {
  const { showModal, closeModal, notify, language } = useApp();
  const t = (text: string) => studentPageText(language, text);
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [trash, setTrash] = useState(false),
    [page, setPage] = useState(1),
    [summarizing, setSummarizing] = useState(false),
    [restoring, setRestoring] = useState("");
  const [summaryTitle, noAnswer, noConversations] = summaryLabels[language];
  useEffect(() => {
    // Chờ người dùng ngừng gõ 250 ms trước khi tìm kiếm; tìm mới quay lại trang đầu.
    const timer = setTimeout(() => {
      setQuery(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  // Tải lịch sử hoặc thùng rác theo bộ lọc và trang đang chọn.
  const resource = useResource<HistoryPage>(
    `conversations?view=history&trash=${trash ? 1 : 0}&q=${encodeURIComponent(query)}&page=${page}`,
  );
  async function showRecentSummaries() {
    if (summarizing) return;
    setSummarizing(true);
    try {
      const items = await api<RecentConversationSummary[]>("conversations/recent-summaries");
      showModal(summaryTitle, items.length ? (
        <ol>
          {items.map(item => (
            <li key={item.id}>
              <Link href={`${routes.chat}?c=${encodeURIComponent(item.id)}`} onClick={closeModal}>
                <strong>{item.title}</strong>
              </Link> <small>{dateText(item.updated_at)}</small>
              {(item.summary ?? noAnswer).split("\n\n").map((part, i) => <p key={i}>{part}</p>)}
            </li>
          ))}
        </ol>
      ) : <EmptyState>{noConversations}</EmptyState>);
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setSummarizing(false);
    }
  }
  async function restore(c: Conversation) {
    // Không gửi nhiều yêu cầu khôi phục cùng lúc; sau khi lưu thì tải lại danh sách.
    if (restoring) return;
    setRestoring(c.id);
    try {
      await api(`conversations/${c.id}`, {
        method: "PATCH",
        body: JSON.stringify({ restore: true }),
      });
      await resource.refresh();
      notify(t("Đã khôi phục hội thoại."));
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setRestoring("");
    }
  }
  function permanentlyDelete(c: Conversation) {
    if (restoring) return;
    showModal(
      t("Xóa vĩnh viễn hội thoại?"),
      <ConfirmAdminAction
        language={language}
        confirmLabel={t("Xóa vĩnh viễn")}
        onConfirm={async () => {
          await api(`conversations/${encodeURIComponent(c.id)}/permanent`, {
            method: "DELETE",
          });
          await resource.refresh();
          notify(t("Đã xóa vĩnh viễn hội thoại."));
        }}
      >
        <p>
          {language === "en" ? <>Conversation <strong>{c.title}</strong>, its messages and saved sources will be permanently deleted. This cannot be undone.</> : language === "hi" ? <>बातचीत <strong>{c.title}</strong>, उसके संदेश और सहेजे गए स्रोत हमेशा के लिए हटा दिए जाएँगे। इसे वापस नहीं लाया जा सकता।</> : <>Hội thoại <strong>{c.title}</strong> cùng các tin nhắn và nguồn đã lưu sẽ bị xóa. Bạn không thể khôi phục sau khi xác nhận.</>}
        </p>
      </ConfirmAdminAction>,
    );
  }
  return (
    <>
      <Heading
        title={t("Lịch sử hỏi đáp")}
        description={t("Mọi cuộc trò chuyện, sẵn sàng khi bạn cần quay lại.")}
        action={
          <ButtonLink variant="primary" href={routes.chat}>
            ＋ {t("Hội thoại mới")}
          </ButtonLink>
        }
      />
      <Card className="history-card">
        <div className="history-toolbar">
          <div className="segmented-control" aria-label={t("Chế độ xem lịch sử")}>
            {[false, true].map((value) => (
              <button
                type="button"
                key={String(value)}
                aria-pressed={trash === value}
                onClick={() => {
                  setTrash(value);
                  setPage(1);
                }}
              >
                {value ? t("Thùng rác") : t("Hội thoại")}
              </button>
            ))}
          </div>
          <SearchInput
            placeholder={t("Tìm tên hoặc nội dung…")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {!trash && <Button variant="outline" disabled={summarizing} onClick={() => void showRecentSummaries()}>
            {summaryTitle}
          </Button>}
        </div>
        {trash && (
          <p className="history-hint">
            {language === "en" ? "Conversations are kept in the trash for 30 days, then permanently deleted. You can also delete them now." : language === "hi" ? "बातचीत कचरा पेटी में 30 दिन रखी जाती है, फिर हमेशा के लिए हटा दी जाती है। आप इसे अभी भी हटा सकते हैं।" : "Hội thoại được giữ trong 30 ngày kể từ khi chuyển vào thùng rác, sau đó tự động xóa vĩnh viễn. Bạn cũng có thể xóa ngay."}
          </p>
        )}
        <ResourceState {...resource} retry={resource.refresh} language={language} />
        {resource.data?.items.map((c) => (
          <div className="record history-record" key={c.id}>
            <IconTile name={trash ? "clock" : "chat"} />
            {trash ? (
              <div className="record-copy">
                <strong>{c.title}</strong>
                <small>{t("Đã chuyển vào thùng rác")} {dateText(c.deleted_at!)}</small>
              </div>
            ) : (
              <Link className="record-copy" href={`${routes.chat}?c=${c.id}`}>
                <strong>{c.title}</strong>
                <small>{t("Cập nhật")} {dateText(c.updated_at)}</small>
              </Link>
            )}
            <div className="record-actions">
              {trash ? (
                <>
                  <Button
                    variant="outline"
                    disabled={!!restoring}
                    onClick={() => void restore(c)}
                  >
                    {restoring === c.id ? t("Đang khôi phục…") : t("Khôi phục")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!!restoring}
                    onClick={() => void permanentlyDelete(c)}
                  >
                    {t("Xóa vĩnh viễn")}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="outline"
                    aria-label={`${t("Đổi tên")}: ${c.title}`}
                    onClick={() =>
                      showModal(
                        t("Đổi tên hội thoại"),
                        <ConversationDialog
                          conversation={c}
                          mode="rename"
                          done={resource.refresh}
                        />,
                      )
                    }
                  >
                    {t("Đổi tên")}
                  </Button>
                  <Button
                    variant="outline"
                    className="history-delete-button"
                    aria-label={`${t("Chuyển vào thùng rác")}: ${c.title}`}
                    onClick={() =>
                      showModal(
                        t("Chuyển hội thoại vào thùng rác?"),
                        <ConversationDialog
                          conversation={c}
                          mode="trash"
                          done={resource.refresh}
                        />,
                      )
                    }
                  >
                    {t("Xóa")}
                  </Button>
                </>
              )}
            </div>
          </div>
        ))}
        {!resource.loading && !resource.error && resource.data?.total === 0 && (
          <EmptyState
            title={
              query
                ? t("Không tìm thấy hội thoại")
                : trash
                  ? t("Thùng rác đang trống")
                  : t("Chưa có cuộc trò chuyện nào")
            }
          >
            {query
              ? t("Thử từ khóa khác hoặc kiểm tra mục thùng rác.")
              : trash
                ? t("Hội thoại bạn xóa sẽ xuất hiện ở đây.")
                : t("Bắt đầu một câu hỏi, trợ lý sẽ lưu lại để bạn tiếp tục sau.")}
            {!trash && !query && (
              <ButtonLink variant="primary" href={routes.chat}>
                {t("Hỏi trợ lý")}
              </ButtonLink>
            )}
          </EmptyState>
        )}
        {!!resource.data?.total && (
          <Pagination
            language={language}
            page={resource.data.page}
            onPage={setPage}
            canNext={resource.data.page * 10 < resource.data.total}
            label={`${resource.data.total} ${t("Hội thoại")}`}
          />
        )}
      </Card>
    </>
  );
}
