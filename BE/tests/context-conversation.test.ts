import test from "node:test";
import assert from "node:assert/strict";
import { tuitionFollowUp, explicitTopicShift, rewriteAcademicFollowUp, faqExplanationQuestion } from "../rag/context";
import { questionCohorts, questionMajorCodes } from "../rag/retrieve";

type Turn = { role: "user" | "assistant"; content: string };
const user = (content: string): Turn => ({role:"user",content});
const ai = (content: string): Turn => ({role:"assistant",content});

test("giải thích và hỏi nơi nộp tiếp nối chủ đề học vụ gần nhất", () => {
  const history = [user("Học phí K29 là bao nhiêu?"), ai("Mức phí là 100."),
    user("Thủ tục hoãn thi Giáo dục thể chất"), ai("Bạn cần làm theo hướng dẫn.")];
  assert.match(rewriteAcademicFollowUp("Vậy nộp đơn ở đâu ạ?", history) || "", /hoãn thi Giáo dục thể chất/);
  assert.match(rewriteAcademicFollowUp("Tôi chưa hiểu", history) || "", /hoãn thi/);
  assert.equal(rewriteAcademicFollowUp("Điều kiện tốt nghiệp là gì?", history), null);
  assert.doesNotMatch(rewriteAcademicFollowUp("Cho ví dụ cụ thể", history) || "", /Mức phí|100/);
});

test("giải thích nối tiếp tra lại đúng câu FAQ của người dùng", () => {
  const history = [user("Điều kiện xét tốt nghiệp?"), ai("Các điều kiện gồm..."),
    user("Tôi chưa hiểu"), ai("Mình tách lại từng ý.")];
  assert.equal(faqExplanationQuestion("Giải thích rõ hơn", history), "Điều kiện xét tốt nghiệp?");
  assert.equal(faqExplanationQuestion("Giải thích rõ hơn câu trả lời vừa rồi và giữ đúng nguồn nếu có.", history), "Điều kiện xét tốt nghiệp?");
  assert.equal(faqExplanationQuestion("Tôi chưa hiểu câu trả lời vừa rồi, hãy giải thích dễ hiểu hơn.", history), "Điều kiện xét tốt nghiệp?");
  assert.match(rewriteAcademicFollowUp("Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định.", history) || "", /Điều kiện xét tốt nghiệp/);
  assert.equal(faqExplanationQuestion("Nộp hồ sơ khi nào?", history), undefined);
  assert.equal(faqExplanationQuestion("Giải thích rõ hơn", []), undefined);
});

test("hỏi nhiều lượt giữ khóa, chương trình và ngành người dùng cung cấp", () => {
  const history = [user("Tìm hiểu về học phí"), ai("Bạn muốn tra theo khóa nào?"), user("K29 CMU mới nhất"), ai("Bạn muốn tra ngành nào?")];
  // Bổ sung ngành vào khóa/chương trình đã nêu nhưng không tự thêm năm học.
  const resolved = tuitionFollowUp("ngành Digital Marketing", history)!;
  assert.deepEqual(questionCohorts(resolved), ["29"]);
  assert.match(resolved, /CMU/);
  assert.match(resolved, /Digital Marketing/);
  assert.doesNotMatch(resolved, /2026-2027/);
});

test("đổi ngành và năm thay thông tin cũ; không lấy số từ câu trả lời", () => {
  const history = [user("Học phí K29 ngành Digital Marketing năm 2025-2026?"), ai("1.500.000 đồng"), user("K30 CMU"), ai("Bạn muốn ngành nào?")];
  // Ưu tiên chi tiết sinh viên vừa đổi, đồng thời loại số tiền nằm trong câu trả lời AI.
  const resolved = tuitionFollowUp("ngành Công nghệ phần mềm năm 2026-2027", history)!;
  assert.deepEqual(questionCohorts(resolved), ["30"]);
  assert.match(resolved, /Công nghệ phần mềm/);
  assert.doesNotMatch(resolved, /Digital Marketing|1\.500\.000|2025-2026/);
  assert.match(resolved, /2026-2027/);
});

test("chủ đề mới không bị kéo lại thông tin học phí của lượt trước", () => {
  const history = [user("Học phí K29 mã 102 năm 2026-2027"), ai("..."), user("Lịch thi ở đâu?"), ai("...")];
  // Khi đã chuyển sang lịch thi, một lượt ngắn không được nối về học phí cũ.
  assert.equal(tuitionFollowUp("K30", history), null);
  assert.equal(tuitionFollowUp("điều kiện tốt nghiệp K29", history), null);
  assert.equal(explicitTopicShift("lịch thi ở đâu", [user("Học phí K29"), ai("..."), user("102 CMU")]), true);
});

test("thay mã ngành và hỏi năm mới nhất không tái sử dụng năm cũ", () => {
  const history = [user("Học phí K29 mã 102 năm 2025-2026"), ai("..."), user("mã 116(CMU)")];
  const resolved = tuitionFollowUp("mới nhất", history)!;
  assert.deepEqual(questionMajorCodes(resolved), ["116(cmu)"]);
  assert.doesNotMatch(resolved, /2025-2026|mã chuyên ngành 102/);
});

test("không biến câu hỏi thanh toán cụ thể thành câu hỏi bảng giá", () => {
  const history = [user("Học phí K29 ngành Marketing bao nhiêu?"), ai("...")];
  assert.equal(tuitionFollowUp("cách nộp học phí thế nào?", history), null);
});
