// Mục đích file: Hiển thị danh sách và thao tác xử lý phản hồi trong khu vực quản trị.
"use client";
import { useState, type FormEvent } from "react";
import { api, useResource, dateText } from "@/lib/api-client";
import { qualityAxes, qualityStages } from "@/lib/chat-quality";
import { routes } from "@/lib/routes";
import type { Citation, FeedbackRecord } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { ResourceState, Status } from "@/components/live-shared";
import { Button, ButtonLink, Card, EmptyState, Heading, IconTile, Select } from "@/components/ui";
import { RevisionPreview } from "@/features/documents/components/revision-preview";

export function FeedbackReview() {
  // Lấy phản hồi, lọc theo trạng thái và chọn mục đầu tiên nếu chưa chọn cụ thể.
  const r = useResource<FeedbackRecord[]>("admin/feedback"),
    { notify, showModal } = useApp();
  const [status, setStatus] = useState("pending"),
    [selected, setSelected] = useState(""),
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
    const scores = Object.fromEntries(Object.keys(qualityAxes).flatMap(key => {
      const score = data.get(key);
      return score ? [[key, score]] : [];
    }));
    const failureStage = data.get("failureStage") || undefined;
    try {
      await api(`admin/feedback/${current.id}`, {
        method: "POST",
        body: JSON.stringify({
          resolution: data.get("resolution"),
          review: Object.keys(scores).length || failureStage ? { scores, failureStage } : undefined,
        }),
      });
      await r.refresh();
      notify("Đã lưu kết quả xử lý phản hồi.");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Phản hồi từ sinh viên"
        description="Kiểm tra câu trả lời, nguồn trích dẫn và ghi lại kết quả xử lý."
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
              {current.quality_trace && <details>
                <summary>Nhật ký xử lý AI</summary>
                {current.quality_trace.routing && <p>Định tuyến {current.quality_trace.routing.mode} · {current.quality_trace.routing.tool ?? "dự phòng"} · {current.quality_trace.routing.recentTurns} lượt ngữ cảnh</p>}
                {current.quality_trace.suspectedStage && <p>Khâu cần kiểm tra {qualityStages[current.quality_trace.suspectedStage]}</p>}
                {current.quality_trace.correction && <p>Kiểm tra lại nguồn · {
                  { recovered: "đã phục hồi", no_new_source: "chưa có nguồn mới", unresolved: "chưa xác minh được", deadline: "hết ngân sách thời gian" }[current.quality_trace.correction]
                }</p>}
                <ul>{current.quality_trace.spans.map((span, index) => <li key={index}>
                  {span.step} · {Math.round(span.ms)} ms {span.failed ? "· " + (span.error || "lỗi") : ""}
                </li>)}</ul>
              </details>}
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
                    <span>Kết quả kiểm tra / hướng xử lý</span>
                    <textarea
                      className="input"
                      name="resolution"
                      rows={5}
                      minLength={5}
                      maxLength={2000}
                      required
                    />
                  </label>
                  {current.message_id && <>
                    <fieldset className="stack">
                      <legend>Đánh giá theo tiêu chí</legend>
                      {Object.entries(qualityAxes).map(([key, label]) =>
                        <label className="field" key={key}><span>{label}</span><Select name={key}>
                          <option value="">Chưa đánh giá</option><option value="pass">Đạt</option><option value="fail">Chưa đạt</option>
                        </Select></label>)}
                    </fieldset>
                    <label className="field"><span>Khâu phát sinh lỗi đã xác định</span><Select name="failureStage">
                      <option value="">Chưa xác định</option>
                      {Object.entries(qualityStages).map(([key,label])=><option key={key} value={key}>{label}</option>)}
                    </Select></label>
                  </>}
                  <Button type="submit" disabled={busy}>
                    {busy ? "Đang lưu…" : "Lưu và đánh dấu đã xử lý"}
                  </Button>
                </form>
              ) : (
                <>
                  <p className="resolution">{current.resolution}</p>
                  {current.question && current.review_json && <ButtonLink href={routes.faqEditor + "?feedback=" + encodeURIComponent(current.id)}>
                    Biên soạn ví dụ đã kiểm tra
                  </ButtonLink>}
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
