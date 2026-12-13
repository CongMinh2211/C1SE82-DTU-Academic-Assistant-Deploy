// Mục đích file: Hiển thị danh sách và thao tác xử lý phản hồi trong khu vực quản trị.
"use client";
import { useState, type FormEvent } from "react";
import { api, useResource, dateText } from "@/lib/api-client";
import type { Citation, FeedbackRecord } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { ResourceState, Status } from "@/components/live-shared";
import { Button, Card, EmptyState, Heading, IconTile } from "@/components/ui";
import { RevisionPreview } from "@/features/documents/components/revision-preview";

export function FeedbackReview() {
  // Lấy phản hồi, lọc theo trạng thái và chọn mục đầu tiên nếu chưa chọn cụ thể.
  const [status, setStatus] = useState("pending");
  const r = useResource<FeedbackRecord[]>("admin/feedback", status === "resolved" ? 5000 : 0),
    { notify, showModal } = useApp();
  const [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false);
  const filtered = r.data?.filter((f) => f.status === status) || [];
  const current = filtered.find((f) => f.id === selected) || filtered[0];
  // Dữ liệu nguồn được lưu dạng JSON; dữ liệu không đọc được trả về danh sách rỗng.
  const citations: Citation[] = (() => {
    try {
      return JSON.parse(current?.answer_citations || "[]");
    } catch {
      return [];
    }
  })();
  async function resolve(e: FormEvent<HTMLFormElement>) {
    // Ghi kết quả xử lý của phản hồi đang chọn rồi làm mới danh sách.
    e.preventDefault();
    if (!current || busy) return;
    setBusy(true);
    const data = new FormData(e.currentTarget);
    try {
      await api(`admin/feedback/${current.id}`, {
        method: "POST",
        body: JSON.stringify({ resolution: data.get("resolution") }),
      });
      await r.refresh();
      setSelected(current.id);
      setStatus("resolved");
      notify("Đã lưu câu trả lời góp ý.");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Trả lời góp ý"
        description="Khi bạn lưu câu trả lời, hệ thống gửi email báo đã phản hồi nếu người gửi đã bật thông báo."
      />
      <div className="tabs">
        <button
          aria-pressed={status === "pending"}
          onClick={() => setStatus("pending")}
        >
          Chờ xử lý ({r.data?.filter((f) => f.status === "pending").length || 0}
          )
        </button>
        <button
          aria-pressed={status === "resolved"}
          onClick={() => setStatus("resolved")}
        >
          Đã xử lý ({r.data?.filter((f) => f.status === "resolved").length || 0}
          )
        </button>
      </div>
      <ResourceState {...r} retry={r.refresh} />
      <div className="equal-columns">
        <Card>
          <h2>Danh sách phản hồi</h2>
          {filtered.map((f) => (
            <button
              className={`record ${current?.id === f.id ? "selected-record" : ""}`}
              key={f.id}
              onClick={() => setSelected(f.id)}
            >
              <IconTile name="heart" />
              <span className="record-copy">
                <strong>{f.content.slice(0, 110)}</strong>
                <small>
                  {f.rating}/5 • {f.user_name} • {dateText(f.created_at)}
                </small>
              </span>
            </button>
          ))}
          {filtered.length === 0 && (
            <EmptyState>Không có phản hồi trong trạng thái này.</EmptyState>
          )}
        </Card>
        <Card>
          <h2>Chi tiết phản hồi</h2>
          {current ? (
            <>
              <Status value={current.status} />
              <p>{current.content}</p>
              {current.expected_answer && <div>
                <h3>Câu trả lời sinh viên mong muốn</h3>
                <p className="answer-text">{current.expected_answer}</p>
              </div>}
              {current.question && (
                <blockquote className="source-quote">
                  Câu hỏi: {current.question}
                </blockquote>
              )}
              {current.answer_content && (
                <details className="feedback-answer">
                  <summary>Câu trả lời đã nhận</summary>
                  <p className="answer-text">{current.answer_content}</p>
                  {citations.map((c) => (
                    <div className="feedback-source" key={c.id}>
                      <strong>
                        [{c.id}] {c.title}
                      </strong>
                      <p className="muted">{c.scope}</p>
                      {c.documentId === "web" &&
                      c.url?.startsWith("https://") ? (
                        <a
                          className="btn btn-outline"
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Mở website nguồn
                        </a>
                      ) : c.documentId !== "web" ? (
                        <Button
                          variant="outline"
                          onClick={() =>
                            showModal(
                              "Nguồn của câu trả lời",
                              <RevisionPreview revisionId={c.revisionId} />,
                            )
                          }
                        >
                          Đối chiếu nguồn
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </details>
              )}
              <p>
                {current.rating}/5 sao • {current.category}
              </p>
              {current.status === "pending" ? (
                <form key={current.id} className="stack" onSubmit={resolve}>
                  <label className="field">
                    <span>Nội dung trả lời</span>
                    <textarea
                      className="input"
                      name="resolution"
                      rows={5}
                      minLength={5}
                      maxLength={2000}
                      required
                    />
                  </label>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Đang lưu…" : "Lưu câu trả lời"}
                  </Button>
                </form>
              ) : (
                <>
                  <p className="resolution">{current.resolution}</p>
                  <small className="muted" role="status">{
                    current.email_status
                      ? {
                          queued: "Email đang chờ gửi.",
                          sending: "Đang gửi email.",
                          sent: "Đã gửi email thông báo.",
                          failed: "Gửi email thất bại.",
                          cancelled: "Thông báo email đã hủy.",
                        }[current.email_status]
                      : "Không có email thông báo cho lượt này."
                  }</small>
                </>
              )}
            </>
          ) : (
            <EmptyState>Chọn một phản hồi để xem nội dung.</EmptyState>
          )}
        </Card>
      </div>
    </>
  );
}
