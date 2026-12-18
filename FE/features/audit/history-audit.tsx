// Mục đích file: Hiển thị nhật ký hoạt động quản trị để theo dõi thay đổi đã thực hiện.
"use client";
import { useEffect, useRef, useState } from "react";
import { api, useResource, dateText } from "@/lib/api-client";
import type { Citation } from "@/lib/contracts";
import type { FailureCauseCode, FailureDiagnosis } from "@/lib/chat-quality";
import { diagnosticLabel, type AnswerDiagnostic } from "@/lib/answer-diagnostic";
import { routes } from "@/lib/routes";
import { AdminPagination, ConfirmAdminAction } from "@/components/admin-controls";
import { useApp } from "@/components/app-provider";
import { ResourceState, Status } from "@/components/live-shared";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Heading,
  SearchInput,
  Select,
} from "@/components/ui";

type StageSummary = {
  searchMs: number;
  aiMs: number;
  verifyMs: number;
  suspectedStage?: string;
  retrievalOutcome?: string;
  matchedDocs?: number;
  inputTokens?: number;
  outputTokens?: number;
};

type Trace = {
  id: string;
  question: string;
  status: string;
  model: string;
  latency_ms: number;
  reason: string;
  diagnostic?: AnswerDiagnostic;
  stageSummary?: StageSummary;
  failureDiagnosis?: FailureDiagnosis;
  created_at: string;
};

function failureCauseTone(cause: FailureCauseCode) {
  if (cause === "model_call_error") return "red" as const;
  if (cause === "sufficient_sources_wrong_draft") return "blue" as const;
  return "amber" as const;
}

function formatPages(pages: number[]) {
  return pages.length ? `trang ${pages.join(", ")}` : "chưa rõ trang";
}

function TraceStatusBadge({ trace }: { trace: Trace }) {
  if (trace.diagnostic) {
    return (
      <Badge tone={trace.status === "error" ? "red" : "amber"}>
        {diagnosticLabel(trace.diagnostic.kind)}
      </Badge>
    );
  }
  if (trace.status === "error") return <Badge tone="red">Lỗi hệ thống</Badge>;
  if (["insufficient", "clarification"].includes(trace.status)) {
    return <Badge tone="amber">Không có nguồn</Badge>;
  }
  return <Status value={trace.status} />;
}

type AuditEvent = {
  id: string;
  action: string;
  actor_name: string | null;
  entity_id: string;
  detail: string;
  created_at: string;
};

const auditLabels: Record<string, string> = {
  "document.uploaded": "Thêm tài liệu",
  "document.updated": "Cập nhật tài liệu",
  "document.published": "Xuất bản tài liệu",
  "document.archived": "Gỡ nguồn khỏi kho tra cứu",
  "document.revision_created": "Thêm phiên bản tài liệu",
  "document.reindex_queued": "Yêu cầu lập chỉ mục lại",
  "knowledge.indexed": "Hoàn tất lập chỉ mục",
  "revision.published": "Xuất bản phiên bản",
  "revision.created": "Thêm phiên bản",
  "faq.saved": "Lưu câu hỏi thường gặp",
  "faq.draft": "Lưu bản nháp FAQ",
  "faq.published": "Xuất bản FAQ",
  "faq.unpublished": "Gỡ xuất bản FAQ",
  "faq.auto_invalidated": "Tự động chuyển FAQ sang cần rà soát",
  "faq.review_20261027": "Cập nhật FAQ theo review",
  "faq.deleted": "Xóa FAQ",
  "feedback.resolved": "Xử lý phản hồi",
  "profile.updated": "Cập nhật hồ sơ",
  "conversation.trashed": "Chuyển cuộc trò chuyện vào thùng rác",
  "conversation.restored": "Khôi phục cuộc trò chuyện",
  "conversation.renamed": "Đổi tên cuộc trò chuyện",
  "question.answer_viewed": "Xem câu trả lời của sinh viên",
  "question.source_viewed": "Xem tài liệu nguồn của câu trả lời",
  "question.updated": "Chỉnh sửa lịch sử hỏi đáp",
  "question.deleted": "Xóa mục lịch sử hỏi đáp",
  "user.updated": "Cập nhật tài khoản",
  "user.deleted": "Xóa tài khoản",
};

function TraceDetailModal({
  trace: t,
  onEdit,
}: {
  trace: Trace;
  onEdit: (trace: Trace) => void;
}) {
  const { closeModal } = useApp();
  const [answer, setAnswer] = useState<{
    answer: string;
    citations: Citation[];
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setBusy(true);
      setError("");
      try {
        const result = await api<{ answer: string; citations: Citation[] }>(
          `admin/audit/${encodeURIComponent(t.id)}/answer`,
          { method: "POST" },
        );
        if (active) setAnswer(result);
      } catch (e) {
        if (active) setError((e as Error).message || "Không thể tải câu trả lời.");
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [t.id]);

  return (
    <div className="audit-modal-stack">
      <div className="audit-detail-block">
        <span className="audit-detail-label">Câu hỏi</span>
        <p className="audit-detail-question">{t.question}</p>
        <small className="table-subtitle">Mã truy vết: {t.id}</small>
      </div>

      <div className="audit-meta-grid">
        <div>
          <span className="audit-detail-label">Kết quả</span>
          <div>
            <TraceStatusBadge trace={t} />
          </div>
        </div>
        <div>
          <span className="audit-detail-label">Thời điểm</span>
          <p>{dateText(t.created_at)}</p>
        </div>
        <div>
          <span className="audit-detail-label">Thời gian xử lý</span>
          <p>
            {t.latency_ms == null
              ? "—"
              : `${(t.latency_ms / 1000).toFixed(1)} giây`}
          </p>
        </div>
        <div>
          <span className="audit-detail-label">Model</span>
          <p>{t.model || "—"}</p>
        </div>
      </div>

      {t.stageSummary && (
        <div className="audit-detail-block">
          <span className="audit-detail-label">Thống kê xử lý</span>
          <p>
            Tìm nguồn: {(t.stageSummary.searchMs / 1000).toFixed(2)}s · Gọi AI:{" "}
            {(t.stageSummary.aiMs / 1000).toFixed(2)}s · Kiểm chứng:{" "}
            {(t.stageSummary.verifyMs / 1000).toFixed(2)}s
            {t.stageSummary.inputTokens || t.stageSummary.outputTokens
              ? ` · Token: ${t.stageSummary.inputTokens ?? 0}/${t.stageSummary.outputTokens ?? 0}`
              : ""}
          </p>
          {t.stageSummary.suspectedStage && (
            <p>Bước nghi lỗi: {t.stageSummary.suspectedStage}</p>
          )}
        </div>
      )}

      <div className="audit-detail-block">
        <span className="audit-detail-label">Câu trả lời</span>
        {busy ? (
          <p className="table-subtitle">Đang tải câu trả lời…</p>
        ) : error ? (
          <p role="alert" className="form-error">
            {error}
          </p>
        ) : (
          <>
            <p className="audit-answer-text">
              {answer?.answer || "Chưa có nội dung."}
            </p>
            {answer && answer.citations.length > 0 && (
              <section aria-label="Nguồn tham khảo" className="audit-citations">
                <strong>Nguồn tham khảo ({answer.citations.length})</strong>
                {answer.citations.map((source) => (
                  <details key={source.id} className="trace-detail">
                    <summary>
                      [{source.id}] {source.title} · trang {source.page}
                    </summary>
                    <p>{source.quote}</p>
                    <p>Phạm vi: {source.scope || "Chưa ghi nhận"}</p>
                    {source.documentId !== "web" && (
                      <a
                        href={`/api/app/admin/audit/${encodeURIComponent(t.id)}/source/${encodeURIComponent(source.id)}#page=${source.page}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Mở tài liệu gốc ↗
                      </a>
                    )}
                    {source.url?.startsWith("https://") && (
                      <p>
                        <a href={source.url} target="_blank" rel="noreferrer">
                          Mở website nguồn ↗
                        </a>
                      </p>
                    )}
                  </details>
                ))}
              </section>
            )}
          </>
        )}
      </div>

      {t.failureDiagnosis && (
        <section
          aria-label="Vì sao câu này thất bại?"
          className="audit-detail-block"
        >
          <strong>Vì sao câu này thất bại?</strong>
          <p>
            Nguyên nhân:{" "}
            <Badge tone={failureCauseTone(t.failureDiagnosis.cause)}>
              {t.failureDiagnosis.label}
            </Badge>
          </p>
          <p>{t.failureDiagnosis.summary}</p>
          <p>
            Tài liệu đã truy xuất:{" "}
            {t.failureDiagnosis.retrievedDocuments.length
              ? t.failureDiagnosis.retrievedDocuments
                  .map((doc) => `${doc.title} (${formatPages(doc.pages)})`)
                  .join("; ")
              : "Không có tài liệu phù hợp."}
          </p>
          <p>
            Trang đã đọc:{" "}
            {t.failureDiagnosis.fetchedPages.length
              ? t.failureDiagnosis.fetchedPages
                  .map(
                    (entry) => `${entry.title}: ${formatPages(entry.pages)}`,
                  )
                  .join("; ")
              : "Chưa đọc trang nào."}
          </p>
          <p>
            Thời gian từng chặng: Tìm nguồn{" "}
            {(t.failureDiagnosis.stageTimings.searchMs / 1000).toFixed(2)}s
            {" · "}Gọi AI{" "}
            {(t.failureDiagnosis.stageTimings.aiMs / 1000).toFixed(2)}s
            {" · "}Kiểm chứng{" "}
            {(t.failureDiagnosis.stageTimings.verifyMs / 1000).toFixed(2)}s
            {" · "}Tổng{" "}
            {(t.failureDiagnosis.stageTimings.totalMs / 1000).toFixed(2)}s
          </p>
          {t.failureDiagnosis.stageTimings.steps.length > 0 && (
            <details className="trace-detail">
              <summary>
                Chi tiết từng bước ({t.failureDiagnosis.stageTimings.steps.length})
              </summary>
              <ul>
                {t.failureDiagnosis.stageTimings.steps.map((step, index) => (
                  <li key={`${step.stage}-${step.step}-${index}`}>
                    {step.stage} / {step.step}: {Math.round(step.ms)} ms
                    {step.failed
                      ? ` (lỗi${step.error ? `: ${step.error}` : ""})`
                      : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {(t.diagnostic?.scope || t.diagnostic?.missing) && (
        <div className="audit-detail-block">
          {t.diagnostic?.scope && <p>Phạm vi tra cứu · {t.diagnostic.scope}</p>}
          {t.diagnostic?.missing && <p>{t.diagnostic.missing}</p>}
          {(t.diagnostic?.kind === "source_missing" ||
            (t.diagnostic?.missing &&
              ["not_listed", "partial"].includes(t.diagnostic.kind) &&
              t.reason?.startsWith("exam_schedule_scoped"))) && (
            <a href={routes.addSource}>Thêm nguồn</a>
          )}
          {t.diagnostic?.kind === "lookup_failed" && (
            <p>
              <a href={routes.indexing}>Kiểm tra xử lý tài liệu</a>
            </p>
          )}
        </div>
      )}

      <details className="trace-detail">
        <summary>Mã xử lý kỹ thuật</summary>
        <pre>{t.reason || "Chưa có thông tin bổ sung."}</pre>
      </details>

      <div className="form-actions row">
        <Button variant="outline" onClick={() => onEdit(t)}>
          Chỉnh sửa
        </Button>
        <Button onClick={closeModal}>Đóng</Button>
      </div>
    </div>
  );
}

function TraceEditModal({
  trace,
  onSaved,
}: {
  trace: Trace;
  onSaved: () => void;
}) {
  const { closeModal } = useApp();
  const [question, setQuestion] = useState(trace.question);
  const [status, setStatus] = useState(
    ["answered", "insufficient", "clarification", "conversation", "error"].includes(
      trace.status,
    )
      ? trace.status
      : "insufficient",
  );
  const [answer, setAnswer] = useState("");
  const [answerLoaded, setAnswerLoaded] = useState(false);
  const [loadingAnswer, setLoadingAnswer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingAnswer(true);
      try {
        const result = await api<{ answer: string }>(
          `admin/audit/${encodeURIComponent(trace.id)}/answer`,
          { method: "POST" },
        );
        if (active) {
          setAnswer(result.answer || "");
          setAnswerLoaded(true);
        }
      } catch {
        if (active) setAnswerLoaded(false);
      } finally {
        if (active) setLoadingAnswer(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [trace.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) {
      setError("Câu hỏi không được để trống.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api(`admin/audit/${encodeURIComponent(trace.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          question: trimmedQuestion,
          status,
          ...(answerLoaded ? { answer: answer.trim() } : {}),
        }),
      });
      onSaved();
      closeModal();
    } catch (err) {
      setError((err as Error).message || "Không thể lưu thay đổi.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="audit-modal-stack" onSubmit={(e) => void save(e)}>
      <label className="field">
        <span>Câu hỏi</span>
        <textarea
          className="input"
          rows={3}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          required
        />
      </label>

      <label className="field">
        <span>Kết quả</span>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="answered">Có nguồn</option>
          <option value="insufficient">Không có nguồn</option>
          <option value="clarification">Không có nguồn (cần rõ hơn)</option>
          <option value="conversation">Trò chuyện / hỗ trợ</option>
          <option value="error">Lỗi hệ thống</option>
        </Select>
      </label>

      <label className="field">
        <span>Câu trả lời</span>
        {loadingAnswer ? (
          <p className="table-subtitle">Đang tải câu trả lời hiện tại…</p>
        ) : (
          <textarea
            className="input"
            rows={6}
            value={answer}
            onChange={(e) => {
              setAnswer(e.target.value);
              setAnswerLoaded(true);
            }}
            placeholder="Nội dung câu trả lời lưu trong lịch sử…"
          />
        )}
      </label>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-actions row">
        <Button type="submit" disabled={saving || loadingAnswer}>
          {saving ? "Đang lưu…" : "Lưu thay đổi"}
        </Button>
        <Button variant="outline" disabled={saving} onClick={closeModal}>
          Hủy
        </Button>
      </div>
    </form>
  );
}

export function HistoryAudit() {
  const { showModal, notify } = useApp();
  const [view, setView] = useState("questions"),
    [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [diagnostic, setDiagnostic] = useState(""),
    [page, setPage] = useState(1);
  const [openMenu, setOpenMenu] = useState<{
    trace: Trace;
    top: number;
    left: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Chờ người dùng ngừng gõ 300 ms trước khi đổi bộ lọc để tránh gọi API mỗi ký tự.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (menuRef.current?.contains(target)) return;
      if (target?.closest("[data-row-menu-trigger]")) return;
      setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    const onScrollOrResize = () => setOpenMenu(null);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [openMenu]);

  // Máy chủ phân trang theo loại nhật ký, từ khóa và trạng thái được chọn.
  const r = useResource<{
    events: AuditEvent[];
    traces: Trace[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `admin/audit?view=${view}&page=${page}&q=${encodeURIComponent(query)}&status=${status}&diagnostic=${diagnostic}`,
  );

  function openEditModal(trace: Trace) {
    setOpenMenu(null);
    showModal(
      "Chỉnh sửa lịch sử hỏi đáp",
      <TraceEditModal
        trace={trace}
        onSaved={() => {
          notify("Đã cập nhật mục lịch sử hỏi đáp.");
          r.refresh();
        }}
      />,
    );
  }

  function openDetailModal(trace: Trace) {
    setOpenMenu(null);
    showModal(
      "Chi tiết lịch sử hỏi đáp",
      <TraceDetailModal trace={trace} onEdit={openEditModal} />,
    );
  }

  function openDeleteModal(trace: Trace) {
    setOpenMenu(null);
    showModal(
      "Xóa mục lịch sử hỏi đáp",
      <ConfirmAdminAction
        confirmLabel="Xóa mục này"
        onConfirm={async () => {
          await api(`admin/audit/${encodeURIComponent(trace.id)}`, {
            method: "DELETE",
          });
          notify("Đã xóa mục lịch sử hỏi đáp.");
          r.refresh();
        }}
      >
        <p>
          Bạn có chắc muốn xóa mục hỏi đáp này khỏi lịch sử quản trị không?
        </p>
        <p className="audit-delete-preview">
          <strong>{trace.question}</strong>
        </p>
      </ConfirmAdminAction>,
    );
  }

  function toggleRowMenu(
    trace: Trace,
    event: React.MouseEvent<HTMLButtonElement>,
  ) {
    if (openMenu?.trace.id === trace.id) {
      setOpenMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 180;
    const menuHeight = 140;
    const openUpward = rect.bottom + menuHeight > window.innerHeight - 16;
    const top = openUpward
      ? Math.max(12, rect.top - menuHeight - 6)
      : rect.bottom + 6;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12),
    );
    setOpenMenu({ trace, top, left });
  }

  return (
    <>
      <Heading
        title="Lịch sử & nhật ký hoạt động"
        description="Tìm lại câu hỏi và truy vết những thay đổi trong hệ thống."
      />
      <div className="tabs">
        {[
          ["questions", "Lịch sử hỏi đáp"],
          ["events", "Nhật ký hoạt động"],
        ].map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={view === id}
            onClick={() => {
              setView(id);
              setSearch("");
              setQuery("");
              setStatus("");
              setDiagnostic("");
              setPage(1);
              setOpenMenu(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Card>
        <div className="filter-row">
          <SearchInput
            placeholder={
              view === "questions"
                ? "Tìm câu hỏi hoặc mã truy vết…"
                : "Tìm hoạt động hoặc mã sự kiện…"
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {view === "questions" && (
            <Select
              aria-label="Kết quả hỏi đáp"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả kết quả</option>
              <option value="answered">Có nguồn</option>
              <option value="insufficient">Không có nguồn</option>
              <option value="clarification">Không có nguồn (cần rõ hơn)</option>
              <option value="conversation">Trò chuyện / hỗ trợ</option>
              <option value="error">Lỗi hệ thống</option>
              <option value="processing">Đang xử lý</option>
            </Select>
          )}
          {view === "questions" && (
            <Select
              aria-label="Lý do xử lý"
              value={diagnostic}
              onChange={(event) => {
                setDiagnostic(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Tất cả lý do</option>
              <option value="source_missing">Không có nguồn</option>
              <option value="ai_unavailable">Lỗi hệ thống</option>
            </Select>
          )}
        </div>
        <ResourceState {...r} retry={r.refresh} />
        <div className="table-scroll">
          <table>
            <thead>
              {view === "questions" ? (
                <tr>
                  <th>Câu hỏi / mã truy vết</th>
                  <th>Kết quả</th>
                  <th>Thời điểm</th>
                  <th>Thời gian xử lý</th>
                  <th className="row-actions-col">Thao tác</th>
                </tr>
              ) : (
                <tr>
                  <th>Hoạt động</th>
                  <th>Thực hiện</th>
                  <th>Thời điểm</th>
                  <th>Đối tượng / chi tiết</th>
                </tr>
              )}
            </thead>
            <tbody>
              {view === "questions"
                ? r.data?.traces.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.question}</strong>
                        <small className="table-subtitle">{t.id}</small>
                      </td>
                      <td>
                        <TraceStatusBadge trace={t} />
                      </td>
                      <td>{dateText(t.created_at)}</td>
                      <td>
                        {t.latency_ms == null
                          ? "—"
                          : `${(t.latency_ms / 1000).toFixed(1)} giây`}
                      </td>
                      <td className="row-actions-cell">
                        <button
                          type="button"
                          className="row-menu-trigger"
                          data-row-menu-trigger="true"
                          aria-label={`Thao tác cho câu hỏi ${t.question}`}
                          aria-haspopup="menu"
                          aria-expanded={openMenu?.trace.id === t.id}
                          onClick={(event) => toggleRowMenu(t, event)}
                        >
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                            aria-hidden="true"
                          >
                            <circle cx="12" cy="5" r="2" />
                            <circle cx="12" cy="12" r="2" />
                            <circle cx="12" cy="19" r="2" />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  ))
                : r.data?.events.map((event) => (
                    <tr key={event.id}>
                      <td>
                        <strong>
                          {auditLabels[event.action] || event.action}
                        </strong>
                      </td>
                      <td>{event.actor_name || "Tiến trình hệ thống"}</td>
                      <td>{dateText(event.created_at)}</td>
                      <td>
                        <small>{event.entity_id || "—"}</small>
                        {event.detail && event.detail !== "{}" && (
                          <details className="trace-detail">
                            <summary>Chi tiết thay đổi</summary>
                            <pre>{event.detail}</pre>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {openMenu && (
          <div
            ref={menuRef}
            className="row-action-menu"
            role="menu"
            style={{ top: openMenu.top, left: openMenu.left }}
          >
            <button
              type="button"
              role="menuitem"
              className="row-action-item"
              onClick={() => openDetailModal(openMenu.trace)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>Xem chi tiết</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="row-action-item"
              onClick={() => openEditModal(openMenu.trace)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              <span>Chỉnh sửa</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="row-action-item danger"
              onClick={() => openDeleteModal(openMenu.trace)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 6h18" />
                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
              <span>Xóa</span>
            </button>
          </div>
        )}
        {!r.loading && r.data?.total === 0 && (
          <EmptyState>Không có kết quả phù hợp với bộ lọc.</EmptyState>
        )}
        <AdminPagination
          total={r.data?.total || 0}
          page={r.data?.page || page}
          pageSize={20}
          onChange={setPage}
        />
      </Card>
    </>
  );
}
