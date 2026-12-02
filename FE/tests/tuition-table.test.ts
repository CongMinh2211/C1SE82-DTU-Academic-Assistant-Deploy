import test from "node:test";
import assert from "node:assert/strict";
import {tuitionTable} from "../lib/tuition-table";

const header="STT\nChuyên ngành\nMã CN\nĐơn giá tín chỉ\nHọc phí HK1 năm học 2024-2025\nHọc phí năm học 2024-2025";
test("bảng học phí giữ đúng ngành, mã và ba khoản tiền, không bỏ ghi chú",()=>{
  const result=tuitionTable(`Tiêu đề\n${header}\nI. TRƯỜNG KHOA HỌC MÁY TÍNH\n1\nCông nghệ Phần mềm\n(Đạt kiểm định ABET)\n102\n1,031,750\n16,508,000\n33,016,000\nGhi chú cuối bảng`);
  assert.ok(result);
  assert.deepEqual(result.rows[1],{values:["1","Công nghệ Phần mềm (Đạt kiểm định ABET)","102","1,031,750","16,508,000","33,016,000"]});
  assert.equal(result.before,"Tiêu đề");assert.equal(result.after,"Ghi chú cuối bảng");
});
test("dữ liệu thiếu cột không được đoán thành bảng",()=>{
  assert.equal(tuitionTable(`${header}\n1\nPhần mềm\n102\n1,031,750\n16,508,000`),null);
  assert.equal(tuitionTable("Nội dung thông thường"),null);
});
