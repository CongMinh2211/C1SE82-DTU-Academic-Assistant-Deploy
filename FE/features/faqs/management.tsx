// Mục đích file: Cho phép quản trị viên xem và quản lý danh sách FAQ.
"use client";
import { useState } from "react";
import { api, useResource, dateText } from "@/lib/api-client";
import type { FaqProposal, FaqRecord } from "@/lib/contracts";
import { faqMatches } from "@/lib/faq-search";
import { routes } from "@/lib/routes";
import {
  AdminPagination,
  ConfirmAdminAction,
} from "@/components/admin-controls";
import { useApp } from "@/components/app-provider";
import { topics, ResourceState, Status } from "@/components/live-shared";
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Heading,
  Notice,
  SearchInput,
  Select,
} from "@/components/ui";

type FaqInsights = { days:number; truncated:boolean; items: { id:string; question:string; topic:string; status:"published"|"pending"; conversations:number; previousConversations:number; variants:{ phrase:string; conversations:number }[] }[] };

const invalidationReasonLabels: Record<string, string> = {
  revision_changed: "Tài liệu nguồn đã có phiên bản mới",
  source_expired: "Tài liệu nguồn đã hết hiệu lực",
  cohort_mismatch: "Khóa học của FAQ không khớp tài liệu nguồn",
  source_archived: "Tài liệu nguồn đã bị lưu trữ",
};

export function FaqManagement() {
  // Lấy FAQ quản trị và giữ bộ lọc tìm kiếm, chủ đề, trạng thái, trang hiện tại.
  const r = useResource<FaqRecord[]>("admin/faqs"),
    { notify, showModal } = useApp();
  const proposals = useResource<FaqProposal[]>("admin/faq-proposals");
  const [insightDays, setInsightDays] = useState(30);
  const insights = useResource<FaqInsights>(`admin/faq-insights?days=${insightDays}`);
  const [generating, setGenerating] = useState(false);
  const [proposalError, setProposalError] = useState("");
  async function generateProposals() {
    setGenerating(true);
    setProposalError("");
    try {
      const result = await api<{ created: number }>("admin/faq-proposals/generate", { method: "POST", body: JSON.stringify({ days: insightDays }) });
      await proposals.refresh();
      notify(result.created ? `Đã tạo ${result.created} đề xuất FAQ.` : "Chưa có đề xuất mới từ các câu hỏi gần đây.");
    } catch (error) {
      setProposalError((error as Error).message);
    } finally {
      setGenerating(false);
    }
  }
  const [search, setSearch] = useState(""),
    [topic, setTopic] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1);
  // Áp dụng đồng thời các bộ lọc; ô trống nghĩa là không giới hạn theo điều kiện đó.
  const filtered = (r.data || []).filter(
    (f) =>
      faqMatches(search, f.question, f.answer, f.topic, f.source_title) &&
      (!topic || f.topic === topic) &&
      (!status || f.status === status),
  );
  // Nếu số kết quả giảm, đưa trang đang xem về phạm vi hợp lệ.
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(filtered.length / 10)),
  );
  function action(f: FaqRecord, kind: "delete" | "unpublish") {
    // Mở xác nhận trước khi xóa hoặc gỡ xuất bản; sau thao tác thì tải lại danh sách.
    showModal(
      kind === "delete" ? "Xóa FAQ" : "Gỡ xuất bản FAQ",
      <ConfirmAdminAction
        confirmLabel={kind === "delete" ? "Xóa FAQ" : "Gỡ xuất bản"}
        onConfirm={async () => {
          await api(
            `admin/faqs/${f.id}${kind === "unpublish" ? "/unpublish" : ""}`,
            {
              method: kind === "delete" ? "DELETE" : "POST",
              ...(kind === "unpublish" ? { body: "{}" } : {}),
            },
          );
          await r.refresh();
          notify(
            kind === "delete" ? "Đã xóa FAQ." : "Đã chuyển FAQ về bản nháp.",
          );
        }}
      >
        <p>
          <strong>{f.question}</strong>
        </p>
        <p>
          {kind === "delete"
            ? "FAQ này sẽ bị xóa vĩnh viễn. Tài liệu gốc vẫn được giữ."
            : "FAQ sẽ tạm ẩn với sinh viên. Nội dung được giữ lại để bạn biên soạn và xuất bản lại."}
        </p>
      </ConfirmAdminAction>,
    );
  }
  return (
    <>
      <Heading
        title="Câu hỏi thường gặp"
        description="Biên soạn câu trả lời rõ ràng và có nguồn đối chiếu."
        action={
          <ButtonLink variant="primary" href={routes.faqEditor}>
            Thêm FAQ
          </ButtonLink>
        }
      />
      <Card>
        <div className="faq-proposals-header">
          <div>
            <h2>Đề xuất FAQ</h2>
            <p>Câu hỏi được tổng hợp từ {insightDays} ngày gần đây. Kiểm tra nội dung và nguồn trước khi duyệt.</p>
          </div>
          <Button variant="secondary" disabled={generating} onClick={generateProposals}>
            {generating ? "Đang đề xuất…" : "Tạo đề xuất FAQ"}
          </Button>
        </div>
        {proposalError && <p role="alert">{proposalError}</p>}
        <ResourceState {...proposals} retry={proposals.refresh} />
        {proposals.data?.length === 0 && <p className="faq-proposals-empty">Chưa có đề xuất chờ duyệt.</p>}
        {!!proposals.data?.length && <ul className="faq-proposals-list">
          {proposals.data.map(proposal => (
            <li className="faq-proposal" key={proposal.id}>
              <div className="faq-proposal-content">
                <strong>{proposal.question}</strong>
                <div className="faq-proposal-meta">
                  <span>{proposal.occurrences} hội thoại</span>
                  <span className="faq-proposal-tag">{proposal.targetId ? "Cập nhật FAQ hiện có" : "FAQ mới"}</span>
                  {!proposal.source_chunk && <span className="faq-proposal-tag faq-proposal-tag-warning">Cần bổ sung nguồn</span>}
                </div>
              </div>
              <ButtonLink href={`${routes.faqEditor}?proposal=${proposal.id}`}>Xem và duyệt</ButtonLink>
            </li>
          ))}
        </ul>}
      </Card>
      <Card>
        <div className="row">
          <div><h2>Xu hướng câu hỏi thường gặp</h2><p>Số hội thoại khác nhau trong khoảng đã chọn; so với khoảng liền trước cùng độ dài.</p></div>
          <Select aria-label="Khoảng thời gian thống kê FAQ" value={String(insightDays)} onChange={e => setInsightDays(Number(e.target.value))}>
            <option value="7">7 ngày</option><option value="30">30 ngày</option><option value="90">90 ngày</option>
          </Select>
        </div>
        <p>Chỉ tính các cách hỏi đã có trong FAQ hoặc đề xuất chờ duyệt; những câu chưa được nhóm chưa xuất hiện ở đây.</p>
        <ResourceState {...insights} retry={insights.refresh} />
        {insights.data?.truncated && <p>Thống kê dựa trên 10.000 câu gần nhất trong khoảng; số thực tế có thể cao hơn.</p>}
        {insights.data?.items.length === 0 && <p>Chưa có câu hỏi phù hợp trong khoảng này. Hãy tạo đề xuất từ lịch sử để mở rộng nhóm.</p>}
        <ol className="faq-insights-list">
          {insights.data?.items.map(item => (
            <li key={`${item.status}-${item.id}`}>
              <div className="faq-insights-heading"><strong>{item.question}</strong><span>{item.conversations} hội thoại · kỳ trước {item.previousConversations}</span></div>
              <div className="faq-insights-track" aria-hidden="true"><span style={{width:`${Math.max(2, item.conversations / (insights.data?.items[0]?.conversations || 1) * 100)}%`}} /></div>
              <small>{item.topic} · {item.status === "published" ? "FAQ đã xuất bản" : "Đề xuất chờ duyệt"}</small>
              {item.variants.length > 1 && <details><summary>{item.variants.length} cách hỏi đã ghi nhận</summary><ul>{item.variants.map(v => <li key={v.phrase}>{v.phrase} · {v.conversations} hội thoại</li>)}</ul></details>}
            </li>
          ))}
        </ol>
      </Card>
      <Card>
        <div className="filter-row admin-filter-row">
          <SearchInput
            placeholder="Tìm câu hỏi hoặc nội dung FAQ…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            aria-label="Chủ đề FAQ quản trị"
            value={topic}
            onChange={(e) => {
              setTopic(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả chủ đề</option>
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
          <Select
            aria-label="Trạng thái FAQ"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="published">Đã xuất bản</option>
            <option value="needs_review">Cần rà soát</option>
            <option value="draft">Bản nháp</option>
          </Select>
        </div>
        <ResourceState {...r} retry={r.refresh} />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Câu hỏi</th>
                <th>Chủ đề</th>
                <th>Cập nhật</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered
                .slice((currentPage - 1) * 10, currentPage * 10)
                .map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.question}</strong>
                      <small className="table-subtitle">
                        {f.source_title
                          ? `${f.source_title} · Trang ${f.page}`
                          : "Chưa chọn nguồn tham khảo"}
                      </small>
                    </td>
                    <td>{f.topic}</td>
                    <td>{dateText(f.updated_at)}</td>
                    <td>
                      <Status value={f.status} />
                      {f.status === "needs_review" && (
                        <small className="form-error">
                          {invalidationReasonLabels[f.invalidationReason ?? ""] || "Cần rà soát lại nguồn trước khi xuất bản."}
                          {f.invalidatedAt ? ` · ${dateText(f.invalidatedAt)}` : ""}
                        </small>
                      )}
                      {f.status === "published" && !f.source_active && (
                        <small className="form-error">
                          Nguồn không còn phục vụ; FAQ đang ẩn với sinh viên.
                        </small>
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        <ButtonLink href={`${routes.faqEditor}?id=${f.id}`}>
                          Biên soạn
                        </ButtonLink>
                        {f.status === "published" ? (
                          <Button
                            variant="outline"
                            onClick={() => action(f, "unpublish")}
                          >
                            Gỡ xuất bản
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            onClick={() => action(f, "delete")}
                          >
                            Xóa
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!r.loading && !filtered.length && (
          <EmptyState>
            Chưa có FAQ phù hợp với bộ lọc. Bạn có thể tạo bản nháp trước khi
            chọn nguồn.
          </EmptyState>
        )}
        <AdminPagination
          total={filtered.length}
          page={currentPage}
          onChange={setPage}
        />
      </Card>
      <Notice title="Một câu trả lời rõ, một nguồn có thể kiểm tra">
        Bản nháp chưa hiển thị với sinh viên. Chọn đoạn nguồn đang xuất bản
        trước khi duyệt nội dung.
      </Notice>
    </>
  );
}
