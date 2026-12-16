import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
// Dùng CSDL tạm riêng để test không sửa dữ liệu thực tế của dự án.
const dir=await mkdtemp(path.join(tmpdir(),"faq-cache-"));process.env.APP_DATA_DIR=dir;delete process.env.DATABASE_URL;
const {db}=await import("../db");const {lookupApprovedFaq}=await import("../rag/faq-answer");const d=db();
await d.prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run("d","Nguồn","Học vụ","upload","r","2026","2026");
await d.prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at,issued_on,effective_from,effective_until) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run("r","d",1,"hash","source.txt","text/plain","Nguồn","Sinh viên","published","2026","2025-01-01","2025-01-01","2099-12-31");
await d.prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)").run("c","r","d",1,1,"Mục","Nguồn học vụ hợp lệ","nguon hoc vu","{}");
await d.prepare("INSERT INTO faqs(id,question,answer,topic,source_chunk,status,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?)").run("f","Hỏi gì?","Câu trả lời ban đầu","Học vụ","c","published","a","2026");
test("FAQ thay đổi hoặc gỡ nguồn không dùng lại câu trả lời cũ",async()=>{
 assert.match((await lookupApprovedFaq("Hỏi gì?"))!.content,/ban đầu/);
 assert.match((await lookupApprovedFaq("Hỏi gì?"))!.content,/ban đầu/);
 // Sửa FAQ sau khi đã đọc từ cache; lần đọc kế tiếp phải thấy nội dung mới.
 await d.prepare("UPDATE faqs SET answer=? WHERE id=?").run("Câu trả lời mới","f");
 assert.match((await lookupApprovedFaq("Hỏi gì?"))!.content,/mới/);
 // Khi nguồn hết hiệu lực, FAQ không còn đủ điều kiện trả lời trực tiếp.
 await d.prepare("UPDATE revisions SET effective_until=? WHERE id=?").run("2025-12-31","r");
 assert.equal(await lookupApprovedFaq("Hỏi gì?"),null);
 await d.prepare("UPDATE revisions SET effective_until=? WHERE id=?").run("2099-12-31","r");
 assert.match((await lookupApprovedFaq("Hỏi gì?"))!.content,/mới/);
 // Xóa mềm tài liệu nguồn cũng phải khiến FAQ không còn được sử dụng.
 await d.prepare("UPDATE documents SET deleted_at=? WHERE id=?").run("2026","d");
 assert.equal(await lookupApprovedFaq("Hỏi gì?"),null);
});
test("a proposal remains private until reviewed, then aliases follow the published source", async () => {
 const {pendingFaqProposals,reviewFaqProposal,publicFaqQuestion}=await import("../faq-proposals");
 assert.equal(publicFaqQuestion("MSSV em là 123456, cho hỏi lịch thi?", new Set()),null);
 await d.prepare("UPDATE documents SET deleted_at=NULL WHERE id=?").run("d");
 const question="K29 học kỳ II đăng ký học phần ở đâu?";
 const aliases=["dk hp K29 hk2 ở đâu?"];
 const payload={reviewVersion:1,question,aliases,occurrences:2,topic:"Đăng ký học phần",targetId:null};
 await d.prepare("INSERT INTO faq_proposals(id,payload,created_at) VALUES (?,?,?)").run("proposal",JSON.stringify(payload),"2026");
 assert.equal((await pendingFaqProposals()).length,1);
 assert.equal(await lookupApprovedFaq(aliases[0]),null);
 const input={action:"publish" as const,question,aliases,topic:payload.topic,answer:"Xem hướng dẫn đăng ký.",sourceChunk:"c",checkedSource:true};
 await assert.rejects(reviewFaqProposal("proposal","a",{...input,checkedSource:false}),/kiểm tra/);
 await assert.rejects(reviewFaqProposal("proposal","a",{...input,aliases:["dk hp K30 hk2 ở đâu?"]}),/cùng phạm vi/);
 await reviewFaqProposal("proposal","a",input);
 assert.equal((await pendingFaqProposals()).length,0);
 assert.equal((await lookupApprovedFaq(aliases[0]))?.citations[0].chunkId,"c");
 await assert.rejects(reviewFaqProposal("proposal","a",input),/đã được xử lý/);
 await d.prepare("UPDATE documents SET active_revision=NULL WHERE id=?").run("d");
 assert.equal(await lookupApprovedFaq(aliases[0]),null);
});
test("insights read actual history but do not count deleted conversations", async () => {
 const { faqInsights } = await import("../faq-insights");
 const timestamp = new Date().toISOString();
 await d.prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES(?,?,?,?,?)").run("live","u","Test",timestamp,timestamp);
 await d.prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?)").run("removed","u","Test",timestamp,timestamp,timestamp);
 for (const conversation of ["live","removed"]) await d.prepare("INSERT INTO messages(id,conversation_id,role,content,status,created_at) VALUES(?,?,'user',?,'answered',?)").run("m-"+conversation,conversation,"Hỏi gì?",timestamp);
 const result = await faqInsights(30);
 assert.equal(result.items.find(item => item.id === "f")?.conversations,1);
});
test.after(async()=>{await d.close();await rm(dir,{recursive:true,force:true});});

