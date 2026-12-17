import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Turn } from "../rag/dialogue";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-agentic-test-"));
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";
for (const key of ["OPENAI_API_KEY", "GEMINI_API_KEY", "XKIRO_API_KEY"]) delete process.env[key];
const { db } = await import("../sqlite");
const { answerQuestion } = await import("../rag/answer");
const { normalize } = await import("../rag/parser");
const database = db();

function publish(id: string, text: string, until = "2099-12-31") {
  database.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,'upload',?,'2020','2020')").run(id,id,"QA",id);
  database.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,effective_from,effective_until) VALUES(?,?,1,?,'qa.pdf','application/pdf',?,'QA','published','2020','2020-01-01',?)").run(id,id,id,id,until);
  database.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,4,4,'Mục A',?,?,'{}')").run(id,id,id,text,normalize(text));
  database.prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(id,normalize(text));
}
publish("K37", "Chuyên đề hổ phách K37 có 4 buổi.");
publish("K38", "Thực hành mã não K38 có 7 buổi.");
publish("obsolete", "Chuyên đề hổ phách K37 có 90 buổi.", "2021-12-31");

const turns: Turn[] = [{role:"user",content:"Mình đang học chuyên đề hổ phách chương trình Polaris, khóa K37."}];
for (let i=0; i<7; i++) turns.push({role:"user",content:"Ghi chú số " + i}, {role:"assistant",content:"Đã ghi nhận."});
turns.push({role:"user",content:"Khóa tiếp theo của mình là K38."});
type Payload = {purpose?:string; question?:string; sourceLanguage?:string; missingEvidence?:string; memory?:unknown; history?:unknown; EVIDENCE?:{id:string;text:string}[]; ALL_EVIDENCE?:unknown; claims?:unknown[]};
let planCalls = 0, correctiveCalls = 0, remembered = false, verifiedExample = false;
const server = createServer(async (req,res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages;
  const user = messages.findLast((m: {role:string}) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : user?.content?.[0]?.text;
  let input: Payload = {};
  try { input = JSON.parse(content); } catch { /* the test will fail on unexpected protocol */ }
  let out: unknown;
  if (!input.EVIDENCE && !input.ALL_EVIDENCE && (input.question === "Bạn lấy thông tin ở hai tài liệu nào trong phần so sánh?" || input.question === "Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có." || input.question === "Nộp đơn hoãn thi ở đâu và theo văn bản nguồn nào?")) {
    planCalls++;
    out={mode:"sources",relation:"continue",tool:"dialogue",reply:"",sourceTurn:2,
      context:{topic:"QA",cohort:"",major:"",program:"",academicYear:""},resolvedQuestion:input.question,searchQueries:[]};
  } else if (input.ALL_EVIDENCE) {
    const example = input.purpose === "illustrative_example";
    if (example) verifiedExample = true;
    out = {complete:true,followUpSafe:true,requirements:[{requirement: example ? "Apply the cited rule to a hypothetical example." : "Address the cited facts.", addressed:true}],checks:input.claims?.map((_,index)=>({index,supported:true,reason:"Matches the fixture."}))};
  } else if (input.EVIDENCE) {
    out = {status:"answered",claims:input.EVIDENCE.map(e=>({text:e.text,evidence:[{sourceId:e.id,quote:e.text.slice(0,600)}]})),followUp:""};
  } else if (input.sourceLanguage) {
    out = { vi: input.question?.includes("CMU-SE 403") ? "Môn CMU-SE 403 học về gì?" : "Thủ tục hoãn thi nộp ở đâu?" };
  } else if (input.question === "Học phí xem ở đâu?") {
    planCalls++;
    out = {mode:"lookup",relation:"new",tool:"documents",reply:"",
      context:{topic:"học phí",cohort:"",major:"",program:"",academicYear:""},
      resolvedQuestion:"Xem học phí ở đâu trên MyDTU?",
      searchQueries:["xem học phí MyDTU"]};
  } else {
    planCalls++;
    if (input.missingEvidence) correctiveCalls++;
    remembered = JSON.stringify(input.memory ?? input.history ?? []).includes("Polaris");
    const compare = input.question?.includes("sanh");
    out = {mode:"lookup",relation:compare?"compare":"new",tool:"documents",reply:"",
      context:{topic:"QA",cohort:compare?"K37, K38":"",major:"",program:compare?"Polaris":"",academicYear:""},
      resolvedQuestion:compare?"So sánh K37 và K38":"quartz xenolith",
      searchQueries:compare?["chuyên đề hổ phách K37","thực hành mã não K38"]:input.missingEvidence?["thực hành mã não K38"]:["quartz xenolith"]};
  }
  res.writeHead(200,{"content-type":"application/json"});
  res.end(JSON.stringify({id:"test",object:"chat.completion",created:1,model:"fixture",choices:[{index:0,message:{role:"assistant",content:JSON.stringify(out)},finish_reason:"stop"}],usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}}));
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const address = server.address();
if (!address || typeof address === "string") throw new Error("Missing test port");
process.env.SAVEGATE_API_KEY = "fixture";
process.env.SAVEGATE_MODEL = "fixture";
process.env.SAVEGATE_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
test.after(async () => { server.closeAllConnections(); server.close(); database.close(); await rm(process.env.APP_DATA_DIR!, { recursive: true, force: true }); });

test("long conversation and typo: compare independent facets with two attributable citations", async () => {
  const answer = await answerQuestion("so sanh 2 nhom do jup m vs",turns,false,AbortSignal.timeout(15000),true);
  assert.equal(remembered,true,"early profile reached the planner");
  assert.equal(answer.status,"answered");
  assert.deepEqual(answer.citations.map(c=>c.documentId).sort(),["K37","K38"]);
  assert.match(answer.content,/4 buổi/);
  assert.match(answer.content,/7 buổi/);
  assert.doesNotMatch(answer.content,/90 buổi/);
  assert.ok(answer.citations.every(c=>c.page===4 && c.section==="Mục A" && c.quote));
});

test("new topic and empty first lookup: one corrective search returns fresh evidence", async () => {
  const before = planCalls;
  const answer = await answerQuestion("quartz xenolith",turns,false,AbortSignal.timeout(15000),true);
  assert.equal(correctiveCalls,1);
  assert.equal(planCalls-before,2);
  assert.equal(answer.status,"answered");
  assert.deepEqual(answer.citations.map(c=>c.documentId),["K38"]);
});

test("an older applicable guide remains searchable alongside a newer source of the same scope", async () => {
  const { retrieve } = await import("../rag/retrieve");
  publish("Hướng dẫn ký túc xá nhận chìa khóa", "Sinh viên nhận chìa khóa phòng tại quầy quản lý ký túc xá.");
  publish("Hướng dẫn ký túc xá gửi xe", "Đăng ký biển số tại cổng để gửi xe trong ký túc xá.");
  database.prepare("UPDATE revisions SET scope_key='dormitory', issued_on=? WHERE id=?")
    .run("2020-01-01", "Hướng dẫn ký túc xá nhận chìa khóa");
  database.prepare("UPDATE revisions SET scope_key='dormitory', issued_on=? WHERE id=?")
    .run("2022-01-01", "Hướng dẫn ký túc xá gửi xe");
  const results = await retrieve("Nhận chìa khóa ký túc xá ở đâu?");
  assert.ok(results.some(source => source.text.includes("tại quầy quản lý")));
});

test("a curriculum comparison cites each course and declines unsupported criteria", async () => {
  const { courseComparison } = await import("../rag/course-comparison");
  const question = "So sánh CMU-SE 450 và CMU-SE 451";
  const answer = courseComparison(question);
  assert.equal(answer?.citations.length, 2);
  assert.match(answer!.content, /CMU-SE 450[\s\S]*\[1\]/);
  assert.match(answer!.content, /tiên quyết là CMU-SE 450[\s\S]*\[2\]/);
  assert.equal(courseComparison(question + " về lệ phí và hạn đăng ký"), undefined);
  assert.equal(courseComparison("So sánh Capstone 1 và Capstone 2 của ngành kiến trúc"), undefined);
});

test("follow-up source requests copy saved revision and quote without retrieving or guessing", async () => {
  const cited = await answerQuestion("So sánh K37 và K38", turns, false, AbortSignal.timeout(15000), true);
  const history: Turn[] = [
    { role: "user", content: "So sánh K37 và K38" },
    { role: "assistant", content: cited.content, status: cited.status, citations: cited.citations },
    { role: "user", content: "Bạn tên gì?" },
    { role: "assistant", content: "Mình là Trợ lý học vụ DTU.", status: "conversation" },
  ];
  const same = await answerQuestion("nguồn đâu?", history.slice(0, 2), false);
  assert.deepEqual(same.citations, cited.citations);
  assert.equal(same.reason, "prior_answer_sources");
  const without = await answerQuestion("nguồn đâu?", history, false);
  assert.deepEqual(without.citations, []);
  const selected = await answerQuestion("Bạn lấy thông tin ở hai tài liệu nào trong phần so sánh?", history, false);
  assert.deepEqual(selected.citations, cited.citations);
  assert.equal(selected.reason, "prior_answer_sources");
});

test("a request to explain with sources is not reduced to a source list after a failed turn", async () => {
  const cited = await answerQuestion("So sánh K37 và K38", turns, false, AbortSignal.timeout(15000), true);
  const history: Turn[] = [
    { role: "user", content: "So sánh K37 và K38" },
    { role: "assistant", content: cited.content, status: cited.status, citations: cited.citations },
    { role: "user", content: "nguồn đâu" },
    { role: "assistant", content: "Nguồn mình đã dùng trong câu trả lời đó", status: "conversation", citations: cited.citations },
    { role: "user", content: "Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn." },
    { role: "assistant", content: "Mình chưa có đủ căn cứ", status: "insufficient" },
  ];
  const answer = await answerQuestion("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.", history, false, AbortSignal.timeout(15000), true);
  assert.notEqual(answer.reason, "prior_answer_sources");
  assert.equal(answer.status, "answered", JSON.stringify(answer));
  assert.ok(answer.citations.length > 0);
  for (const question of ["Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.", "Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định."]) {
    const followUp = await answerQuestion(question, history, false, AbortSignal.timeout(15000), true);
    assert.equal(followUp.status, "answered", JSON.stringify(followUp));
    assert.notEqual(followUp.reason, "prior_answer_sources");
    assert.ok(followUp.citations.some(citation => cited.citations.some(original => original.chunkId === citation.chunkId)));
  }
  assert.equal(verifiedExample, true);
});

test("provider failover skips a repeatedly unavailable gateway and continues with a healthy one", async () => {
  const { withAcademicProvider, modelDeadline } = await import("../rag/model");
  const providers = ["qa-slow", "qa-fallback"].map(id => ({
    id,
    model: { id: "custom/eval" as const, apiKey: "fixture", url: "http://127.0.0.1", api: "chat" as const },
    maxRetries: 0,
    modelSettings: { timeout: { stepMs: 1000 } },
  }));
  const visits: string[] = [];
  for (let i = 0; i < 3; i++) {
    const result = await withAcademicProvider("ai", "qa", modelDeadline(2000), async provider => {
      visits.push(provider.id);
      if (provider.id === "qa-slow") throw Object.assign(new Error("Unavailable"), { statusCode: 503 });
      return "verified transport";
    }, providers);
    assert.equal(result, "verified transport");
  }
  assert.deepEqual(visits, ["qa-slow", "qa-fallback", "qa-slow", "qa-fallback", "qa-fallback"]);
});

test("same entity changes from exam to curriculum, to study, and to a plan revision", async () => {
  const history: Turn[] = [
    { role: "user", content: "Tôi muốn tra lịch thi" },
    { role: "assistant", content: "Bạn gửi mã học phần nhé.", status: "clarification" },
    { role: "user", content: "CMU-SE 403 QIS" },
    { role: "assistant", content: "Bạn muốn tra học kỳ nào?", status: "clarification" },
  ];
  const before = planCalls;
  const outline = await answerQuestion("môn đó học về gì vậy", history, false);
  assert.equal(outline.reason, "course_catalog");
  assert.match(outline.content, /đánh giá kiến trúc/);
  assert.equal(outline.citations[0].section, "CMU-SE 403");
  history.push({ role: "user", content: "môn đó học về gì vậy" },
    { role: "assistant", content: outline.content, status: "answered", citations: outline.citations });

  const study = await answerQuestion("lập kế hoạch ôn thi môn đó trong 3 ngày đi", history, false);
  assert.equal(study.reason, "course_revision_plan");
  assert.deepEqual(study.citations, outline.citations);
  assert.equal((study.content.match(/\*\*Ngày \d+/g) || []).length, 3);
  history.push({ role: "user", content: "lập kế hoạch ôn thi môn đó trong 3 ngày đi" },
    { role: "assistant", content: study.content, status: "answered", citations: study.citations });
  const revised = await answerQuestion("đổi thành 2 ngày, mỗi ngày 45 phút", history, false);
  assert.match(revised.content, /45 phút mỗi ngày/);
  assert.equal((revised.content.match(/\*\*Ngày \d+/g) || []).length, 2);
  assert.equal(planCalls, before);
  assert.equal((await answerQuestion("nguồn đâu", history, false)).citations[0].section, "CMU-SE 403");
  const tuition = await answerQuestion("Học phí xem ở đâu?", history, false);
  assert.equal(tuition.status, "answered");
  assert.equal(tuition.reason, "grounded");
  assert.ok(tuition.citations.some(c => c.url?.includes("mydtu.duytan.edu.vn")));
  assert.doesNotMatch(tuition.content, /CMU-SE 403/);
});

test("the catalog tool generalizes and never reuses another course after a topic change", async () => {
  const { courseTask } = await import("../rag/course-comparison");
  const description = courseTask("CMU-SE214 gồm các nội dung gì?", []);
  assert.equal(description?.citations[0].section, "CMU-SE 214");
  assert.match(description?.content ?? "", /đặc tả/);
  const shortPlan = courseTask("Cho em lịch ôn môn đó 2 ngày", [{ role: "user", content: "CMU-SE214 gồm các nội dung gì?" }]);
  assert.equal(shortPlan?.reason, "course_revision_plan");
  const history: Turn[] = [
    { role: "user", content: "cho biết nội dung CMU-SE 214" },
    { role: "assistant", content: description!.content, status: "answered", citations: description!.citations },
    { role: "user", content: "Mình cần đóng học phí" },
    { role: "assistant", content: "Bạn có thể xem MyDTU.", status: "answered", citations: [] },
  ];
  assert.equal(courseTask("môn đó học gì", history), undefined);
  assert.equal(courseTask("học phần CMU-SE 401 học gì", history), undefined);
  assert.equal(courseTask("CMU-SE 214 thi phòng nào và học gì", history), undefined);
});

test("an explicit event year does not use a published date from a different year", async () => {
  publish("Lịch bảo vệ đồ án ngành thử nghiệm 2028", "Sinh viên bảo vệ đồ án vào 15/06/2028.");
  const previous = planCalls;
  const answer = await answerQuestion("Năm 2032 bảo vệ đồ án ngành thử nghiệm vào hôm nào?", [], false);
  assert.equal(answer.status, "insufficient");
  assert.equal(answer.diagnostic?.kind, "source_missing");
  assert.match(answer.content, /2032/);
  assert.doesNotMatch(answer.content, /15\/06|2028/);
  assert.equal(planCalls, previous);
});

test("retrieval cache does not hide a newly published document", async () => {
  const { retrieveFacets } = await import("../rag/retrieval-plan");
  const { retrieve } = await import("../rag/retrieve");
  const question = "Quy định ngọc thạch K42";
  await retrieve(question);
  publish("K42-ngoc-thach", "Quy định ngọc thạch K42 có 6 học phần.");
  const result = await retrieveFacets(question, [], retrieve);
  assert.ok(result.some(source => source.documentId === "K42-ngoc-thach"));
});

test("an unresolved follow-up does not expose unrelated sources during a provider outage", async () => {
  const key = process.env.SAVEGATE_API_KEY;
  delete process.env.SAVEGATE_API_KEY;
  try {
    const history: Turn[] = [
      { role: "user", content: "Em muốn học thêm một chương trình đại học." },
      { role: "assistant", content: "Bạn muốn học đồng thời hay học sau khi tốt nghiệp?", status: "clarification" },
      { role: "user", content: "Em học năm 3, muốn học ngành khác đồng thời." },
      { role: "assistant", content: "Mình chưa tìm được nguồn phù hợp.", status: "insufficient" },
    ];
    const answer = await answerQuestion("Giải thích điều kiện quan trọng và cho mình nguồn", history, false);
    assert.equal(answer.status, "error");
    assert.equal(answer.reason, "provider_unavailable_context");
    assert.deepEqual(answer.citations, []);
  } finally {
    if (key !== undefined) process.env.SAVEGATE_API_KEY = key;
  }
});

test("compound procedural+source follow-ups and elliptical program/late switches route to lookup rather than sources or support", async () => {
  const { conversationMemory } = await import("../rag/conversation-memory");
  const { rewriteAcademicFollowUp } = await import("../rag/context");

  publish("deferral-doc", "Thủ tục hoãn thi nộp tại Phòng Tổng hợp của Trường đào tạo.");
  const history: Turn[] = [
    { role: "user", content: "Học phí K30 ngành Kỹ thuật phần mềm chuẩn CMU năm học 2026-2027 bao nhiêu?" },
    { role: "assistant", status: "answered", content: "Học phí CMU là 100 đơn vị [1].", citations: [
      { id: "1", chunkId: "K37", documentId: "K37", revisionId: "K37", title: "Học phí K30 CMU", version: 1, page: 4, pageEnd: 4, section: "Mục A", scope: "CMU", quote: "Chuyên đề hổ phách K37 có 4 buổi." },
    ] },
  ];

  const memSwitch = conversationMemory(history, "vậy còn hệ chuẩn thì sao?");
  assert.equal(memSwitch.activeContext?.program, "hệ chuẩn");
  assert.equal(memSwitch.activeContext?.cohort, "K30");

  const rewritten = rewriteAcademicFollowUp("vậy còn hệ chuẩn thì sao?", history);
  assert.ok(rewritten && !/\bcmu\b/i.test(rewritten), "program switch removes stale CMU from rewritten query");
  assert.match(rewritten!, /hệ chuẩn/i);

  const compoundHistory: Turn[] = [
    { role: "user", content: "Thủ tục hoãn thi nộp tại Phòng Tổng hợp như thế nào?" },
    { role: "assistant", status: "answered", content: "Nộp tại Phòng Tổng hợp [1].", citations: [
      { id: "1", chunkId: "deferral-doc", documentId: "deferral-doc", revisionId: "deferral-doc", title: "deferral-doc", version: 1, page: 4, pageEnd: 4, section: "Mục A", scope: "QA", quote: "Thủ tục hoãn thi nộp tại Phòng Tổng hợp của Trường đào tạo." },
    ] },
  ];
  const compound = await answerQuestion("Nộp đơn hoãn thi ở đâu và theo văn bản nguồn nào?", compoundHistory, false, AbortSignal.timeout(15000), true);
  assert.notEqual(compound.reason, "prior_answer_sources");
  assert.equal(compound.status, "answered");
});

test("multilingual queries translate to Vietnamese for fast-paths and retrieval while preserving target language", async () => {
  const koCourse = await answerQuestion("CMU-SE 403 과목은 무엇을 배우나요?", [], false, AbortSignal.timeout(15000));
  assert.equal(koCourse.status, "answered");
  assert.equal(koCourse.reason, "course_catalog");
  assert.match(koCourse.citations[0]?.section ?? "", /CMU-SE 403/);

  const zhDefer = await answerQuestion("缓考申请在哪里提交？", [], false, AbortSignal.timeout(15000), true);
  assert.equal(zhDefer.status, "answered");
});
