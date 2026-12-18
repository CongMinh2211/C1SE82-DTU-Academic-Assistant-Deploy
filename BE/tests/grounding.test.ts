// Mục đích file: Kiểm thử: Chặn khẳng định không có nguồn hoặc mã nguồn trích dẫn không hợp lệ.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import {
  buildVerificationPayload,
  draftSchema,
  draftValidationIssues,
  groundAnswer,
  validateDraft,
} from "../../BE/rag/answer";
import { officialUrl, publicAddress, publicWebUrl, isUniversityUrl } from "../../BE/official-web";
import { scoreTitleMatch, type Evidence } from "../../BE/rag/retrieve";
const evidence: Evidence[] = [
  {
    id: "S1",
    chunkId: "chunk",
    documentId: "TL03",
    revisionId: "v1",
    title: "Official source",
    version: 1,
    page: 2,
    pageEnd: 2,
    section: "5",
    text: "19 tín chỉ, không tính 01 tín chỉ Giáo dục thể chất.",
    scope: "HKI 2026–2027",
    score: 1,
  },
];
// Từ chối ý trả lời không có nguồn hoặc dùng mã nguồn không tồn tại.
test("invented source IDs and uncited claims are rejected", () => {
  const value = draftSchema.parse({
    status: "answered",
    claims: [{ text: "19 tín chỉ", evidence: [{ sourceId: "invented" }] }],
    followUp: "",
  });
  assert.equal(validateDraft(value, evidence), false);
  value.claims[0].evidence = [];
  assert.equal(validateDraft(value, evidence), false);
  value.claims[0].evidence = [{ sourceId: "S1" }];
  assert.equal(validateDraft(value, evidence), true);
});
// Phản hồi khi thiếu nguồn không được kèm khẳng định hoặc liên kết tự tạo.
test("fallback cannot carry factual answer claims or invented links", () => {
  assert.equal(
    validateDraft(
      {
        status: "insufficient",
        claims: [{ text: "Guess", evidence: [{ sourceId: "S1" }] }],
        followUp: "",
      },
      evidence,
    ),
    false,
  );
  assert.equal(
    validateDraft(
      {
        status: "answered",
        claims: [
          { text: "Go https://evil.example", evidence: [{ sourceId: "S1" }] },
        ],
        followUp: "",
      },
      evidence,
    ),
    false,
  );
});
// Kiểm tra lớp tải nguồn từ chối URL có thông tin đăng nhập hoặc địa chỉ giả, không an toàn.
test("official web fetching rejects credentials, lookalike domains, IPs, ports and insecure URLs", () => {
  for (const url of [
    "http://duytan.edu.vn",
    "https://duytan.edu.vn.evil.example",
    "https://evilduytan.edu.vn",
    "https://localhost",
    "https://127.0.0.1",
    "https://duytan.edu.vn:8443",
    "https://user:pass@duytan.edu.vn",
    "file:///etc/passwd",
  ])
    assert.throws(() => officialUrl(url));
  assert.equal(
    officialUrl("https://courses.duytan.edu.vn/path#x").href,
    "https://courses.duytan.edu.vn/path",
  );
});
// Chặn các địa chỉ mạng nội bộ và địa chỉ dành riêng khi phân giải DNS.
test("DNS guard blocks internal and reserved addresses, including IPv4-mapped IPv6", () => {
  for (const ip of [
    "127.0.0.1",
    "0.0.0.0",
    "10.0.0.2",
    "192.168.1.1",
    "172.16.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress("8.8.8.8"), true);
});
// Nguồn công khai không được giả mạo miền DTU và vẫn phải qua kiểm tra URL.
test("related public articles keep URL protection and cannot impersonate an official DTU domain", () => {
  for (const value of ["http://example.com", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://user:pass@example.com", "https://example.com:8443", "https://service.internal"])
    assert.throws(() => publicWebUrl(value));
  assert.equal(publicWebUrl("https://tuoitre.vn/article.htm#section").href, "https://tuoitre.vn/article.htm");
  assert.equal(isUniversityUrl("https://tuyensinh.duytan.edu.vn/path"), true);
  assert.equal(isUniversityUrl("https://evilduytan.edu.vn/path"), false);
  assert.equal(isUniversityUrl("https://duytan.edu.vn.evil.example/path"), false);
});

test("bare domain or http DTU URL verbatim in cited source allows canonical https URL while invented URLs stay rejected", () => {
  const withBareDomain: Evidence[] = [
    { ...evidence[0], text: "Sinh viên truy cập cổng mydtu.duytan.edu.vn để đăng ký học phần." },
  ];
  const withHttpUrl: Evidence[] = [
    { ...evidence[0], text: "Truy cập http://mydtu.duytan.edu.vn/sites/index.aspx để đăng nhập." },
  ];
  assert.equal(
    validateDraft(
      {
        status: "answered",
        claims: [{ text: "Truy cập https://mydtu.duytan.edu.vn để đăng ký.", evidence: [{ sourceId: "S1" }] }],
        followUp: "",
      },
      withBareDomain,
    ),
    true,
  );
  assert.equal(
    validateDraft(
      {
        status: "answered",
        claims: [{ text: "Truy cập https://mydtu.duytan.edu.vn/sites/index.aspx để đăng nhập.", evidence: [{ sourceId: "S1" }] }],
        followUp: "",
      },
      withHttpUrl,
    ),
    true,
  );
  assert.equal(
    validateDraft(
      {
        status: "answered",
        claims: [{ text: "Truy cập https://fake.duytan.edu.vn để đăng ký.", evidence: [{ sourceId: "S1" }] }],
        followUp: "",
      },
      withBareDomain,
    ),
    false,
  );
});

test("scoreTitleMatch boosts exact month/year rounds and rejects mismatched months", () => {
  const q = "Điều kiện công nhận tốt nghiệp đợt tháng 9/2026 là gì?";
  const sep = scoreTitleMatch(q, "Thông báo 1039/TB-ĐHDT – Kế hoạch tốt nghiệp tháng 9/2026 (PDF DTU)");
  const dec = scoreTitleMatch(q, "Kế hoạch thực tập tốt nghiệp tháng 12/2026 Trường Du lịch");
  assert.ok(sep >= 0.12, `expected strong score for Sep 2026, got ${sep}`);
  assert.equal(dec, 0);
  const tet = scoreTitleMatch("Còn lịch nghỉ Tết năm học 2026-2027 thì sao?", "Khung kế hoạch học tập năm học 2026–2027");
  assert.ok(tet >= 0.04, `expected calendar title boost for Tet holiday query, got ${tet}`);
});

test("R1: duytan.edu.vn URL from uncited different-revision document fails draftValidationIssues while same-doc/revision passes and synthetic web/curated revisions are rejected", () => {
  const doc1Page1: Evidence = {
    ...evidence[0],
    id: "S1",
    chunkId: "doc1-p1",
    documentId: "doc1",
    revisionId: "rev1",
    url: "https://files01.duytan.edu.vn/doc1.pdf",
    text: "Hướng dẫn thủ tục học vụ tại Đại học Duy Tân.",
  };
  const doc1Page2: Evidence = {
    ...evidence[0],
    id: "S2",
    chunkId: "doc1-p2",
    documentId: "doc1",
    revisionId: "rev1",
    page: 3,
    pageEnd: 3,
    url: "https://files01.duytan.edu.vn/doc1.pdf",
    text: "Biểu mẫu nộp tại https://portal.duytan.edu.vn/form-a.",
  };
  const doc2Other: Evidence = {
    ...evidence[0],
    id: "S3",
    chunkId: "doc2-p1",
    documentId: "doc2",
    revisionId: "rev2",
    url: "https://khaothi.duytan.edu.vn/phuc-khao",
    text: "Thông báo khác tại https://khaothi.duytan.edu.vn/phuc-khao.",
  };

  // Uncited different-revision DTU URL must fail draftValidationIssues.
  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [
          {
            text: "Xem hướng dẫn tại https://khaothi.duytan.edu.vn/phuc-khao để nộp đơn.",
            evidence: [{ sourceId: "S1", quote: doc1Page1.text }],
          },
        ],
        followUp: "",
      },
      [doc1Page1, doc2Other],
    ),
    ["claim_0:url_not_in_cited_sources"],
  );

  // Same published document and revision (different page chunk) is allowed.
  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [
          {
            text: "Biểu mẫu nộp tại https://portal.duytan.edu.vn/form-a theo hướng dẫn.",
            evidence: [{ sourceId: "S1", quote: doc1Page1.text }],
          },
        ],
        followUp: "",
      },
      [doc1Page1, doc1Page2],
    ),
    [],
  );

  // Synthetic "web" and "curated" revisionIds must NOT cross-share URLs across unrelated sources.
  const web1: Evidence = {
    ...evidence[0],
    id: "W1",
    chunkId: "web:1",
    documentId: "web",
    revisionId: "web",
    url: "https://duytan.edu.vn/page-1",
    text: "Nội dung web 1.",
  };
  const web2: Evidence = {
    ...evidence[0],
    id: "W2",
    chunkId: "web:2",
    documentId: "web",
    revisionId: "web",
    url: "https://duytan.edu.vn/page-2",
    text: "Nội dung web 2.",
  };
  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [
          {
            text: "Tham khảo https://duytan.edu.vn/page-2 để biết thêm.",
            evidence: [{ sourceId: "W1", quote: web1.text }],
          },
        ],
        followUp: "",
      },
      [web1, web2],
    ),
    ["claim_0:url_not_in_cited_sources"],
  );

  const curated1: Evidence = {
    ...evidence[0],
    id: "C1",
    chunkId: "curated:1",
    documentId: "curated",
    revisionId: "curated",
    url: "https://duytan.edu.vn/curated-1",
    text: "Nguồn biên tập 1.",
  };
  const curated2: Evidence = {
    ...evidence[0],
    id: "C2",
    chunkId: "curated:2",
    documentId: "curated",
    revisionId: "curated",
    url: "https://duytan.edu.vn/curated-2",
    text: "Nguồn biên tập 2.",
  };
  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [
          {
            text: "Tham khảo https://duytan.edu.vn/curated-2 để biết thêm.",
            evidence: [{ sourceId: "C1", quote: curated1.text }],
          },
        ],
        followUp: "",
      },
      [curated1, curated2],
    ),
    ["claim_0:url_not_in_cited_sources"],
  );
});

test("R1: draft.followUp with an uncited URL when status is answered is rejected", () => {
  const doc1: Evidence = {
    ...evidence[0],
    id: "S1",
    documentId: "doc1",
    revisionId: "rev1",
    url: "https://files01.duytan.edu.vn/doc1.pdf",
    text: "Quy định học vụ tại Đại học Duy Tân.",
  };
  const doc2: Evidence = {
    ...evidence[0],
    id: "S2",
    chunkId: "doc2-c1",
    documentId: "doc2",
    revisionId: "rev2",
    url: "https://other.duytan.edu.vn/unrelated",
    text: "Tài liệu khác.",
  };

  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [{ text: "Quy định học vụ áp dụng cho sinh viên.", evidence: [{ sourceId: "S1", quote: doc1.text }] }],
        followUp: "Bạn có thể xem thêm tại https://other.duytan.edu.vn/unrelated.",
      },
      [doc1, doc2],
    ),
    ["followUp_url_not_in_cited_sources"],
  );

  assert.deepEqual(
    draftValidationIssues(
      {
        status: "answered",
        claims: [{ text: "Quy định học vụ áp dụng cho sinh viên.", evidence: [{ sourceId: "S1", quote: doc1.text }] }],
        followUp: "Xem bản gốc tại https://files01.duytan.edu.vn/doc1.pdf.",
      },
      [doc1, doc2],
    ),
    [],
  );
});

test("R1: buildVerificationPayload exposes citedUrls on URL claims while omitting url when claims have no URLs", () => {
  const cited: Evidence = {
    ...evidence[0],
    id: "S1",
    documentId: "doc1",
    revisionId: "rev1",
    url: "https://mydtu.duytan.edu.vn/guide",
    text: "Sinh viên đăng nhập https://mydtu.duytan.edu.vn/guide để đăng ký.",
  };
  const uncitedOther: Evidence = {
    ...evidence[0],
    id: "S2",
    chunkId: "c2",
    documentId: "doc2",
    revisionId: "rev2",
    url: "https://other.duytan.edu.vn/other",
    text: "Trang khác.",
  };
  const windows = new Map([
    [cited.id, cited.text],
    [uncitedOther.id, uncitedOther.text],
  ]);

  const withoutUrl = buildVerificationPayload(
    {
      status: "answered",
      claims: [{ text: "Sinh viên đăng ký theo hướng dẫn.", evidence: [{ sourceId: "S1", quote: cited.text }] }],
      followUp: "",
    },
    [cited, uncitedOther],
    windows,
    "Đăng ký thế nào?",
    "Đăng ký thế nào?",
  );
  assert.equal("url" in withoutUrl.ALL_EVIDENCE[0], false);
  assert.equal("url" in withoutUrl.ALL_EVIDENCE[1], false);
  assert.equal("citedUrls" in withoutUrl.claims[0], false);

  const withUrl = buildVerificationPayload(
    {
      status: "answered",
      claims: [
        {
          text: "Sinh viên truy cập https://mydtu.duytan.edu.vn/guide. để đăng ký.",
          evidence: [{ sourceId: "S1", quote: cited.text }],
        },
        {
          text: "Không có URL ở khẳng định này.",
          evidence: [{ sourceId: "S1", quote: cited.text }],
        },
      ],
      followUp: "",
    },
    [cited, uncitedOther],
    windows,
    "Đăng ký thế nào?",
    "Đăng ký thế nào?",
  );
  assert.equal(withUrl.ALL_EVIDENCE[0].url, "https://mydtu.duytan.edu.vn/guide");
  assert.equal("url" in withUrl.ALL_EVIDENCE[1], false);
  assert.deepEqual((withUrl.claims[0] as { citedUrls?: string[] }).citedUrls, [
    "https://mydtu.duytan.edu.vn/guide",
  ]);
  assert.equal("citedUrls" in withUrl.claims[1], false);
});

test("R1: clean() does not silently attach unrelated DTU sources and verifier requires both cited link and passage support", async () => {
  const doc1: Evidence = {
    ...evidence[0],
    id: "S1",
    chunkId: "doc1-p1",
    documentId: "doc1",
    revisionId: "rev1",
    url: "https://files01.duytan.edu.vn/doc1.pdf",
    text: "Quy trình đăng ký học phần gồm 3 bước trên cổng trường.",
  };
  const doc1Page2: Evidence = {
    ...evidence[0],
    id: "S2",
    chunkId: "doc1-p2",
    documentId: "doc1",
    revisionId: "rev1",
    page: 3,
    pageEnd: 3,
    url: "https://files01.duytan.edu.vn/doc1.pdf",
    text: "Trang tra cứu chính thức là https://mydtu.duytan.edu.vn/sites/index.aspx.",
  };
  const doc2Other: Evidence = {
    ...evidence[0],
    id: "S3",
    chunkId: "doc2-p1",
    documentId: "doc2",
    revisionId: "rev2",
    url: "https://khaothi.duytan.edu.vn/unrelated",
    text: "Lịch khảo thí tại https://khaothi.duytan.edu.vn/unrelated.",
  };

  const capturedRequests: { systemPrompt: string; body: Record<string, unknown> }[] = [];
  let queue: unknown[] = [];
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const parsed = JSON.parse(raw);
    const messages = parsed.messages as { role: string; content: string | { text: string }[] }[];
    const systemMsg = messages.find((m) => m.role === "system");
    const userMsg = messages.findLast((m) => m.role === "user");
    const systemPrompt = typeof systemMsg?.content === "string" ? systemMsg.content : "";
    const userText = typeof userMsg?.content === "string" ? userMsg.content : userMsg?.content?.[0]?.text ?? "{}";
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(userText);
    } catch {
      /* ignore */
    }
    capturedRequests.push({ systemPrompt, body });
    const next = queue.shift() ?? null;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "r1-test",
        object: "chat.completion",
        created: 1,
        model: "r1-model",
        choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(next) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No test port");
  const oldUrl = process.env.SAVEGATE_BASE_URL;
  const oldKey = process.env.SAVEGATE_API_KEY;
  process.env.SAVEGATE_API_KEY = "r1-fixture";
  process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

  try {
    // Scenario 1: draft cites S1 while using S3's unrelated duytan.edu.vn URL -> clean() must NOT attach S3,
    // draftValidationIssues catches claim_0:url_not_in_cited_sources, and groundAnswer repairs or rejects.
    capturedRequests.length = 0;
    queue = [
      {
        status: "answered",
        claims: [
          {
            text: "Xem tại https://khaothi.duytan.edu.vn/unrelated để biết chi tiết.",
            evidence: [{ sourceId: "S1", quote: doc1.text }],
          },
        ],
        followUp: "",
      },
      {
        status: "answered",
        claims: [
          {
            text: "Xem tại https://khaothi.duytan.edu.vn/unrelated để biết chi tiết.",
            evidence: [{ sourceId: "S1", quote: doc1.text }],
          },
        ],
        followUp: "",
      },
    ];
    const rejected = await groundAnswer("Đăng ký học phần thế nào?", [], [doc1, doc2Other]);
    assert.equal(rejected.status, "insufficient");
    assert.equal(rejected.reason, "invalid_evidence");
    assert.ok(rejected.validationErrors?.includes("claim_0:url_not_in_cited_sources"));
    assert.deepEqual(rejected.citations, []);
    assert.doesNotMatch(rejected.content, /khaothi\.duytan\.edu\.vn/);

    // Scenario 2: draft cites S1 while using URL from same-document/revision S2 -> clean() attaches S2 (up to <4),
    // verification payload carries citedUrls and S2's url, and verifier instructions require both link & passage support.
    capturedRequests.length = 0;
    queue = [
      {
        status: "answered",
        claims: [
          {
            text: "Đăng nhập https://mydtu.duytan.edu.vn/sites/index.aspx để thực hiện 3 bước.",
            evidence: [
              { sourceId: "S1", quote: doc1.text },
              { sourceId: "S1", passage: true },
              { sourceId: "S1", quote: "3 bước trên cổng trường." },
            ],
          },
        ],
        followUp: "",
      },
      {
        complete: true,
        followUpSafe: true,
        requirements: [{ requirement: "nêu quy trình đăng ký học phần", addressed: true }],
        checks: [{ index: 0, supported: true, reason: "Link and passage support claim." }],
      },
    ];
    const accepted = await groundAnswer("Đăng ký học phần thế nào?", [], [doc1, doc1Page2, doc2Other]);
    assert.equal(accepted.status, "answered");
    assert.ok(accepted.citations.some((c) => c.chunkId === "doc1-p2"), "expected same-revision donor S2 attached as 4th evidence item");
    const verifyCall = capturedRequests.find((req) => Boolean(req.body.ALL_EVIDENCE));
    assert.ok(verifyCall, "expected verifier call");
    assert.match(verifyCall.systemPrompt, /BOTH the cited link \(url\) and the cited passage \(citedExcerpts\)/i);
    assert.match(verifyCall.systemPrompt, /citedSourceIds/i);
    const verifyClaims = verifyCall.body.claims as { citedUrls?: string[] }[];
    assert.deepEqual(verifyClaims[0].citedUrls, ["https://mydtu.duytan.edu.vn/sites/index.aspx"]);
    const allEv = verifyCall.body.ALL_EVIDENCE as { id: string; url?: string }[];
    assert.equal(allEv.find((e) => e.id === "S2")?.url, "https://files01.duytan.edu.vn/doc1.pdf");
    assert.equal(allEv.find((e) => e.id === "S3")?.url, undefined);
  } finally {
    if (oldUrl === undefined) delete process.env.SAVEGATE_BASE_URL;
    else process.env.SAVEGATE_BASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SAVEGATE_API_KEY;
    else process.env.SAVEGATE_API_KEY = oldKey;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
