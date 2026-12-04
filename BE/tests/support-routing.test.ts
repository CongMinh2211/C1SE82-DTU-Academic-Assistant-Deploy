import { registrationInquiryDraft } from "../../BE/rag/email-context";
// Mục đích file: Kiểm thử: Phân biệt yêu cầu hỗ trợ học tập với yêu cầu cần truy xuất nguồn.
import test from "node:test";
import assert from "node:assert/strict";
import { obviousStudyTask, structuredStudyPlan } from "../../BE/rag/dialogue";
// Yêu cầu học tập hoặc dữ liệu cá nhân không bị chuyển nhầm thành tra cứu quy định.
test("clear learning and user-data tasks cannot fall into institutional retrieval", () => {
  for (const q of [
    "Tính trung bình hệ 10: A 8 điểm 3 tín chỉ, B 6 điểm 2 tín chỉ. Không quy đổi hệ 4.",
    "Giúp em lập lịch ôn thi 7 ngày, mỗi ngày 2 giờ.",
    "I have 3 days to revise sorting algorithms. Give me a practical plan.",
    "Soạn email hỏi cách đăng ký học cải thiện, để trống người nhận.",
  ])
    assert.equal(obviousStudyTask(q, []), true, q);
  for (const q of [
    "Tính tổng học phí K31 mã 102 cho 20 tín chỉ",
    "Điều kiện đăng ký học phần theo quy định DTU là gì?",
    "Calculate average grades under the official DTU policy and convert to GPA.",
    "Theo quy định, giúp em xem hạn đăng ký tốt nghiệp ngày nào?",
  ])
    assert.equal(obviousStudyTask(q, []), false, q);
  assert.equal(
    obviousStudyTask("Rút lại còn 3 ngày, 60 phút mỗi ngày", [
      { role: "user", content: "Lập lịch ôn thi 7 ngày" },
    ]),
    true,
  );
});

test("short SQL practice plans respect both numbers without consulting a model", () => {
  const plan = structuredStudyPlan("Giúp mình lập kế hoạch ôn tập SQL trong 3 ngày, mỗi ngày 25 phút.");
  assert.match(plan || "", /3 ngày, mỗi ngày 25 phút/);
  assert.match(plan || "", /Ngày 3.*GROUP BY/);
  assert.match(plan || "", /5 phút xem lại.*15 phút tự viết.*5 phút chạy thử/);
  assert.equal(structuredStudyPlan("lập lịch ôn SQL trong 3 ngày mỗi ngày 25 phút và cho mình lịch thi DTU"), null);
  assert.equal(structuredStudyPlan("lập kế hoạch ôn thi SQL trong 3 ngày mỗi ngày 02 phút"), null);
});

test("study plans accept data structures and daily duration at the end", () => {
  const plan = structuredStudyPlan("Lập lịch ôn tập cấu trúc dữ liệu trong 3 ngày, 40 phút mỗi ngày.");
  assert.match(plan ?? "", /cấu trúc dữ liệu.*3 ngày, mỗi ngày 40 phút/);
  assert.match(plan ?? "", /Ngày 3 · Cây tìm kiếm nhị phân/);
});

test("a routine registration inquiry is a draft with no fabricated university details", () => {
  const reply = registrationInquiryDraft("Soạn giúp mình email ngắn hỏi Ban Đào tạo về cách đăng ký học phần học lại. Để trống tên, mã sinh viên và thông tin lớp.");
  assert.match(reply || "", /Kính gửi Ban Đào tạo/);
  assert.match(reply || "", /đăng ký học phần học lại/);
  assert.match(reply || "", /\[Mã sinh viên\].*\[Lớp\]/);
  assert.doesNotMatch(reply || "", /@|https?:|\b20\d{2}\b/);
  assert.equal(registrationInquiryDraft("Đăng ký học phần học lại ở đâu?"), null);
});
