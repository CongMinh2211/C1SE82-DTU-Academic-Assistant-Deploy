import test from "node:test";
import assert from "node:assert/strict";
import { scoreTitleMatch, type Evidence } from "../rag/retrieve";
import { retrieveFacets } from "../rag/retrieval-plan";
import { groundingAccepted } from "../rag/answer";
import { getRetrievalDiagnostics, qualitySnapshot, recordRetrievalDiagnostics, withChatTiming } from "../rag/chat-timing";

const makeEvidence = (id: string, documentId: string, title: string, page: number, score: number): Evidence => ({
  id,
  chunkId: `${documentId}:p${page}:${id}`,
  documentId,
  revisionId: `rev:${documentId}`,
  title,
  version: 1,
  page,
  pageEnd: page,
  section: "",
  text: `${title} trang ${page}`,
  scope: "Áp dụng cho sinh viên DTU.",
  score,
});

test("scoreTitleMatch distinguishes Zoom registration vs Zoom usage and detects Sakai, myDTU, VietinBank", () => {
  const zoomRegister = "Hướng dẫn đăng ký tài khoản Zoom cho sinh viên DTU";
  const zoomUsage = "Hướng dẫn sử dụng Zoom học trực tuyến";
  const sakaiGuide = "Hướng dẫn sử dụng hệ thống học tập trực tuyến Sakai";
  const mydtuGuide = "Hướng dẫn sử dụng cổng thông tin myDTU cho sinh viên";
  const vietinbankPdf = "Hướng dẫn thanh toán học phí qua VietinBank 2022";
  const unrelated = "Quy định công tác thư viện năm 2024";

  assert.ok(scoreTitleMatch("mail trường đăng ký Zoom sao", zoomRegister) > scoreTitleMatch("mail trường đăng ký Zoom sao", zoomUsage));
  assert.ok(scoreTitleMatch("vào lớp rồi bật mic Zoom sao", zoomUsage) > 0.03);
  assert.ok(scoreTitleMatch("nộp bài tập trên Sakai sao", sakaiGuide) > 0.03);
  assert.ok(scoreTitleMatch("xin giấy hoãn NVQS trên myDTU sao", mydtuGuide) > 0.03);
  assert.ok(scoreTitleMatch("đóng học phí qua VietinBank sao", vietinbankPdf) > 0.03);
  assert.equal(scoreTitleMatch("vào lớp rồi bật mic Zoom sao", unrelated), 0);
});

test("retrieveFacets balances multi-facet evidence so one long document does not monopolize top 6", async () => {
  const longDoc = Array.from({ length: 8 }, (_, i) =>
    makeEvidence(`L${i + 1}`, "doc-regulation", "Quy định giấy xác nhận tạm hoãn NVQS", i + 1, 0.08 - i * 0.002),
  );
  const mydtuDoc = Array.from({ length: 4 }, (_, i) =>
    makeEvidence(`M${i + 1}`, "doc-mydtu", "Hướng dẫn sử dụng myDTU cho sinh viên", i + 10, 0.06 - i * 0.002),
  );
  const fakeSearch = async (query: string) =>
    query.includes("myDTU") ? [...mydtuDoc, ...longDoc.slice(0, 4)] : [...longDoc, ...mydtuDoc.slice(0, 1)];

  const combined = await retrieveFacets(
    "xin giấy hoãn NVQS trên myDTU sao?",
    ["giấy xác nhận tạm hoãn nghĩa vụ quân sự", "hướng dẫn đăng ký cấp giấy xác nhận trên myDTU"],
    fakeSearch,
  );
  const top6 = combined.slice(0, 6);
  const regCount = top6.filter((item) => item.documentId === "doc-regulation").length;
  const mydtuCount = top6.filter((item) => item.documentId === "doc-mydtu").length;
  assert.ok(regCount <= 3, `Expected regulation doc capped at <=3 in top 6, got ${regCount}`);
  assert.ok(mydtuCount >= 2, `Expected myDTU guide represented >=2 times in top 6, got ${mydtuCount}`);
});

test("groundingAccepted accepts partial answers when verified claim addresses one requirement and unaddressed gap is justified", () => {
  const partialDraft = {
    status: "partial" as const,
    claims: [{ text: "Theo quy chế chung, sinh viên rớt môn bắt buộc phải học lại học phần đó.", evidence: [{ sourceId: "S1", quote: "học lại học phần đó" }] }],
    followUp: "Mình chưa có chương trình đào tạo ngành cụ thể của bạn để xác nhận môn tự chọn có thể đổi môn thay thế hay không.",
  };
  const partialVerdict = {
    complete: false,
    gapJustified: true,
    followUpSafe: true,
    requirements: [
      { requirement: "quy định chung về học lại khi rớt môn", addressed: true },
      { requirement: "chương trình đào tạo chi tiết theo ngành của sinh viên", addressed: false },
    ],
    checks: [{ index: 0, supported: true }],
  };
  assert.equal(groundingAccepted(partialDraft, partialVerdict), true);
  assert.equal(
    groundingAccepted(partialDraft, {
      ...partialVerdict,
      requirements: [{ requirement: "chương trình đào tạo", addressed: false }],
    }),
    false,
  );
  assert.equal(
    groundingAccepted(
      { ...partialDraft, status: "answered" },
      { ...partialVerdict, complete: true },
    ),
    false,
  );
});

test("recordRetrievalDiagnostics tracks matched docs, filtered reasons, pending titles, and outcome", async () => {
  let snapshot: ReturnType<typeof qualitySnapshot> | undefined;
  await withChatTiming("req-diag-1", async (timing) => {
    recordRetrievalDiagnostics({
      queryCount: 1,
      matchedPublished: [{ title: "Hướng dẫn sử dụng Zoom", page: 2, score: 0.085 }],
      filteredReasons: { low_lexical_overlap: 4 },
      unpublishedMatches: [{ title: "Hướng dẫn thanh toán học phí qua VietinBank 2022", status: "ready" }],
    });
    recordRetrievalDiagnostics({
      queryCount: 1,
      filteredReasons: { low_lexical_overlap: 2, unusable_validity: 1 },
      outcome: "unpublished_pending",
    });
    const diag = getRetrievalDiagnostics();
    assert.equal(diag?.queryCount, 2);
    assert.equal(diag?.filteredReasons.low_lexical_overlap, 6);
    assert.equal(diag?.filteredReasons.unusable_validity, 1);
    assert.equal(diag?.unpublishedMatches[0]?.status, "ready");
    assert.equal(diag?.outcome, "unpublished_pending");
    snapshot = qualitySnapshot(timing, { citations: 0, verified: false });
  });
  assert.equal(snapshot?.retrievalDiagnostics?.outcome, "unpublished_pending");
  assert.equal(snapshot?.retrievalDiagnostics?.matchedPublished[0]?.title, "Hướng dẫn sử dụng Zoom");
});
