import test from "node:test";
import assert from "node:assert/strict";
import { chatOverview, conversationSummary, previousAnswerIntent, priorSubstantiveQuestion, type Turn } from "../rag/dialogue";
import { extractActiveContext } from "../rag/conversation-memory";
import { procedureContinuation, procedureQuestion } from "../rag/procedure";
import { answerQuestion } from "../rag/answer";

const UI_CHIPS = {
  summarize: "Tóm tắt đoạn chat trên",
  explain: "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.",
  confused: "Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.",
  example: "Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.",
} as const;

const sampleCitation = {
  id: "1",
  documentId: "doc-1",
  revisionId: "rev-1",
  chunkId: "chunk-1",
  title: "Kế hoạch tốt nghiệp trình độ đại học hệ chính quy đợt tháng 9 năm 2026",
  version: 1,
  page: 2,
  pageEnd: 2,
  section: "1.2. Điều kiện tham gia KLTN",
  scope: "Hệ chính quy đợt tháng 9/2026",
  quote: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN.",
};

test("all 4 quick follow-up UI chips are recognized cleanly without falling into generic search", () => {
  assert.equal(chatOverview(UI_CHIPS.summarize), "summary");
  assert.equal(previousAnswerIntent(UI_CHIPS.explain), "explanation");
  assert.equal(previousAnswerIntent(UI_CHIPS.confused), "explanation");
  assert.equal(previousAnswerIntent(UI_CHIPS.example), "example");
});

test("summarize chip preserves verified citations and skips error/follow-up turns", () => {
  const history: Turn[] = [
    { role: "user", content: "Em học K29 ngành CNPM, điều kiện đăng ký KLTN đợt tháng 9/2026 là gì?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN [1].",
      citations: [sampleCitation],
    },
    { role: "user", content: UI_CHIPS.confused },
    { role: "assistant", status: "error", content: "Dịch vụ AI tạm thời gián đoạn.", citations: [] },
  ];

  const summary = conversationSummary(UI_CHIPS.summarize, history);
  assert.ok(summary);
  assert.match(summary.content, /Tóm tắt nội dung đã trao đổi gần đây/);
  assert.match(summary.content, /K29/);
  assert.equal(summary.citations.length, 1);
  assert.equal(summary.citations[0].chunkId, "chunk-1");
});

test("explain, confused, and example chips stay anchored to prior substantive question and preserve student context", () => {
  const history: Turn[] = [
    { role: "user", content: "Em học K29 ngành CNPM, điều kiện đăng ký KLTN đợt tháng 9/2026 là gì?" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên cần đạt điểm trung bình tích lũy tối thiểu theo quy định để đăng ký KLTN [1].",
      citations: [sampleCitation],
    },
    { role: "user", content: UI_CHIPS.summarize },
    { role: "assistant", status: "conversation", content: "Tóm tắt nội dung đã trao đổi gần đây...", citations: [sampleCitation] },
  ];

  for (const chip of [UI_CHIPS.explain, UI_CHIPS.confused, UI_CHIPS.example]) {
    const anchor = priorSubstantiveQuestion(history);
    assert.ok(anchor);
    assert.match(anchor.content, /K29/);
    const active = extractActiveContext(history, chip);
    assert.equal(active.cohort, "K29");
    assert.equal(active.major, "CNPM");
  }
});

test("Bước tiếp theo chip matches procedureContinuation and page source queries replay without LLM", async () => {
  const nextStepChip = "Mình cần làm bước gì tiếp theo theo nguồn vừa dùng?";
  assert.equal(procedureContinuation(nextStepChip), true);

  const history: Turn[] = [
    { role: "user", content: "dk hp tren mydtu ntn" },
    {
      role: "assistant",
      status: "answered",
      content: "Sinh viên chọn lớp và nhập mã xác nhận để đăng ký [1].",
      citations: [{ ...sampleCitation, title: "Hướng dẫn sử dụng myDTU cho sinh viên - 2021", page: 27, pageEnd: 27 }],
    },
  ];
  assert.match(procedureQuestion(nextStepChip, history) ?? "", /dk hp tren mydtu ntn/);

  for (const query of ["nguồn ở trang nào?", "nguồn đó ở trang nào?"]) {
    const replay = await answerQuestion(query, history, false);
    assert.equal(replay.reason, "prior_answer_sources");
    assert.equal(replay.citations.length, 1);
    assert.match(replay.content, /Trang 27/);
  }
});
