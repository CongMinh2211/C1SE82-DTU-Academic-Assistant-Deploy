import test from "node:test";
import assert from "node:assert/strict";
import {pendingQuestionKey,readPendingQuestion,savePendingQuestion,takePendingQuestion} from "../lib/pending-question";
const store=()=>{const values=new Map<string,string>();return {getItem:(k:string)=>values.get(k)||null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}};};
test("câu hỏi chỉ nằm trong phiên, giữ ID và chỉ lấy một lần",()=>{
 const storage=store();assert.ok(savePendingQuestion(storage,"  Tôi tên Minh, học phí bao nhiêu?  "));
 const first=readPendingQuestion(storage);assert.equal(first?.question,"Tôi tên Minh, học phí bao nhiêu?");
 assert.deepEqual(readPendingQuestion(storage),first);assert.deepEqual(takePendingQuestion(storage),first);assert.equal(takePendingQuestion(storage),null);
});
test("từ chối câu hỏi trống, quá dài, dữ liệu hỏng và quá hạn",()=>{
 const storage=store();assert.equal(savePendingQuestion(storage,"   "),false);assert.equal(savePendingQuestion(storage,"a".repeat(2501)),false);
 storage.setItem(pendingQuestionKey,'invalid');assert.equal(readPendingQuestion(storage),null);
 savePendingQuestion(storage,"Tốt nghiệp");const value=readPendingQuestion(storage)!;
 assert.equal(readPendingQuestion(storage,value.createdAt+31*60*1000),null);assert.equal(readPendingQuestion(storage,value.createdAt-1),null);
 storage.setItem(pendingQuestionKey,JSON.stringify({...value,id:"https://evil.test"}));assert.equal(readPendingQuestion(storage),null);
});
test("lưu trữ bị chặn không làm hỏng đăng nhập",()=>{
 const blocked={getItem:()=>{throw new Error();},setItem:()=>{throw new Error();},removeItem:()=>{throw new Error();}};
 assert.equal(savePendingQuestion(blocked,"Test"),false);assert.equal(readPendingQuestion(blocked),null);assert.equal(takePendingQuestion(blocked),null);
 assert.equal(savePendingQuestion(null,"Test"),false);assert.equal(readPendingQuestion(null),null);
});
