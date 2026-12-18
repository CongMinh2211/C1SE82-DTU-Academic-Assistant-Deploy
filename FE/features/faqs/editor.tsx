// Mục đích file: Biên soạn FAQ, chọn nguồn và gửi yêu cầu lưu hoặc xuất bản.
"use client";
import type { ChunkOption } from "./types";
import { FaqSourcePicker } from "@/features/faqs/components/source-picker";
import { useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, dateText, useResource } from "@/lib/api-client";
import type { DocumentRecord, FaqProposal, FaqRecord, FeedbackRecord } from "@/lib/contracts";
import { routes } from "@/lib/routes";
import { useApp } from "@/components/app-provider";
import { topics, ResourceState } from "@/components/live-shared";

const invalidationReasonLabels: Record<string, string> = {
  revision_changed: "Tài liệu nguồn đã có phiên bản mới",
  source_expired: "Tài liệu nguồn đã hết hiệu lực",
  cohort_mismatch: "Khóa học của FAQ không khớp tài liệu nguồn",
  source_archived: "Tài liệu nguồn đã bị lưu trữ",
};
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Heading,
  Select,
} from "@/components/ui";

export function FaqEditor() {
  // Khi có ID thì tải FAQ hiện tại; đồng thời lấy tài liệu để chọn nguồn.
  const params = useSearchParams(),
    faqId = params.get("id"),
    proposalId = params.get("proposal"),
    feedbackId = params.get("feedback"),
    router = useRouter(),
    { notify, showModal } = useApp();
  const faqs = useResource<FaqRecord[]>(faqId ? "admin/faqs" : null),
    docs = useResource<DocumentRecord[]>("admin/documents");
  const feedback = useResource<FeedbackRecord>(feedbackId ? "admin/feedback/" + encodeURIComponent(feedbackId) : null);
  const proposals = useResource<FaqProposal[]>(proposalId ? "admin/faq-proposals" : null);
  const proposal = proposals.data?.find(item => item.id === proposalId);
  const [revision, setRevision] = useState<string | null>(null),
    [source, setSource] = useState<string | null>(null),
    [sourceSearch, setSourceSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null),
    current = proposal ? { ...proposal, status: "draft", updated_at: "" } : faqs.data?.find((f) => f.id === faqId),
    selectedRevision = revision ?? current?.source_revision ?? "",
    selectedSource = source ?? current?.source_chunk ?? "";
  // Chỉ tải các đoạn nguồn khi đã chọn một phiên bản tài liệu.
  const chunks = useResource<{ chunks: ChunkOption[] }>(
    selectedRevision ? `admin/revision/${selectedRevision}` : null,
  );
  // Nguồn được coi là đang hoạt động khi phiên bản trùng với bản tài liệu đang phục vụ.
  const selectedChunk = chunks.data?.chunks.find(
      (c) => c.id === selectedSource,
    ),
    sourceActive =
      !!selectedSource &&
      !!docs.data?.some((d) => d.active_revision === selectedRevision);
  async function save(e: FormEvent<HTMLFormElement>) {
    // Dựa vào nút gửi để phân biệt lưu bản nháp và yêu cầu xuất bản.
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      submitter = (e.nativeEvent as SubmitEvent)
        .submitter as HTMLButtonElement | null,
      status = submitter?.value === "published" ? "published" : "draft";
    setBusy(true);
    setError("");
    try {
      // Máy chủ kiểm tra lại đoạn nguồn và quyền trước khi lưu hoặc xuất bản.
      await api(proposalId ? `admin/faq-proposals/${proposalId}` : "admin/faqs", {
        method: "POST",
        body: JSON.stringify({
          ...(faqId ? { id: faqId } : {}),
          ...(feedbackId ? { fromFeedback: feedbackId } : {}),
          ...(proposalId ? { action: "publish", aliases: String(f.get("aliases") ?? "").split("\n").map(s => s.trim()).filter(Boolean) } : {}),
          checkedSource: f.get("checkedSource") === "on",
          question: f.get("question"),
          answer: f.get("answer"),
          topic: f.get("topic"),
          sourceChunk: selectedSource || (proposalId ? undefined : null),
          status,
        }),
      });
      notify(
        proposalId || status === "published" ? "Đã xuất bản FAQ." : "Đã lưu bản nháp FAQ.",
      );
      router.push(routes.adminFaq);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function rejectProposal() {
    setBusy(true);
    setError("");
    try {
      await api(`admin/faq-proposals/${proposalId}`, { method: "POST", body: JSON.stringify({ action: "reject" }) });
      notify("Đã từ chối đề xuất.");
      router.push(routes.adminFaq);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function preview() {
    // Xem trước lấy dữ liệu hiện trong form, không tự lưu hoặc xuất bản FAQ.
    if (!formRef.current) return;
    const f = new FormData(formRef.current);
    showModal(
      "Xem trước câu trả lời",
      <div className="stack">
        <Badge tone={sourceActive ? "teal" : "amber"}>
          {sourceActive
            ? "Đã chọn nguồn"
            : "Bản nháp chưa có nguồn đang phục vụ"}
        </Badge>
        <h3>{String(f.get("question") || "Chưa nhập câu hỏi")}</h3>
        <p className="answer-text">
          {String(f.get("answer") || "Chưa nhập nội dung")}
        </p>
        {selectedSource && (
          <>
            <h4>Nguồn đối chiếu</h4>
            <blockquote className="source-quote">
              {selectedChunk?.text || current?.source_quote}
            </blockquote>
            <p className="muted">
              {docs.data?.find((d) => d.active_revision === selectedRevision)
                ?.title || current?.source_title}
            </p>
          </>
        )}
      </div>,
    );
  }
  if (faqId && !faqs.data)
    return <ResourceState {...faqs} retry={faqs.refresh} />;
  if (proposalId && !proposals.data)
    return <ResourceState {...proposals} retry={proposals.refresh} />;
  if (proposalId && !proposal)
    return <EmptyState>Đề xuất không còn chờ duyệt. <ButtonLink href={routes.adminFaq}>Về danh sách FAQ</ButtonLink></EmptyState>;
  if (faqId && !current)
    return (
      <EmptyState>
        FAQ không còn tồn tại.{" "}
        <ButtonLink href={routes.adminFaq}>Về danh sách FAQ</ButtonLink>
      </EmptyState>
    );
  return (
    <>
      <Heading
        title="Biên soạn câu hỏi thường gặp"
        description="Lưu bản nháp, kiểm tra nguồn và xem trước trước khi xuất bản."
        action={
          <ButtonLink href={routes.adminFaq}>Về danh sách FAQ</ButtonLink>
        }
      />
      {proposal && <Card>
        <p>{proposal.occurrences} hội thoại có câu hỏi cùng ý. {proposal.targetId ? "Duyệt sẽ cập nhật FAQ hiện có." : "Duyệt sẽ xuất bản một FAQ mới."}</p>
        {proposal.targetQuestion && <p>FAQ cần cập nhật — {proposal.targetQuestion}</p>}
        <ul>{proposal.aliases.map(alias => <li key={alias}>{alias}</li>)}</ul>
        {proposal.source_scope && <p>{proposal.source_scope}</p>}
        {proposal.source_quote && <blockquote className="source-quote">{proposal.source_quote}</blockquote>}
      </Card>}
      {feedbackId && <Card>
        <h2>Phản hồi cần đối chiếu</h2>
        <ResourceState {...feedback} retry={feedback.refresh} />
        {feedback.data && <>
          <p>{feedback.data.question}</p>
          <p className="muted">{feedback.data.expected_answer || feedback.data.resolution}</p>
          <p>Viết lại câu hỏi và câu trả lời đã kiểm tra. Bỏ tên, mã sinh viên và dữ kiện nhận diện cá nhân trước khi xuất bản.</p>
        </>}
      </Card>}
      {current && current.status === "needs_review" && (
        <Card>
          <div className="row">
            <Badge tone="amber">Cần rà soát</Badge>
            {"invalidatedAt" in current && current.invalidatedAt && (
              <span className="muted">Tạm ẩn lúc {dateText(current.invalidatedAt)}</span>
            )}
          </div>
          <p>
            <strong>Lý do tạm gỡ khỏi trả lời nhanh:</strong>{" "}
            {("invalidationReason" in current && current.invalidationReason
              ? invalidationReasonLabels[current.invalidationReason]
              : undefined) || "Nguồn tham chiếu cần được rà soát lại."}
          </p>
          {"invalidatedRevisionId" in current && current.invalidatedRevisionId && (
            <p className="muted">Phiên bản liên quan: {current.invalidatedRevisionId}</p>
          )}
          <p className="muted">
            FAQ này đang tạm ẩn với sinh viên. Hãy kiểm tra lại nội dung và chọn đoạn nguồn đang xuất bản rồi nhấn “Duyệt xuất bản” để kích hoạt lại.
          </p>
        </Card>
      )}
      <div className="two-columns">
        <Card>
          <form
            ref={formRef}
            className="stack"
            onSubmit={save}
            key={current?.id || "new"}
          >
            <label className="field">
              <span>Câu hỏi</span>
              <input
                className="input"
                name="question"
                minLength={5}
                maxLength={300}
                defaultValue={current?.question}
                required
              />
            </label>
            {proposal && <label className="field">
              <span>Cách hỏi tương đương · mỗi dòng một câu</span>
              <textarea className="input" name="aliases" rows={4} defaultValue={proposal.aliases.join("\n")} />
            </label>}
            <label className="field">
              <span>Chủ đề</span>
              <Select name="topic" defaultValue={current?.topic || topics[0]}>
                {topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </label>
            <label className="field">
              <span>Nội dung trả lời</span>
              <textarea
                className="input"
                name="answer"
                rows={12}
                minLength={5}
                maxLength={5000}
                defaultValue={current?.answer}
                required
              />
            </label>
            <p className="muted">
              {sourceActive
                ? "Nguồn đã được chọn. Đối chiếu nội dung và phạm vi áp dụng trước khi xuất bản."
                : "Bạn có thể lưu bản nháp. Cần chọn nguồn đang xuất bản để duyệt FAQ."}
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {(proposal || feedbackId || (current && "from_feedback" in current && current.from_feedback)) &&
              <label className="row"><input type="checkbox" name="checkedSource" /> Đã đối chiếu đoạn nguồn, phạm vi áp dụng và bỏ thông tin cá nhân.</label>}
            <div className="row faq-editor-actions">
              {proposal ? <Button type="button" variant="outline" disabled={busy} onClick={rejectProposal}>Từ chối</Button> : <Button
                type="submit"
                name="intent"
                value="draft"
                variant="outline"
                disabled={busy}
              >
                {busy ? "Đang lưu…" : "Lưu bản nháp"}
              </Button>}
              <Button variant="secondary" disabled={busy} onClick={preview}>
                Xem trước
              </Button>
              <Button
                type="submit"
                name="intent"
                value="published"
                disabled={busy || !sourceActive}
              >
                Duyệt xuất bản
              </Button>
            </div>
          </form>
        </Card>
        <FaqSourcePicker
          docs={docs}
          chunks={chunks}
          selectedRevision={selectedRevision}
          setRevision={setRevision}
          setSource={setSource}
          setSourceSearch={setSourceSearch}
          sourceSearch={sourceSearch}
          selectedSource={selectedSource}
          selectedChunk={selectedChunk}
          current={current}
        />
      </div>
    </>
  );
}
