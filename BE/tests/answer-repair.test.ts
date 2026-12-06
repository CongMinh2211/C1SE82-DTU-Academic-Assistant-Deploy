// Mục đích file: Kiểm thử: Thử sửa câu trả lời bị từ chối và kiểm tra lại nguồn sau mỗi lần sửa.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { groundAnswer, groundingAccepted, draftValidationIssues } from "../../BE/rag/answer";
import type { Evidence } from "../../BE/rag/retrieve";

const evidence: Evidence[] = [
  {
    id: "S1",
    chunkId: "source-row",
    documentId: "TEST",
    revisionId: "v1",
    title: "Controlled fixture",
    version: 1,
    page: 1,
    pageEnd: 1,
    section: "",
    scope: "test only",
    text: "Mức thử nghiệm có căn cứ: 100 đơn vị.",
    score: 1,
  },
];
const draft = (amount: number, sourceId = "S1") => ({
  status: "answered" as const,
  claims: [
    { text: `Mức thử nghiệm là ${amount} đơn vị.`, evidence: [{ sourceId }] },
  ],
  followUp: "",
});
const verdict = (supported: boolean) => ({
  complete: true,
  followUpSafe: true,
  requirements: [],
  checks: [
    {
      index: 0,
      supported,
      reason: supported
        ? "Supported by the cited fixture"
        : "The amount differs from the source. Correct it using the source.",
    },
  ],
});
async function withProvider(
  responses: unknown[],
  run: (calls: () => number) => Promise<void>,
) {
  let count = 0;
  const server = createServer(async (req, res) => {
    for await (const _ of req) {
      void _;
    }
    const content = responses[count++] ?? null;
    if (content === null) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "fixture unavailable" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "qc-response",
        object: "chat.completion",
        created: 1,
        model: "qc-model",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: JSON.stringify(content) },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test port");
  const old = process.env.SAVEGATE_BASE_URL;
  const oldKey = process.env.SAVEGATE_API_KEY;
  process.env.SAVEGATE_API_KEY = "qc-local-fixture";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
  try {
    await run(() => count);
  } finally {
    if (old === undefined) delete process.env.SAVEGATE_BASE_URL;
    else process.env.SAVEGATE_BASE_URL = old;
    if (oldKey === undefined) delete process.env.SAVEGATE_API_KEY;
    else process.env.SAVEGATE_API_KEY = oldKey;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
// Mô phỏng câu trả lời sai, yêu cầu sửa một lần và kiểm tra bản sửa độc lập.
test("a rejected claim is revised once and the revision is independently checked", async () => {
  await withProvider(
    [draft(999), verdict(false), draft(100), verdict(true)],
    async (calls) => {
      const answer = await groundAnswer(
        "Mức thử nghiệm bao nhiêu?",
        [],
        evidence,
      );
      assert.equal(calls(), 4);
      assert.equal(answer.reason, "grounded_repaired");
      assert.equal(answer.status, "answered");
      assert.match(answer.content, /100/);
      assert.ok(!answer.content.includes("999"));
      assert.equal(answer.citations[0].quote, evidence[0].text);
    },
  );
});

test("missing a material condition rejects a purportedly complete answer", async () => {
  const missing = { ...verdict(true), requirements: [{ requirement: "the applicable threshold", addressed: false }] };
  assert.equal(groundingAccepted(draft(100), missing), false);
  await withProvider([draft(100), missing, draft(100), { ...verdict(true), requirements: [{ requirement: "the applicable threshold", addressed: true }] }], async calls => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], evidence);
    assert.equal(calls(), 4);
    assert.equal(answer.reason, "grounded_repaired");
  });
});
// Sau hai lần kiểm tra thất bại, không được hiển thị thông tin thiếu căn cứ.
test("two failed checks stop the repair loop without showing unsupported facts", async () => {
  await withProvider(
    [draft(999), verdict(false), draft(888), verdict(false)],
    async (calls) => {
      const answer = await groundAnswer(
        "Mức thử nghiệm bao nhiêu?",
        [],
        evidence,
      );
      assert.equal(calls(), 4);
      assert.equal(answer.status, "insufficient");
      assert.equal(answer.citations.length, 0);
      assert.ok(!/999|888/.test(answer.content));
    },
  );
});
// Mã trích dẫn do mô hình tự tạo phải bị loại trước khi trả lời sinh viên.
test("invented citation IDs cannot survive a retry or reach a user", async () => {
  await withProvider(
    [draft(999, "INVENTED"), draft(999, "INVENTED")],
    async (calls) => {
      const answer = await groundAnswer(
        "Mức thử nghiệm bao nhiêu?",
        [],
        evidence,
      );
      assert.equal(calls(), 2);
      assert.equal(answer.status, "insufficient");
      assert.equal(answer.citations.length, 0);
      assert.ok(!/999|INVENTED/.test(answer.content));
    },
  );
});

test("provider failure links useful original evidence without presenting it as an answer", async () => {
  const unofficial: Evidence = {
    ...evidence[0], id: "W1", chunkId: "web-unverified", documentId: "web",
    title: "Mức thử nghiệm", sourceTier: "other",
    text: "Mức thử nghiệm trong bài đăng này là 999 đơn vị.",
  };
  await withProvider([null], async () => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], [unofficial, ...evidence]);
    assert.equal(answer.status, "insufficient");
    assert.equal(answer.reason, "provider_unavailable_sources_shown");
    assert.equal(answer.citations.length, 1);
    assert.equal(answer.citations[0].quote, evidence[0].text);
    assert.match(answer.content, /\[1\]/);
    assert.doesNotMatch(answer.content, /100 đơn vị/);
    assert.doesNotMatch(answer.content, /999/);
  });
});

test("a verified partial answer keeps the supported claim and names its remaining gap", async () => {
  const partial = {
    ...draft(100), status: "partial" as const,
    followUp: "Mình chưa xác minh được hạn nộp.",
  };
  const partialVerdict = { ...verdict(true), complete: false, gapJustified: true };
  assert.equal(groundingAccepted(partial, partialVerdict), true);
  assert.equal(groundingAccepted(partial, { ...partialVerdict, gapJustified: false }), false);
  assert.equal(groundingAccepted(partial, { ...partialVerdict, followUpSafe: false }), false);
  assert.equal(groundingAccepted(partial, { ...partialVerdict, checks: verdict(false).checks }), false);
  assert.deepEqual(draftValidationIssues({ ...partial, followUp: "" }, evidence), ["partial_without_safe_gap"]);
  await withProvider([partial, partialVerdict], async (calls) => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu và hạn nộp khi nào?", [], evidence);
    assert.equal(calls(), 2);
    assert.equal(answer.status, "insufficient");
    assert.equal(answer.reason, "grounded_partial");
    assert.match(answer.content, /100 đơn vị\. \[1\]/);
    assert.match(answer.content, /chưa xác minh được hạn nộp/);
    assert.equal(answer.citations[0].chunkId, "source-row");
  });
});

test("học phí và quy định cố vấn không được gắn làm nguồn dự phòng cho lịch thi và Capstone", async () => {
  const tuition = { ...evidence[0], title: "Học phí kỳ II năm học 2025–2026", text: "Học phí học kỳ 2 áp dụng cho sinh viên theo chương trình đào tạo trong năm 2026." };
  const advising = { ...evidence[0], title: "Quy định công tác cố vấn học tập", text: "Cố vấn học tập lên lịch báo cáo tiến độ theo hướng dẫn của khoa và phòng đào tạo." };
  await withProvider([null, null], async () => {
    const exam = await groundAnswer("lịch thi học kì 2 năm 2026", [], [tuition]);
    const cap = await groundAnswer("lịch báo cáo cap", [], [advising]);
    for (const answer of [exam, cap]) {
      assert.equal(answer.status, "error");
      assert.deepEqual(answer.citations, []);
    }
  });
});

test("two applicable sources that disagree cannot justify a single asserted amount", async () => {
  const conflicting = { ...evidence[0], id: "S2", chunkId: "other-row", documentId: "other",
    text: "Mức thử nghiệm có căn cứ: 200 đơn vị." };
  const scoped = {
    status: "answered", followUp: "",
    claims: [
      { text: "Tài liệu thứ nhất ghi 100 đơn vị.", evidence: [{ sourceId: "S1" }] },
      { text: "Tài liệu thứ hai ghi 200 đơn vị. Hai nguồn khác nhau về mức áp dụng.", evidence: [{ sourceId: "S1" }, { sourceId: "S2" }] },
    ],
  };
  await withProvider([draft(100), verdict(false), scoped, { complete: true, followUpSafe: true, requirements: [],
    checks: [0, 1].map(index => ({ index, supported: true, reason: "Attributed to the cited fixture." })) }],
    async calls => {
      const reply = await groundAnswer("Hai nguồn nói gì về mức thử nghiệm?", [], [...evidence, conflicting]);
      assert.equal(calls(), 4);
      assert.equal(reply.status, "answered");
      assert.deepEqual(reply.citations.map(c => c.chunkId), ["source-row", "other-row"]);
      assert.match(reply.content, /200 đơn vị/);
    });
});

test("a missing-evidence draft can show an original published excerpt without verifying its prose", async () => {
  const published = { ...evidence[0], mime: "application/pdf", scope: "Phiên bản đã công bố" };
  await withProvider([{ status: "insufficient", claims: [], followUp: "Fake contact 999" }], async calls => {
    const result = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], [published]);
    assert.equal(calls(), 1);
    assert.equal(result.status, "insufficient");
    assert.match(result.content, /100 đơn vị/);
    assert.doesNotMatch(result.content, /999/);
    assert.equal(result.citations[0].quote, published.text);
  });
});
