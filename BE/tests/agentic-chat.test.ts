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
type Payload = {question?:string; missingEvidence?:string; memory?:unknown; history?:unknown; EVIDENCE?:{id:string;text:string}[]; ALL_EVIDENCE?:unknown; claims?:unknown[]};
let planCalls = 0, correctiveCalls = 0, remembered = false;
const server = createServer(async (req,res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const messages = JSON.parse(raw).messages;
  const user = messages.findLast((m: {role:string}) => m.role === "user");
  const content = typeof user?.content === "string" ? user.content : user?.content?.[0]?.text;
  let input: Payload = {};
  try { input = JSON.parse(content); } catch { /* the test will fail on unexpected protocol */ }
  let out: unknown;
  if (input.ALL_EVIDENCE) {
    out = {complete:true,followUpSafe:true,checks:input.claims?.map((_,index)=>({index,supported:true,reason:"Matches the fixture."}))};
  } else if (input.EVIDENCE) {
    out = {status:"answered",claims:input.EVIDENCE.map(e=>({text:e.text,evidence:[{sourceId:e.id}]})),followUp:""};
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
