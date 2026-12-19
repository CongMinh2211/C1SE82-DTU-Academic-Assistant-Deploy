// Black-box acceptance tests for R3 (low_lexical_overlap semantic rescue, unreplaced expired doc rescue, expand() synonym coverage).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const tempDir = mkdtempSync(path.join(tmpdir(), "dtu-multi-source-retrieval-"));
process.env.APP_DATA_DIR = tempDir;
delete process.env.DATABASE_URL;
delete process.env.RAG_LEXICAL_ONLY;

const { db } = await import("../db");
const { expand, retrieve } = await import("../rag/retrieve");
const { normalize } = await import("../rag/parser");
const { vectors, vectorIndex } = await import("../rag/vectors");
const { embeddingDimension } = await import("../config");

const connection = db();
const runtime = globalThis as unknown as {
  dtuEmbedder?: unknown;
  dtuVectors?: unknown;
  dtuVectorReady?: unknown;
};

function unitVec(cosineWithAxis0: number): number[] {
  const vec = new Array<number>(embeddingDimension).fill(0);
  const clamped = Math.max(-1, Math.min(1, cosineWithAxis0));
  vec[0] = clamped;
  vec[1] = Math.sqrt(Math.max(0, 1 - clamped * clamped));
  return vec;
}

// Stub the embedding extractor to return [1, 0, 0, ...] for queries so LibSQLVector yields exact cosine scores.
runtime.dtuEmbedder = Promise.resolve(async (texts: string[]) => ({
  tolist: () => texts.map(() => unitVec(1)),
  dispose: () => {},
}));

async function seedDoc(opts: {
  id: string;
  title: string;
  topic?: string;
  scope?: string;
  scopeKey?: string | null;
  issuedOn?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  chunks: { id: string; page: number; section?: string; text: string; cosine?: number }[];
}) {
  await connection
    .prepare(
      "INSERT OR REPLACE INTO documents(id,title,topic,source_kind,scope,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
    )
    .run(opts.id, opts.title, opts.topic ?? "Học vụ", "upload", opts.scope ?? "Sinh viên DTU", `${opts.id}-rev`, "2026-01-01", "2026-01-01");
  await connection
    .prepare(
      "INSERT OR REPLACE INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,issued_on,effective_from,effective_until,scope_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      `${opts.id}-rev`,
      opts.id,
      1,
      `sha-${opts.id}`,
      "doc.pdf",
      "application/pdf",
      opts.title,
      opts.scope ?? "Sinh viên DTU",
      `https://files01.duytan.edu.vn/${opts.id}.pdf`,
      "published",
      "2026-01-01",
      opts.issuedOn ?? null,
      opts.effectiveFrom ?? "2020-01-01",
      opts.effectiveUntil ?? "2099-12-31",
      opts.scopeKey ?? null,
    );

  const vectorIds: string[] = [];
  const vectorValues: number[][] = [];
  const vectorMeta: { revisionId: string; documentId: string; page: number }[] = [];

  for (const c of opts.chunks) {
    const norm = normalize(`${opts.title}\n${c.section ?? ""}\n${c.text}`);
    await connection
      .prepare(
        "INSERT OR REPLACE INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)",
      )
      .run(c.id, `${opts.id}-rev`, opts.id, c.page, c.page, c.section ?? "", c.text, norm, "{}");
    await connection.prepare("INSERT OR REPLACE INTO chunks_fts(id,text) VALUES(?,?)").run(c.id, norm);
    if (typeof c.cosine === "number") {
      vectorIds.push(c.id);
      vectorValues.push(unitVec(c.cosine));
      vectorMeta.push({ revisionId: `${opts.id}-rev`, documentId: opts.id, page: c.page });
    }
  }

  if (vectorIds.length) {
    const store = await vectors();
    await store.upsert({
      indexName: vectorIndex,
      ids: vectorIds,
      vectors: vectorValues,
      metadata: vectorMeta,
    });
  }
}

async function clearDoc(id: string) {
  await connection.prepare("DELETE FROM chunks_fts WHERE id LIKE ?").run(`${id}-%`);
  await connection.prepare("DELETE FROM chunks WHERE document_id=?").run(id);
  await connection.prepare("DELETE FROM revisions WHERE document_id=?").run(id);
  await connection.prepare("DELETE FROM documents WHERE id=?").run(id);
}

test.after(async () => {
  await (runtime.dtuVectors as { disconnect?: () => Promise<void> } | undefined)?.disconnect?.();
  runtime.dtuEmbedder = undefined;
  runtime.dtuVectors = undefined;
  runtime.dtuVectorReady = undefined;
  await connection.close();
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    /* ignore transient Windows file handle lock */
  }
});

test("R3: low_lexical_overlap rescues semanticScore >= 0.74 with 1 lexical hit and >= 0.77 overall while enforcing scope guards", async () => {
  await seedDoc({
    id: "sem-75-lex1",
    title: "Hướng dẫn hồ sơ tài chính sinh viên",
    chunks: [
      {
        id: "sem-75-lex1-c1",
        page: 1,
        text: "Nội dung minh họa zzzalpha chỉ trùng duy nhất một từ khóa đặc trưng.",
        cosine: 0.75,
      },
    ],
  });
  await seedDoc({
    id: "sem-78-lex0",
    title: "Tài liệu quy chế nội bộ",
    chunks: [
      {
        id: "sem-78-lex0-c1",
        page: 1,
        text: "Văn bản hướng dẫn quy trình học vụ dành cho người học tại trường.",
        cosine: 0.78,
      },
    ],
  });
  await seedDoc({
    id: "sem-72-lex1",
    title: "Tài liệu lưu trữ khác",
    chunks: [
      {
        id: "sem-72-lex1-c1",
        page: 1,
        text: "Đoạn ghi chú zzzalpha có điểm ngữ nghĩa thấp hơn ngưỡng giải cứu.",
        cosine: 0.72,
      },
    ],
  });
  await seedDoc({
    id: "sem-75-lex0",
    title: "Văn bản tham khảo",
    chunks: [
      {
        id: "sem-75-lex0-c1",
        page: 1,
        text: "Đoạn văn bản mẫu hoàn toàn tách biệt không trùng từ nào.",
        cosine: 0.75,
      },
    ],
  });
  // Scope-guarded docs with high semantic score (0.85) must still be rejected on mismatch
  await seedDoc({
    id: "sem-tuition-k28",
    title: "Thông báo học phí khóa K28 năm học 2024-2025",
    topic: "Học phí",
    chunks: [
      {
        id: "sem-tuition-k28-c1",
        page: 1,
        text: "Biểu học phí zzzalpha áp dụng riêng cho sinh viên khóa K28.",
        cosine: 0.85,
      },
    ],
  });
  await seedDoc({
    id: "sem-grad-only",
    title: "Thông báo tuyển sinh trình độ thạc sĩ",
    chunks: [
      {
        id: "sem-grad-only-c1",
        page: 1,
        text: "Quy trình zzzalpha dành cho học viên cao học thạc sĩ.",
        cosine: 0.85,
      },
    ],
  });

  try {
    const hits = await retrieve("Sinh viên năm 2 hỏi zzzalpha qqqbeta học phí K31", "hybrid");
    const hitDocs = new Set(hits.map((h) => h.documentId));

    assert.equal(hitDocs.has("sem-75-lex1"), true, "expected semanticScore >= 0.74 && lexicalHits >= 1 to be rescued");
    assert.equal(hitDocs.has("sem-78-lex0"), true, "expected semanticScore >= 0.77 with 0 lexical hits to be rescued");
    assert.equal(hitDocs.has("sem-72-lex1"), false, "expected semanticScore 0.72 && lexicalHits 1 to remain dropped");
    assert.equal(hitDocs.has("sem-75-lex0"), false, "expected semanticScore 0.75 && lexicalHits 0 to remain dropped");
    assert.equal(hitDocs.has("sem-tuition-k28"), false, "tuition_cohort_mismatch guard must reject K28 for K31 query");
    assert.equal(hitDocs.has("sem-grad-only"), false, "education_level guard must reject thạc sĩ notice for undergraduate query");
  } finally {
    for (const id of ["sem-75-lex1", "sem-78-lex0", "sem-72-lex1", "sem-75-lex0", "sem-tuition-k28", "sem-grad-only"]) {
      await clearDoc(id);
    }
  }
});

test("R3: expired docs rescue safely when unreplaced (scope_key or titleScore >= 0.025) and stay excluded when newer active doc matches", async () => {
  // Case A: Expired doc with non-null scope_key and NO newer active doc in that scope_key -> rescued
  await seedDoc({
    id: "exp-card-old",
    title: "Hướng dẫn cấp lại thẻ sinh viên",
    scopeKey: "student-card-guide",
    issuedOn: "2021-06-01",
    effectiveUntil: "2022-12-31",
    chunks: [
      {
        id: "exp-card-old-c1",
        page: 1,
        text: "Khi mất thẻ sinh viên, liên hệ Phòng Công tác Sinh viên để làm thủ tục cấp lại thẻ.",
      },
    ],
  });

  // Case B: Expired doc with scope_key=null and titleScore >= 0.025 -> rescued when no active doc matches
  await seedDoc({
    id: "exp-conduct-old",
    title: "Quy định đánh giá điểm rèn luyện sinh viên",
    scopeKey: null,
    issuedOn: "2021-05-01",
    effectiveUntil: "2022-12-31",
    chunks: [
      {
        id: "exp-conduct-old-c1",
        page: 1,
        text: "Sinh viên được chấm điểm rèn luyện theo khung 100 điểm mỗi học kỳ.",
      },
    ],
  });

  try {
    const cardBefore = await retrieve("Mất thẻ sinh viên làm lại ở đâu?", "lexical");
    assert.equal(cardBefore.some((r) => r.documentId === "exp-card-old"), true, "unreplaced expired scope_key doc should be rescued");

    const conductBefore = await retrieve("Quy định điểm rèn luyện sinh viên như thế nào?", "lexical");
    assert.equal(conductBefore.some((r) => r.documentId === "exp-conduct-old"), true, "unreplaced expired doc with title match >= 0.025 should be rescued");

    // Now publish a newer active doc under the same scope_key -> expired doc MUST be excluded
    await seedDoc({
      id: "act-card-new",
      title: "Hướng dẫn cấp lại thẻ sinh viên mới 2026",
      scopeKey: "student-card-guide",
      issuedOn: "2026-08-01",
      effectiveUntil: "2099-12-31",
      chunks: [
        {
          id: "act-card-new-c1",
          page: 1,
          text: "Sinh viên đăng ký cấp lại thẻ sinh viên trực tuyến trên myDTU và nhận tại Phòng CTSV.",
        },
      ],
    });

    const cardAfter = await retrieve("Mất thẻ sinh viên làm lại ở đâu?", "lexical");
    assert.equal(cardAfter.some((r) => r.documentId === "act-card-new"), true);
    assert.equal(cardAfter.some((r) => r.documentId === "exp-card-old"), false, "expired doc must be excluded once active replacement matches");

    // Agentic-chat invariant: active K37 doc vs expired obsolete doc with same content -> obsolete must stay excluded
    await seedDoc({
      id: "active-k37",
      title: "Chuyên đề K37",
      scopeKey: null,
      effectiveUntil: "2099-12-31",
      chunks: [{ id: "active-k37-c1", page: 1, text: "Chuyên đề hổ phách K37 có 4 buổi." }],
    });
    await seedDoc({
      id: "obsolete-k37",
      title: "obsolete",
      scopeKey: null,
      effectiveUntil: "2021-12-31",
      chunks: [{ id: "obsolete-k37-c1", page: 1, text: "Chuyên đề hổ phách K37 có 90 buổi." }],
    });

    const k37Res = await retrieve("Chuyên đề hổ phách K37", "lexical");
    assert.equal(k37Res.some((r) => r.documentId === "active-k37"), true);
    assert.equal(k37Res.some((r) => r.documentId === "obsolete-k37"), false, "obsolete expired doc must stay excluded when active doc matches");

    // Unreplaced expired doc with non-null scope_key must still rescue even when unrelated active doc shares generic keyword
    await seedDoc({
      id: "exp-hbkkht-old",
      title: "Quy định học bổng khuyến khích học tập",
      scopeKey: "hbkkht-policy",
      issuedOn: "2021-09-01",
      effectiveUntil: "2022-12-31",
      chunks: [
        {
          id: "exp-hbkkht-old-c1",
          page: 1,
          text: "Học bổng khuyến khích học tập xét theo điểm trung bình học kỳ và rèn luyện.",
        },
      ],
    });
    await seedDoc({
      id: "corp-scholarship-2026",
      title: "Thông báo học bổng doanh nghiệp 2026",
      scopeKey: "corp-scholarship-2026",
      issuedOn: "2026-09-01",
      effectiveUntil: "2099-12-31",
      chunks: [
        {
          id: "corp-scholarship-2026-c1",
          page: 1,
          text: "Học bổng doanh nghiệp tài trợ sinh viên năm 2026 có hoàn cảnh khó khăn.",
        },
      ],
    });
    const hbRes = await retrieve("Học bổng khuyến khích học tập xét thế nào?", "lexical");
    assert.equal(
      hbRes.some((r) => r.documentId === "exp-hbkkht-old"),
      true,
      "unreplaced expired scope_key doc (hbkkht-policy) must rescue even when unrelated active doc shares 'học bổng'",
    );
  } finally {
    for (const id of ["exp-card-old", "exp-conduct-old", "act-card-new", "active-k37", "obsolete-k37", "exp-hbkkht-old", "corp-scholarship-2026"]) {
      await clearDoc(id);
    }
  }
});

test("R3: expand() covers diverse DTU KB topic synonyms", () => {
  const cases: { query: string; expectedTokens: RegExp }[] = [
    { query: "Mất thẻ sinh viên làm lại ở đâu?", expectedTokens: /the sinh vien|cap lai|ctsv/ },
    { query: "Điều kiện nhận học bổng?", expectedTokens: /hoc bong/ },
    { query: "Cách tính điểm rèn luyện?", expectedTokens: /ren luyen/ },
    { query: "Thủ tục chuyển ngành hoặc chuyển lớp?", expectedTokens: /chuyen nganh|quy dinh 3197/ },
    { query: "Rút học phần điểm W và R khác nhau sao?", expectedTokens: /rut|huy bo dang ky|diem [wr]/ },
    { query: "Miễn giảm học phí cho sinh viên?", expectedTokens: /mien giam/ },
    { query: "Mở lớp đăng ký học phần tín chỉ?", expectedTokens: /dang ky hoc phan|tin chi/ },
    { query: "Xét tốt nghiệp cần gì?", expectedTokens: /tot nghiep|dieu kien/ },
    { query: "Bảo lưu kết quả hay thôi học?", expectedTokens: /bao luu|thoi hoc/ },
    { query: "Đăng ký KTX hoặc khai báo ngoại trú?", expectedTokens: /ngoai tru|ky tuc xa|ktx/ },
    { query: "Thủ tục mượn phòng hội trường cơ sở vật chất?", expectedTokens: /muon phong|co so vat chat|hoi truong/ },
    { query: "Quên mật khẩu tài khoản myDTU và email trường?", expectedTokens: /mydtu|email|mat khau/ },
  ];

  for (const tc of cases) {
    const expanded = expand(tc.query);
    assert.match(expanded, tc.expectedTokens, `expand("${tc.query}") -> "${expanded}"`);
  }

  // "bộ môn" must not falsely trigger "bo mon" (drop course) withdrawal expansion
  const headOfDept = expand("Trưởng bộ môn Kỹ thuật phần mềm là ai?");
  assert.doesNotMatch(headOfDept, /\b(?:rut hoc phan|diem w|diem r)\b/, `unexpected withdrawal expansion: "${headOfDept}"`);
  assert.match(expand("bỏ môn này được không"), /rut|huy bo dang ky/);
  assert.match(expand("rút học phần"), /rut|huy bo dang ky|diem [wr]/);
});
