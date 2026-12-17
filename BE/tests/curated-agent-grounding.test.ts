import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Turn } from "../rag/dialogue";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-curated-agent-test-"));
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";
for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];

const { db } = await import("../sqlite");
const { answerQuestion } = await import("../rag/answer");
const { normalize } = await import("../rag/parser");

const database = db();

type RecordedDraftCall = {
  question: string;
  resolvedQuestion: string;
  evidenceIds: string[];
  evidenceUrls: string[];
  evidenceTitles: string[];
};

const draftCalls: RecordedDraftCall[] = [];
let planCalls = 0;

function pickPlan(question: string) {
  const q = normalize(question);
  if (q.includes("kltn")) {
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "KLTN", cohort: "", major: "", program: "", academicYear: "2026" },
      resolvedQuestion: "Điều kiện làm KLTN đợt tháng 12/2026",
      searchQueries: ["điều kiện làm KLTN đợt tháng 12/2026 Thông báo 1411"],
    };
  }
  if (q.includes("thang 9/2026") || q.includes("thang 09/2026") || q.includes("thang 9")) {
    return {
      mode: "lookup",
      relation: "update",
      tool: "documents",
      reply: "",
      context: { topic: "tốt nghiệp", cohort: "", major: "", program: "", academicYear: "2026" },
      resolvedQuestion: "Điều kiện xét tốt nghiệp đợt tháng 9/2026",
      searchQueries: ["điều kiện xét tốt nghiệp đợt tháng 9/2026 Thông báo 1039"],
    };
  }
  if (q.includes("45 ngay")) {
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "học phí trễ hạn", cohort: "", major: "", program: "", academicYear: "2026-2027" },
      resolvedQuestion: "Đóng học phí HK1 2026-2027 trễ 45 ngày bị phạt bao nhiêu tiền",
      searchQueries: ["đóng học phí trễ hạn 45 ngày Điều 11 Quyết định 4792"],
    };
  }
  if (q.includes("phuc khao")) {
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "phúc khảo KTHP", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Hạn nộp đơn xem lại bài thi KTHP",
      searchQueries: ["bài thi KTHP hạn nộp đơn xem lại Điều 26 Quyết định 300"],
    };
  }
  if (q.includes("2026")) {
    return {
      mode: "lookup",
      relation: "update",
      tool: "documents",
      reply: "",
      context: { topic: "xếp loại học lực", cohort: "khóa tuyển sinh năm 2026", major: "", program: "", academicYear: "2026-2027" },
      resolvedQuestion: "Xếp loại học lực khóa tuyển sinh năm 2026 theo thang điểm 4",
      searchQueries: ["xếp loại học lực khóa 2026 Thông tư 56/2026"],
    };
  }
  if (q.includes("xep loai") && q.includes("k29")) {
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "xếp loại học lực", cohort: "K29", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Xếp loại học lực sinh viên K29 theo quy định DTU",
      searchQueries: ["xếp loại học lực K29 Quyết định 300"],
    };
  }
  if (q.includes("bat buoc")) {
    return {
      mode: "lookup",
      relation: "update",
      tool: "documents",
      reply: "",
      context: { topic: "rớt môn", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Rớt môn bắt buộc bị điểm F thì học lại thế nào",
      searchQueries: ["học lại môn bắt buộc bị điểm F Quy định 3197"],
    };
  }
  if (q.includes("rot mot hoc phan")) {
    return {
      mode: "support",
      relation: "new",
      tool: "dialogue",
      reply: "Bạn có thể lập kế hoạch ôn tập và hỏi cố vấn.",
      context: { topic: "rớt học phần", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Sinh viên vừa rớt một học phần trong kỳ này cần xử lý thế nào",
      searchQueries: ["rớt học phần học lại Quy định 3197"],
    };
  }
  if (q.includes("rot 1 mon")) {
    return {
      mode: "lookup",
      relation: "new",
      tool: "documents",
      reply: "",
      context: { topic: "rớt môn", cohort: "", major: "", program: "", academicYear: "" },
      resolvedQuestion: "Sinh viên rớt 1 môn bị điểm F cần làm gì theo quy định DTU",
      searchQueries: ["rớt môn học lại Quy định 3197"],
    };
  }
  return {
    mode: "lookup",
    relation: "new",
    tool: "documents",
    reply: "",
    context: { topic: "chung", cohort: "", major: "", program: "", academicYear: "" },
    resolvedQuestion: question,
    searchQueries: [question],
  };
}

type Payload = {
  question?: string;
  resolvedQuestion?: string;
  EVIDENCE?: { id: string; url?: string; title: string; text: string }[];
  ALL_EVIDENCE?: unknown;
  claims?: unknown[];
};

const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages;
  const user = messages.findLast((m: { role: string }) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : user?.content?.[0]?.text;
  let input: Payload = {};
  try { input = JSON.parse(content); } catch { /* ignore */ }

  let out: unknown;
  if (input.ALL_EVIDENCE) {
    out = {
      complete: true,
      followUpSafe: true,
      requirements: [{ requirement: "Address the question from cited evidence.", addressed: true }],
      checks: input.claims?.map((_, index) => ({ index, supported: true, reason: "Verified against source excerpt." })),
    };
  } else if (input.EVIDENCE) {
    draftCalls.push({
      question: input.question ?? "",
      resolvedQuestion: input.resolvedQuestion ?? "",
      evidenceIds: input.EVIDENCE.map(e => e.id),
      evidenceUrls: input.EVIDENCE.map(e => e.url ?? ""),
      evidenceTitles: input.EVIDENCE.map(e => e.title),
    });
    const first = input.EVIDENCE[0];
    const quote = first.text.slice(0, Math.min(280, first.text.length));
    out = {
      status: "answered",
      claims: [{ text: `Theo nguồn đối chiếu: ${quote}`, evidence: [{ sourceId: first.id, quote }] }],
      followUp: "",
    };
  } else {
    planCalls++;
    out = pickPlan(input.question ?? "");
  }

  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({
    id: "curated-test",
    object: "chat.completion",
    created: 1,
    model: "fixture",
    choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) }, finish_reason: "stop" }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  }));
});

server.listen(0, "127.0.0.1");
await once(server, "listening");
const addr = server.address();
if (!addr || typeof addr === "string") throw new Error("Missing test port");

process.env.SAVEGATE_API_KEY = "fixture";
process.env.SAVEGATE_MODEL = "fixture";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;

test.after(async () => {
  server.closeAllConnections();
  server.close();
  database.close();
  await rm(process.env.APP_DATA_DIR!, { recursive: true, force: true });
});

test("academic questions previously caught by static branches run through plan -> evidence -> ground -> verify", async () => {
  for (const question of [
    "em rớt 1 môn rồi",
    "điều kiện làm KLTN đợt tháng 12/2026",
    "xếp loại học lực K29",
    "hạn phúc khảo bài thi KTHP là bao lâu",
  ]) {
    const beforePlan = planCalls;
    const beforeDraft = draftCalls.length;
    const answer = await answerQuestion(question, [], false, AbortSignal.timeout(15000));
    assert.ok(planCalls > beforePlan, `expected planner call for: ${question}`);
    assert.ok(draftCalls.length > beforeDraft, `expected draft call for: ${question}`);
    assert.equal(answer.status, "answered", question);
    assert.equal(answer.reason, "grounded", question);
    assert.ok(answer.citations.length >= 1 && answer.citations[0].url, `expected grounded citation for: ${question}`);
  }
});

test("a late payment question cannot claim a fine when the source lacks a verified amount", async () => {
  const answer = await answerQuestion("đóng học phí trễ 45 ngày bị phạt bao nhiêu", [], false, AbortSignal.timeout(15000));
  assert.equal(answer.status, "insufficient");
  assert.deepEqual(answer.citations, []);
});

test("mid-conversation updates (K29 -> 2026 intake, elective -> compulsory, 12/2026 -> 09/2026) switch evidence scope cleanly", async () => {
  draftCalls.length = 0;
  const k29Standing = await answerQuestion("xếp loại học lực K29", [], false, AbortSignal.timeout(15000));
  const lastK29 = draftCalls.at(-1)!;
  assert.ok(lastK29.evidenceTitles.some(t => t.includes("300")), "K29 uses QĐ 300");
  assert.ok(!lastK29.evidenceTitles.some(t => t.includes("Thông tư 56")), "K29 excludes 2026-only TT 56/2026");

  const intake2026History: Turn[] = [
    { role: "user", content: "xếp loại học lực K29" },
    { role: "assistant", status: k29Standing.status, content: k29Standing.content, citations: k29Standing.citations },
  ];
  await answerQuestion("nếu là khóa tuyển sinh năm 2026 thì sao?", intake2026History, false, AbortSignal.timeout(15000));
  const updated2026 = draftCalls.at(-1)!;
  assert.ok(updated2026.evidenceTitles.some(t => t.includes("Thông tư 56")), "update to 2026 pulls TT 56/2026");

  const decKLTN = await answerQuestion("điều kiện làm KLTN đợt tháng 12/2026", [], false, AbortSignal.timeout(15000));
  const sepHistory: Turn[] = [
    { role: "user", content: "điều kiện làm KLTN đợt tháng 12/2026" },
    { role: "assistant", status: decKLTN.status, content: decKLTN.content, citations: decKLTN.citations },
  ];
  await answerQuestion("còn đợt tháng 9/2026 thì sao?", sepHistory, false, AbortSignal.timeout(15000));
  const updatedSep = draftCalls.at(-1)!;
  assert.ok(updatedSep.evidenceTitles.some(t => t.includes("1039")), "update to 09/2026 brings 1039/TB-ĐHDT");
  assert.ok(!updatedSep.evidenceTitles.some(t => t.includes("1411")), "update to 09/2026 drops stale 1411 citation");

  await answerQuestion("em đổi ý, môn đó là môn bắt buộc", [{ role: "user", content: "em rớt 1 môn rồi" }], false, AbortSignal.timeout(15000));
  assert.ok(draftCalls.at(-1)!.evidenceTitles.some(t => t.includes("3197")));
});

test("documentOnly mode never injects web-hosted curated sources and published DB chunks deduplicate curated URLs", async () => {
  const docOnly = await answerQuestion("đóng học phí trễ 45 ngày bị phạt bao nhiêu", [], false, AbortSignal.timeout(15000), true);
  assert.equal(docOnly.status, "insufficient");
  assert.equal(docOnly.reason, "no_document_evidence");

  const publishedUrl = "https://files01.duytan.edu.vn/svruploads/set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf";
  const text = "Điều 26 khoản 2 Quyết định 300 trang 30: Sinh viên nộp đơn xem lại bài thi trong vòng 7 ngày kể từ ngày công bố điểm tổng kết.";
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES('qd300-db','Quyết định 300 DB','Quy chế','upload','qd300-db','2024','2024')").run();
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,effective_from,effective_until) VALUES('qd300-db','qd300-db',1,'sha','qd300.pdf','application/pdf','Quyết định 300 DB','Chính quy',?,'published','2024','2024-11-06','2099-12-31')").run(publishedUrl);
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES('qd300-chunk','qd300-db','qd300-db',30,31,'Điều 26',?,?,'{}')").run(text, normalize(text));
  database.prepare("INSERT INTO chunks_fts(id,text) VALUES('qd300-chunk',?)").run(normalize(text));

  draftCalls.length = 0;
  const answer = await answerQuestion("hạn phúc khảo bài thi KTHP là bao lâu", [], false, AbortSignal.timeout(15000));
  const last = draftCalls.at(-1)!;
  const matchingUrlCount = last.evidenceUrls.filter(u => u === publishedUrl).length;
  assert.equal(matchingUrlCount, 1, "DB chunk deduplicates curated source sharing exact url+page");
  assert.equal(answer.citations[0].documentId, "qd300-db");
});

test("curated sources stay within the 6-evidence grounding window alongside many DB chunks, and failed-course guardrail overrides support routing", async () => {
  for (let i = 1; i <= 8; i++) {
    const id = `noise-kltn-${i}`;
    const text = `Tài liệu phụ lục KLTN mục ${i} năm 2026 về lưu trữ hồ sơ hành chính số ${i}.`;
    database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,'Hành chính','upload',?,'2026','2026')").run(id, `Tài liệu KLTN phụ lục ${i}`, id);
    database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,effective_from,effective_until) VALUES(?,?,1,'sha','a.pdf','application/pdf',?,'Đại học','published','2026','2026-01-01','2099-12-31')").run(id, id, `Tài liệu KLTN phụ lục ${i}`);
    database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,1,1,'Phụ lục',?,?,'{}')").run(id, id, id, text, normalize(text));
    database.prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(id, normalize(text));
  }

  draftCalls.length = 0;
  const kltn = await answerQuestion("điều kiện làm KLTN đợt tháng 12/2026", [], false, AbortSignal.timeout(15000));
  assert.equal(kltn.status, "answered");
  assert.ok(draftCalls.at(-1)!.evidenceTitles.some(t => t.includes("1411")), "1411 curated source reaches top 6 despite 8 DB chunks");

  draftCalls.length = 0;
  const retake = await answerQuestion("em vừa rớt một học phần trong kỳ này", [], false, AbortSignal.timeout(15000));
  assert.equal(retake.status, "answered");
  assert.equal(retake.reason, "grounded");
  assert.ok(draftCalls.at(-1)!.evidenceTitles.some(t => t.includes("3197")), "academicSituationGuard routes support to lookup with 3197");
});

test("exam review evidence links the deadline and the email procedure to their own PDFs", async () => {
  const { retrieveCuratedSources } = await import("../rag/curated-sources");
  const sources = retrieveCuratedSources("Xem lại bài thi kết thúc học phần: hạn nộp và nhận kết quả qua đâu?", [], "2026-12-13");
  const rule = sources.find(source => source.chunkId === "curated:exam-review-kthp");
  const guide = sources.find(source => source.chunkId === "curated:exam-review-kthp-guide");
  assert.ok(rule?.url?.endsWith("qd300daotaotinchi.pdf"));
  assert.match(rule!.text, /7 ngày/);
  assert.doesNotMatch(rule!.text, /email/);
  assert.ok(guide?.url?.startsWith("https://khaothi.duytan.edu.vn/"));
  assert.equal(guide?.page, 1);
  assert.match(guide!.text, /email \(cột 6\)/);
});

test("registration notices respect the requested semester and the annual appeal tariff keeps its scope", async () => {
  const { retrieveCuratedSources } = await import("../rag/curated-sources");
  const date = "2026-12-13";
  const second = retrieveCuratedSources("K30 mở đăng ký học phần học kỳ II 2026-2027 khi nào?", [], date);
  assert.ok(second.some(source => source.chunkId === "curated:reg-notice-hk2-2627" && /K30 từ 16\/12/.test(source.text)));
  assert.ok(!second.some(source => source.chunkId === "curated:reg-notice-hk1-2627"));
  const first = retrieveCuratedSources("Đăng ký học lại HK1 tối đa bao nhiêu tín chỉ?", [], date);
  assert.ok(first.some(source => source.chunkId === "curated:reg-notice-hk1-2627"));
  assert.ok(!first.some(source => source.chunkId.startsWith("curated:reg-notice-hk2")));
  const fees = retrieveCuratedSources("Lệ phí phúc khảo năm 2026 theo Quyết định 6295 là bao nhiêu?", [], date);
  const tariff = fees.find(source => source.chunkId === "curated:university-appeal-fee-2026");
  assert.equal(tariff?.page, 2);
  assert.match(tariff?.text ?? "", /150\.000/);
  assert.match(tariff?.scope ?? "", /không liệt kê loại bài thi/);
});

test("dedupedSupplement retains curated companion source sharing url+page when it introduces novel official URLs or companion form scope", async () => {
  const deferUrl = "https://files01.duytan.edu.vn/svruploads/lhss-duytan/639270716622922235-1.don-hoan-thithi-ghep.pdf";
  const gdtcUrl = "https://files01.duytan.edu.vn/svruploads/gdtcqp-duytan/639033748103443609-gdtc-hoan-thi-va-thi-ghep.pdf";
  const formText = "ĐƠN ĐỀ NGHỊ HOÃN THI VÀ THI GHÉP HỌC PHẦN. Họ và tên, MSSV, lớp, mã học phần, lý do hoãn thi, xác nhận của Phòng Tổng hợp và Ban Đào tạo.";
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES('defer-form-db','Đơn đề nghị hoãn thi và thi ghép học phần – PDF DTU','Biểu mẫu','upload','defer-form-db','2026','2026')").run();
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,source_url,status,created_at,effective_from,effective_until) VALUES('defer-form-db','defer-form-db',1,'sha-defer','1.don-hoan-thithi-ghep.pdf','application/pdf','Đơn đề nghị hoãn thi và thi ghép học phần – PDF DTU','Học phần thường',?,'published','2026','2026-01-01','2099-12-31')").run(deferUrl);
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES('defer-form-chunk','defer-form-db','defer-form-db',1,1,'Biểu mẫu',?,?,'{}')").run(formText, normalize(formText));
  database.prepare("INSERT INTO chunks_fts(id,text) VALUES('defer-form-chunk',?)").run(normalize(formText));

  draftCalls.length = 0;
  const answer = await answerQuestion("Thủ tục hoãn thi và thi ghép học phần như thế nào?", [], false, AbortSignal.timeout(15000));
  const last = draftCalls.at(-1)!;
  assert.equal(answer.status, "answered");
  assert.ok(last.evidenceTitles.some(t => t.includes("PDF DTU")), "published DB form reaches grounding");
  assert.ok(last.evidenceTitles.some(t => t.includes("Đơn đề nghị hoãn thi và thi ghép – Đại học Duy Tân")),
    "curated:exam-deferral-forms companion is retained despite sharing url+page");
  const { retrieveCuratedSources } = await import("../rag/curated-sources");
  const companion = retrieveCuratedSources("Thủ tục hoãn thi và thi ghép học phần như thế nào?", [], "2026-12-13")
    .find(s => s.chunkId === "curated:exam-deferral-forms");
  assert.ok(companion?.text.includes(gdtcUrl));
});
