// Mục đích file: Kiểm thử: Thử sửa câu trả lời bị từ chối và kiểm tra lại nguồn sau mỗi lần sửa.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { buildVerificationPayload, groundAnswer, groundingAccepted, draftValidationIssues, missingProcedureResultList, quoteValidationIssues, requireCompleteAnswer, restoreEvidenceQuote } from "../../BE/rag/answer";
import { campusAnswer } from "../../BE/rag/campus";
import type { Evidence } from "../../BE/rag/retrieve";

test("a cited passage must support an asserted automatic effect", () => {
  const sources = [{ id: "P", text: "Danh sách đăng ký thành công.", documentId: "d" }] as Evidence[];
  const candidate = { status: "answered" as const, followUp: "", claims: [{ text: "Danh sách hiển thị và lịch tự động cập nhật.", evidence: [{ sourceId: "P", passage: true }] }] };
  assert.ok(draftValidationIssues(candidate, sources).includes("claim_0:automatic_effect_not_in_cited_passage"));
  sources[0].text += " Lịch tự động cập nhật.";
  assert.ok(!draftValidationIssues(candidate, sources).includes("claim_0:automatic_effect_not_in_cited_passage"));
});

test("a documented results list cannot be dropped from a complete procedure", () => {
  const pages = [
    { id: "A", revisionId: "r1", page: 2, text: "Nhấn gửi" },
    { id: "B", revisionId: "r1", page: 3, text: "Kết quả", figureText: "DANH SÁCH HỒ SƠ ĐÃ GỬI THÀNH CÔNG" },
    { id: "C", revisionId: "r2", page: 4, text: "Khác", figureText: "DANH SÁCH THÀNH CÔNG" },
    { id: "D", revisionId: "r1", page: 15, text: "Mục khác", figureText: "DANH SÁCH THÀNH CÔNG" },
  ] as Evidence[];
  const make = (text: string, sourceId = "A") => ({ status: "answered" as const, followUp: "", claims: [{ text, evidence: [{ sourceId, passage: true }] }] });
  assert.equal(missingProcedureResultList(make("Nhấn gửi."), pages), true);
  assert.equal(missingProcedureResultList(make("Nhấn gửi."), pages, "Menu đăng ký nằm ở mục nào?"), false);
  assert.equal(missingProcedureResultList(make("Kiểm tra danh sách hồ sơ đã gửi thành công."), pages), false);
  assert.equal(missingProcedureResultList(make("Nhấn gửi."), [pages[0], pages[3]]), false);
  assert.equal(missingProcedureResultList(make("Nhấn gửi."), pages.slice(0, 1)), false);
});

test("verification retains uncited intermediate procedure pages in source order", () => {
  const pages = [1, 2, 3].map(page => ({ id: `J${page}`, title: "Hướng dẫn", page, text: `Bước ${page}` })) as Evidence[];
  const result = buildVerificationPayload(
    { status: "answered", followUp: "", claims: [{ text: "Mở và gửi", evidence: [{ sourceId: "J1", passage: true }, { sourceId: "J3", passage: true }] }] },
    pages, new Map(pages.map(p => [p.id, p.text])), "Đăng ký tài khoản như thế nào?", "Đăng ký tài khoản như thế nào?",
  );
  assert.deepEqual(result.ALL_EVIDENCE.map(item => item.page), [1, 2, 3]);
  assert.equal(result.ALL_EVIDENCE[1].text, "Bước 2");
});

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
    { text: `Mức thử nghiệm là ${amount} đơn vị.`, evidence: [{ sourceId, quote: evidence[0].text }] },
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

test("provider failure does not attach an unverified generic excerpt", async () => {
  const unofficial: Evidence = {
    ...evidence[0], id: "W1", chunkId: "web-unverified", documentId: "web",
    title: "Mức thử nghiệm", sourceTier: "other",
    text: "Mức thử nghiệm trong bài đăng này là 999 đơn vị.",
  };
  await withProvider([null], async () => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], [unofficial, ...evidence]);
    assert.equal(answer.status, "error");
    assert.equal(answer.reason, "provider_unavailable");
    assert.equal(answer.citations.length, 0);
    assert.doesNotMatch(answer.content, /100 đơn vị/);
    assert.doesNotMatch(answer.content, /999/);
  });
});

test("a partial draft records the gap without publishing any of its claims", async () => {
  const partial = {
    ...draft(100), status: "partial" as const,
    followUp: "Mình chưa xác minh được hạn nộp.",
  };
  const partialVerdict = { ...verdict(true), complete: false, gapJustified: true };
  assert.equal(groundingAccepted(partial, partialVerdict), false);
  assert.deepEqual(draftValidationIssues({ ...partial, followUp: "" }, evidence), ["partial_without_safe_gap"]);
  await withProvider([partial, partialVerdict], async (calls) => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu và hạn nộp khi nào?", [], evidence);
    assert.equal(calls(), 1);
    assert.equal(answer.status, "insufficient");
    assert.equal(answer.reason, "insufficient");
    assert.doesNotMatch(answer.content, /100 đơn vị|\[1\]/);
    assert.match(answer.diagnostic?.missing ?? "", /chưa xác minh được hạn nộp/);
    assert.deepEqual(answer.citations, []);
  });
});

test("the completion gate preserves verified campus directions and suppresses incomplete tool results", () => {
  const verified = campusAnswer("Địa chỉ cơ sở 120 Hoàng Minh Thảo ở đâu?")!;
  assert.match(verified.content, /www\.google\.com\/maps\/dir/);
  assert.equal(requireCompleteAnswer(verified, "vi"), verified);
  assert.equal(requireCompleteAnswer({ ...verified, citations: [] }, "vi").status, "insufficient");
  const partial = requireCompleteAnswer({ ...verified, status: "partial", reason: "fixture_tool" }, "vi");
  assert.equal(partial.status, "insufficient");
  assert.equal(partial.diagnostic?.kind, "source_gap");
  assert.doesNotMatch(partial.content, /Hoàng Minh Thảo|google\.com/);
  assert.deepEqual(partial.citations, []);
});

test("saying a source does not specify a requested detail does not complete the answer", async () => {
  const unsupported = {
    ...draft(100),
    claims: [...draft(100).claims, {
      text: "Quy định hiện hành chưa nêu hạn nộp, bạn cần liên hệ đơn vị phụ trách.",
      evidence: [{ sourceId: "S1", quote: evidence[0].text }],
    }],
  };
  const question = "Mức thử nghiệm bao nhiêu và hạn nộp là ngày nào?";
  assert.deepEqual(draftValidationIssues(unsupported, evidence, question), ["claim_1:unresolved_source_gap"]);
  assert.deepEqual(draftValidationIssues(unsupported, evidence, "Văn bản có nêu hạn nộp không?"), []);
  await withProvider([unsupported], async (calls) => {
    const answer = await groundAnswer(question, [], evidence, { searchMissingDetail: true });
    assert.equal(calls(), 1);
    assert.equal(answer.status, "insufficient");
    assert.equal(answer.diagnostic?.kind, "source_gap");
    assert.deepEqual(answer.citations, []);
  });
  await withProvider([unsupported, unsupported], async (calls) => {
    const answer = await groundAnswer(question, [], evidence);
    assert.equal(calls(), 2);
    assert.equal(answer.status, "insufficient");
    assert.doesNotMatch(answer.content, /100 đơn vị|liên hệ đơn vị/);
    assert.deepEqual(answer.citations, []);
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
      { text: "Tài liệu thứ nhất ghi 100 đơn vị.", evidence: [{ sourceId: "S1", quote: evidence[0].text }] },
      { text: "Tài liệu thứ hai ghi 200 đơn vị. Hai nguồn khác nhau về mức áp dụng.", evidence: [{ sourceId: "S1", quote: evidence[0].text }, { sourceId: "S2", quote: conflicting.text }] },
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

test("a missing-evidence draft does not attach an unverified generic excerpt", async () => {
  const published = { ...evidence[0], mime: "application/pdf", scope: "Phiên bản đã công bố" };
  await withProvider([{ status: "insufficient", claims: [], followUp: "Fake contact 999" }], async calls => {
    const result = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], [published]);
    assert.equal(calls(), 1);
    assert.equal(result.status, "insufficient");
    assert.doesNotMatch(result.content, /100 đơn vị/);
    assert.doesNotMatch(result.content, /999/);
    assert.deepEqual(result.citations, []);
  });
});

// A cited ID alone cannot hide an invented or out-of-window excerpt.
test("grounded claims require exact cited passages from the model-visible source", () => {
  const valid = draft(100);
  const windows = new Map([["S1", evidence[0].text]]);
  assert.deepEqual(quoteValidationIssues(valid, evidence, windows), []);
  assert.deepEqual(quoteValidationIssues({...valid, claims: [{...valid.claims[0], evidence: [{sourceId: "S1", quote: "invented information 999"}]}]}, evidence, windows), ["claim_0:missing_or_invalid_quote"]);
  assert.deepEqual(quoteValidationIssues(valid, evidence, new Map([["S1", "other passage"]])), ["claim_0:missing_or_invalid_quote"]);
});

test("the model can select a server passage without copying a quote", async () => {
  const selection = { ...draft(100), claims: [{ ...draft(100).claims[0], evidence: [{ sourceId: "S1" }] }] };
  await withProvider([selection, verdict(true)], async (calls) => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], evidence);
    assert.equal(calls(), 2);
    assert.equal(answer.status, "answered");
    assert.equal(answer.citations[0]?.quote, evidence[0].text);
  });
  await withProvider([selection, verdict(false), selection, verdict(false)], async () => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], evidence);
    assert.equal(answer.status, "insufficient");
    assert.deepEqual(answer.citations, []);
  });
});

test("abbreviated citations recover the full original passage without dropping qualifications", () => {
  const original = "Người học đủ điều kiện thứ nhất và phải có xác nhận. Người học đủ điều kiện thứ hai và phải có giấy tờ.";
  const abbreviated = "Người học đủ điều kiện thứ nhất...Người học đủ điều kiện thứ hai";
  assert.equal(restoreEvidenceQuote(abbreviated, original), original.slice(0, original.indexOf(" và phải có giấy tờ.")));
  assert.equal(restoreEvidenceQuote(abbreviated + "...", original), original);
  assert.equal(restoreEvidenceQuote("Người học đủ điều kiện thứ nhất...nội dung không tồn tại", original), undefined);
  assert.equal(restoreEvidenceQuote("Người học đủ điều kiện thứ hai...Người học đủ điều kiện thứ nhất", original), undefined);
  assert.equal(restoreEvidenceQuote("Người học đủ điều kiện thứ nhất...Người học đủ điều kiện thứ hai", "Người học đủ điều kiện thứ nhất" + "x".repeat(2100) + "Người học đủ điều kiện thứ hai"), undefined);
  const pdfWrapped = "Sinh viên có điểm trung bình\n  tích lũy đạt từ 2.68 trở lên\ntính đến lúc đăng ký.";
  assert.equal(
    restoreEvidenceQuote("Sinh viên có điểm trung bình tích lũy đạt từ 2.68 trở lên", pdfWrapped),
    "Sinh viên có điểm trung bình\n  tích lũy đạt từ 2.68 trở lên",
  );
  assert.equal(restoreEvidenceQuote("Sinh viên có điểm trung bình tích lũy đạt từ 3.00 trở lên", pdfWrapped), undefined);
});

test("a fabricated excerpt is repaired before the answer is verified and shown", async () => {
  const bad = { ...draft(100), claims: [{ ...draft(100).claims[0], evidence: [{ sourceId: "S1", quote: "Mức thử nghiệm có căn cứ: 999 đơn vị." }] }] };
  await withProvider([bad, draft(100), verdict(true)], async calls => {
    const answer = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], evidence);
    assert.equal(calls(), 3);
    assert.equal(answer.status, "answered");
    assert.equal(answer.citations[0].quote, evidence[0].text);
    assert.doesNotMatch(answer.content, /999/);
    assert.ok(answer.validationErrors?.includes("claim_0:missing_or_invalid_quote"));
  });
});

test("provider failure does not present matching PDF excerpts as an answer", async () => {
  const article18: Evidence = {
    ...evidence[0],
    id: "S1",
    chunkId: "qd300-art18",
    documentId: "QD300",
    revisionId: "qd300-v1",
    mime: "application/pdf",
    title: "Quyết định 300/QĐ-ĐHDT",
    section: "Điều 18. Học cùng lúc hai chương trình",
    scope: "Áp dụng từ khóa tuyển sinh năm 2021.",
    text: "Điều 18. Học cùng lúc hai chương trình\nSinh viên có điểm trung bình tích lũy đạt từ 2.68 trở lên được đăng ký học đồng thời.",
  };
  const article21_2026: Evidence = {
    ...article18,
    id: "S2",
    chunkId: "qc2026-art21",
    documentId: "QC2026",
    revisionId: "qc2026-v1",
    title: "Quy chế 2026",
    section: "Điều 21. Học cùng lúc hai chương trình",
    scope: "Áp dụng cho khóa tuyển sinh năm 2026; khóa cũ theo quy chế tại thời điểm tuyển sinh.",
    text: "Điều 21. Học cùng lúc hai chương trình\nQuy định riêng cho khóa 2026.",
  };
  const history = [{
    role: "assistant" as const,
    content: "Đã kiểm tra khóa tuyển sinh.",
    citations: [{
      id: "1",
      chunkId: "k29-info",
      documentId: "K29",
      revisionId: "k29-v1",
      title: "Hướng dẫn nhập học K29",
      version: 1,
      page: 1,
      pageEnd: 1,
      section: "Khóa tuyển sinh",
      scope: "K29",
      quote: "Tân sinh viên Khóa 2023 (K29)",
    }],
  }];
  await withProvider([null], async () => {
    const answer = await groundAnswer("Điều kiện học đồng thời hai chương trình cho K29 là gì?", history, [article21_2026, article18]);
    assert.equal(answer.status, "error");
    assert.equal(answer.reason, "provider_unavailable");
    assert.deepEqual(answer.citations, []);
    assert.doesNotMatch(answer.content, /Điều 18\. Học cùng lúc hai chương trình/);
  });
});

test("restoreEvidenceQuote handles typographic quotes, dashes, markdown markers, case, and >=12-char headings", () => {
  const source = "Mục **II – “Điều kiện”** từ 12/2026: đạt từ 2,68 trở lên.";
  assert.equal(
    restoreEvidenceQuote('mục II - "Điều kiện" từ 12/2026', source),
    "Mục **II – “Điều kiện”** từ 12/2026",
  );
  const shortHeading = { ...evidence[0], text: "Điều 18. Học song bằng." };
  const shortWindows = new Map([["S1", shortHeading.text]]);
  assert.deepEqual(
    quoteValidationIssues(
      {
        status: "answered",
        claims: [{ text: "Áp dụng theo Điều 18.", evidence: [{ sourceId: "S1", quote: "Điều 18. Học" }] }],
        followUp: "",
      },
      [shortHeading],
      shortWindows,
    ),
    [],
  );
  assert.deepEqual(
    quoteValidationIssues(
      {
        status: "answered",
        claims: [{ text: "Áp dụng theo Điều 99.", evidence: [{ sourceId: "S1", quote: "Điều 99. Không có" }] }],
        followUp: "",
      },
      [shortHeading],
      shortWindows,
    ),
    ["claim_0:missing_or_invalid_quote"],
  );
});

test("draftValidationIssues allows URLs verbatim inside cited source text while rejecting invented URLs", () => {
  const sourceWithUrl: Evidence = {
    ...evidence[0],
    url: undefined,
    text: "Sinh viên tra cứu tại https://mydtu.duytan.edu.vn/ theo hướng dẫn.",
  };
  const validWithEmbeddedUrl = {
    status: "answered" as const,
    claims: [{
      text: "Bạn đăng nhập cổng https://mydtu.duytan.edu.vn/ để xem thông tin.",
      evidence: [{ sourceId: "S1", quote: sourceWithUrl.text }],
    }],
    followUp: "",
  };
  assert.deepEqual(draftValidationIssues(validWithEmbeddedUrl, [sourceWithUrl]), []);

  const invalidInventedUrl = {
    status: "answered" as const,
    claims: [{
      text: "Xem thêm tại https://fake.example/not-in-source để biết chi tiết.",
      evidence: [{ sourceId: "S1", quote: sourceWithUrl.text }],
    }],
    followUp: "",
  };
  assert.deepEqual(draftValidationIssues(invalidInventedUrl, [sourceWithUrl]), ["claim_0:url_not_in_cited_sources"]);
});

test("restoreEvidenceQuote recovers bracketed ellipses and bullet-prefixed PDF passages verbatim", () => {
  const bulleted = "• Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ đạt dưới 0,8 đối với học kỳ đầu; • Dưới 1,0 đối với các học kỳ tiếp theo.";
  assert.equal(
    restoreEvidenceQuote("Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ đạt dưới 0,8 [...] Dưới 1,0 đối với các học kỳ tiếp theo.", bulleted),
    "Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ đạt dưới 0,8 đối với học kỳ đầu; • Dưới 1,0 đối với các học kỳ tiếp theo.",
  );
  assert.equal(
    restoreEvidenceQuote("Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ đạt dưới 0,8 đối với học kỳ đầu", bulleted),
    "Sinh viên bị cảnh báo học vụ khi điểm trung bình học kỳ đạt dưới 0,8 đối với học kỳ đầu",
  );
});

test("verification preserves exact quotes and checks every draft passage before accepting a gap", () => {
  const longText = "A ".repeat(480) + "Học phí 2026 là 100 đơn vị.";
  const cited: Evidence = {
    id: "E1",
    chunkId: "c1",
    documentId: "doc1",
    revisionId: "r1",
    title: "Quy định 1",
    version: 1,
    page: 5,
    pageEnd: 5,
    section: "Điều 5",
    scope: "Áp dụng K29",
    url: "https://duytan.edu.vn/qd1",
    text: longText,
    score: 1,
  };
  const uncited = [2, 3, 4].map((n) => ({
    ...cited,
    id: `E${n}`,
    chunkId: `c${n}`,
    documentId: `doc${n}`,
    title: `Tài liệu phụ ${n}`,
    text: `Đoạn phụ ${n} `.repeat(90),
  }));
  const windows = new Map([[cited.id, cited.text], ...uncited.map((u) => [u.id, u.text] as const)]);
  const longQuote = longText.slice(0, 340);
  const payload = buildVerificationPayload(
    {
      status: "answered",
      claims: [{ text: "Mức học phí theo quy định.", evidence: [{ sourceId: "E1", quote: longQuote }] }],
      followUp: "",
    },
    [cited, ...uncited],
    windows,
    "Học phí bao nhiêu?",
    "Học phí bao nhiêu?",
  );

  assert.equal(payload.ALL_EVIDENCE.length, 3);
  assert.equal(payload.ALL_EVIDENCE[0].text, longText);
  assert.equal("url" in payload.ALL_EVIDENCE[0], false);
  assert.equal("pageEnd" in payload.ALL_EVIDENCE[0], false);
  assert.ok((payload.ALL_EVIDENCE[1].text?.length ?? 0) <= 701);
  assert.equal(payload.claims[0].citedExcerpts[0].quote, longQuote);
  const partial = buildVerificationPayload(
    { status: "partial", claims: [], followUp: "Chưa rõ điều kiện theo khóa." },
    [cited, ...uncited], windows, "Học phí bao nhiêu?", "Học phí bao nhiêu?",
  );
  assert.deepEqual(partial.ALL_EVIDENCE.map(source => source.text), [longText, ...uncited.map(source => source.text)]);
});

test("groundAnswer stops without regenerating a second draft when the verifier returns unavailable/503", async () => {
  await withProvider([draft(100), null, draft(100)], async (calls) => {
    const answer = await groundAnswer("Mức thử nghiệm là bao nhiêu?", [], evidence);
    assert.equal(answer.reason, "provider_unavailable");
    assert.equal(calls(), 2);
  });
});

test("mixed supported and unsupported claims are withheld after repair fails", async () => {
  const mixedDraft = {
    status: "answered" as const,
    claims: [
      { text: "Mức thử nghiệm là 100 đơn vị.", evidence: [{ sourceId: "S1", quote: evidence[0].text }] },
      { text: "Mức phụ thêm chưa có trong nguồn là 999 đơn vị.", evidence: [{ sourceId: "S1", quote: evidence[0].text }] },
    ],
    followUp: "",
  };
  const mixedVerdict = {
    complete: false,
    followUpSafe: true,
    requirements: [{ requirement: "mức thử nghiệm", addressed: true }, { requirement: "mức phụ thêm", addressed: false }],
    checks: [
      { index: 0, supported: true, reason: "Supported by fixture" },
      { index: 1, supported: false, reason: "Not in source" },
    ],
  };
  await withProvider([mixedDraft, mixedVerdict, mixedDraft, mixedVerdict], async (calls) => {
    const answer = await groundAnswer("Mức thử nghiệm và mức phụ thêm là bao nhiêu?", [], evidence);
    assert.equal(calls(), 4);
    assert.equal(answer.status, "insufficient");
    assert.equal(answer.reason, "insufficient");
    assert.doesNotMatch(answer.content, /100 đơn vị|999/);
    assert.deepEqual(answer.citations, []);
  });
});

test("groundAnswer expands window for dominant overview/procedure docs and avoids over-truncating multi-chunk procedure pages", async () => {
  const calendarChunks: Evidence[] = Array.from({ length: 14 }, (_, idx) => {
    const page = idx + 1;
    const marker = page === 13 ? "Mốc học kỳ hè: 05/07/2027 đến 15/08/2027." : `Mục ${page} kế hoạch năm học.`;
    return {
      id: `S${page}`,
      chunkId: `cal-${page}`,
      documentId: "cal-2627",
      revisionId: "cal-2627-r1",
      title: "Khung kế hoạch học tập năm học 2026–2027",
      version: 1,
      page,
      pageEnd: page,
      section: `Tuần ${page}`,
      scope: "Toàn trường năm học 2026–2027",
      text: `${marker} ` + "Nội dung kế hoạch đào tạo chi tiết theo từng tuần học kỳ chính quy. ".repeat(18),
      score: 1 - idx * 0.01,
    };
  });
  const targetQuote = "Mốc học kỳ hè: 05/07/2027 đến 15/08/2027.";
  const calendarDraft = {
    status: "answered" as const,
    claims: [{ text: "Học kỳ hè diễn ra từ 05/07/2027 đến 15/08/2027.", evidence: [{ sourceId: "S13", quote: targetQuote }] }],
    followUp: "",
  };
  await withProvider([calendarDraft, verdict(true)], async (calls) => {
    const answer = await groundAnswer("Khung kế hoạch học tập năm học 2026–2027 như thế nào?", [], calendarChunks);
    assert.equal(calls(), 2);
    assert.equal(answer.status, "answered");
    assert.equal(answer.citations[0]?.page, 13);
    assert.match(answer.content, /05\/07\/2027/);
  });

  const tailStep = "Bước cuối: Nộp lệ phí và ký sổ nhận bằng tốt nghiệp tại Phòng Tổng hợp.";
  const procedureChunks: Evidence[] = [1, 2, 3].map((page) => ({
    id: `J${page}`,
    chunkId: `grad-proc-${page}`,
    documentId: "grad-proc",
    revisionId: "grad-proc-r1",
    title: "Quy trình nhận bằng tốt nghiệp",
    version: 1,
    page,
    pageEnd: page,
    section: `Bước ${page}`,
    scope: "Sinh viên đủ điều kiện tốt nghiệp",
    text: `Bước ${page}: Kiểm tra hồ sơ cá nhân. ` + "Chi tiết hướng dẫn thủ tục hành chính tại bàn tiếp nhận. ".repeat(55) + (page === 3 ? ` ${tailStep}` : ""),
    score: 1 - page * 0.01,
  }));
  const procDraft = {
    status: "answered" as const,
    claims: [{ text: "Sinh viên nộp lệ phí và ký sổ nhận bằng tốt nghiệp tại Phòng Tổng hợp.", evidence: [{ sourceId: "J3", quote: tailStep }] }],
    followUp: "",
  };
  const procVerdict = {
    complete: true,
    followUpSafe: true,
    requirements: [{ requirement: "nêu bước nhận bằng tốt nghiệp", addressed: true }],
    checks: [{ index: 0, supported: true, reason: "Supported by J3" }],
  };
  await withProvider([procDraft, procVerdict], async (calls) => {
    const answer = await groundAnswer("Quy trình nhận bằng tốt nghiệp như thế nào?", [], procedureChunks);
    assert.equal(calls(), 2);
    assert.equal(answer.status, "answered");
    assert.match(answer.content, /ký sổ nhận bằng/);
  });
});

test("broad overview/form queries allow documented scope caveats without falsely triggering unresolved_source_gap", () => {
  const formSource: Evidence = {
    ...evidence[0],
    title: "Đơn đề nghị hoãn thi và thi ghép học phần – PDF DTU",
    text: "Đơn đề nghị hoãn thi và thi ghép: điền mã học phần, lớp, lý do hoãn và nộp tại Phòng Tổng hợp của Trường đào tạo.",
  };
  const scopedOverviewDraft = {
    status: "answered" as const,
    claims: [{
      text: "Sinh viên điền mã học phần, lớp, lý do hoãn vào đơn và nộp tại Phòng Tổng hợp; mẫu đơn không nêu mức lệ phí riêng.",
      evidence: [{ sourceId: "S1", quote: formSource.text }],
    }],
    followUp: "",
  };
  assert.deepEqual(
    draftValidationIssues(scopedOverviewDraft, [formSource], "Thủ tục hoãn thi và thi ghép học phần như thế nào?"),
    [],
  );

  const deflectingDraft = {
    status: "answered" as const,
    claims: [{
      text: "Mẫu đơn chưa quy định rõ cách xử lý, bạn cần liên hệ Phòng Tổng hợp.",
      evidence: [{ sourceId: "S1", quote: formSource.text }],
    }],
    followUp: "",
  };
  assert.deepEqual(
    draftValidationIssues(deflectingDraft, [formSource], "Thủ tục hoãn thi và thi ghép học phần như thế nào?"),
    ["claim_0:unresolved_source_gap"],
  );

  const campusEnumDraft = {
    status: "answered" as const,
    claims: [
      {
        text: "Đại học Duy Tân có các cơ sở tại 254 Nguyễn Văn Linh, 03 Quang Trung và 120 Hoàng Minh Thảo.",
        evidence: [{ sourceId: "S1", quote: formSource.text }],
      },
      {
        text: "Tài liệu hiện có không nêu chi tiết phòng ban tại từng cơ sở.",
        evidence: [{ sourceId: "S1", quote: formSource.text }],
      },
    ],
    followUp: "",
  };
  assert.deepEqual(
    draftValidationIssues(campusEnumDraft, [formSource], "Đại học Duy Tân có những cơ sở đào tạo nào và địa chỉ ở đâu?"),
    [],
  );
  assert.deepEqual(
    draftValidationIssues(campusEnumDraft, [formSource], "Địa chỉ phòng khám ở đâu?"),
    ["claim_1:unresolved_source_gap"],
  );
});

test("groundAnswer preserves sampled multi-page order for dominant calendar docs and escalates partial/insufficient when LLM_HARD_MODEL is set", async () => {
  const pages: Evidence[] = [
    { ...evidence[0], id: "S2", chunkId: "p2", documentId: "cal", revisionId: "cal-r1", title: "Khung kế hoạch học tập năm học 2026–2027", page: 2, pageEnd: 2, section: "HK I", text: "Học kỳ I bắt đầu từ 07/09/2026.", score: 0.9 },
    { ...evidence[0], id: "S3", chunkId: "p3", documentId: "cal", revisionId: "cal-r1", title: "Khung kế hoạch học tập năm học 2026–2027", page: 3, pageEnd: 3, section: "HK II", text: "Học kỳ II bắt đầu từ 01/02/2027.", score: 0.85 },
    { ...evidence[0], id: "S4", chunkId: "p4", documentId: "cal", revisionId: "cal-r1", title: "Khung kế hoạch học tập năm học 2026–2027", page: 4, pageEnd: 4, section: "Học kỳ hè", text: "Học kỳ hè bắt đầu từ 05/07/2027.", score: 0.8 },
    { ...evidence[0], id: "S1", chunkId: "p1", documentId: "cal", revisionId: "cal-r1", title: "Khung kế hoạch học tập năm học 2026–2027", page: 1, pageEnd: 1, section: "khung ke hoach hoc tap nam hoc", text: "Quyết định ban hành khung kế hoạch học tập năm học 2026–2027.", score: 0.7 },
  ];
  const capturedOrder: number[][] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const messages = JSON.parse(raw).messages;
    const user = messages.findLast((m: { role: string }) => m.role === "user");
    const body = JSON.parse(typeof user.content === "string" ? user.content : user.content[0].text);
    if (body.EVIDENCE) capturedOrder.push(body.EVIDENCE.map((e: { page: number }) => e.page));
    const out = body.ALL_EVIDENCE
      ? { complete: true, followUpSafe: true, requirements: [], checks: [{ index: 0, supported: true, reason: "ok" }] }
      : { status: "answered", claims: [{ text: "Học kỳ I bắt đầu từ 07/09/2026.", evidence: [{ sourceId: "S2", quote: "Học kỳ I bắt đầu từ 07/09/2026." }] }], followUp: "" };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "ord", object: "chat.completion", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No test port");
  const oldUrl = process.env.SAVEGATE_BASE_URL;
  const oldKey = process.env.SAVEGATE_API_KEY;
  process.env.SAVEGATE_API_KEY = "qc-local-fixture";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
  try {
    const ans = await groundAnswer("Khung kế hoạch học tập năm học 2026–2027", [], pages);
    assert.equal(ans.status, "answered");
    assert.deepEqual(capturedOrder[0], [2, 3, 4, 1]);
  } finally {
    if (oldUrl === undefined) delete process.env.SAVEGATE_BASE_URL; else process.env.SAVEGATE_BASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SAVEGATE_API_KEY; else process.env.SAVEGATE_API_KEY = oldKey;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  const oldHard = process.env.LLM_HARD_MODEL;
  process.env.LLM_HARD_MODEL = "qwen/qwen3.8-max";
  try {
    await withProvider([{ status: "insufficient", claims: [], followUp: "Chưa rõ" }, draft(100), verdict(true)], async (calls) => {
      const recovered = await groundAnswer("Mức thử nghiệm bao nhiêu?", [], evidence);
      assert.equal(calls(), 3);
      assert.equal(recovered.status, "answered");
      assert.match(recovered.content, /100/);
    });
  } finally {
    if (oldHard === undefined) delete process.env.LLM_HARD_MODEL; else process.env.LLM_HARD_MODEL = oldHard;
  }
});
