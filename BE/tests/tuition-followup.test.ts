import { test } from "node:test";
import assert from "node:assert/strict";
import { asksForPreviousExample, faqExplanationQuestion, registrationFormContext, reviewedCohortFollowUp, tuitionCatalogueContext, tuitionFollowUp } from "../rag/context";
import { courseRegistrationFormDetails, registrationFormHtml, starterHtmlPage } from "../rag/form-draft";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";

test("nhận lượt bổ sung khóa và chương trình sau câu hỏi học phí", () => {
  const result = tuitionFollowUp("K29 CMU mới nhất", [{ role: "user", content: "tìm hiểu về học phí" }]);
  assert.match(result || "", /K29/);
  assert.match(result || "", /CMU/);
});
test("không mang ngữ cảnh học phí sang câu hỏi mới", () => {
  assert.equal(tuitionFollowUp("lịch thi K29 ở đâu", [{ role: "user", content: "học phí" }]), null);
});

const today = "2026-12-04";
const user = (content: string) => ({ role: "user" as const, content });

test("khóa đứng riêng giữ đúng mục đích hỏi và tôn trọng chủ đề mới nhất", () => {
  const payment = [user("nộp học phí sao"), user("cần nộp học phí cho năm học 2026-2027")];
  assert.match(reviewedCohortFollowUp("K29", payment)!, /^cần nộp học phí/);
  assert.equal(tuitionCatalogueContext("K29", payment, today), null);
  const graduation = [user("học phí của K29"), user("điều kiện để được tốt nghiệp năm học 2026-2027")];
  assert.equal(reviewedCohortFollowUp("k29", graduation), "điều kiện tốt nghiệp của K29");
  assert.equal(tuitionCatalogueContext("K29", graduation, today), null);
  assert.equal(reviewedCohortFollowUp("K29", [user("điều kiện tốt nghiệp đợt tháng 9/2026")]), null);
});

test("hỏi tất cả ngành bỏ phạm vi CMU và lượt ngắn nhớ khóa ngay trước đó", () => {
  const prior = [user("học phí k29 CMU hệ thống thông tin quản lý")];
  assert.deepEqual(tuitionCatalogueContext("học phí của tất cả các ngành", prior, today), {
    catalogue: { cohort: "29", period: "2026-2027", all: true },
  });
  assert.deepEqual(tuitionCatalogueContext("k29", [...prior, user("học phí của tất cả các ngành")], today), {
    catalogue: { cohort: "29", period: "2026-2027", all: true },
  });
});

test("thuộc khóa CMU hoặc chỉ tên ngành thì tìm đúng tập hợp mã và khóa", () => {
  const exact = tuitionCatalogueContext("K29 CMU mới nhất", [user("tìm hiểu về học phí")], today)?.exact;
  assert.match(exact || "", /102\(CMU\), 116\(CMU\) và 410\(CMU\)/);
  const series = tuitionCatalogueContext("hệ thống thông tin quản lý", [user("học phí năm học 2026-2027")], today)?.exact;
  assert.match(series || "", /K27, K28, K29, K30 và K31 mã 410\(CMU\)/);
  assert.equal(tuitionCatalogueContext("hệ thống thông tin quản lý", [user("học phí năm học 2025-2026")], today), null);
  assert.equal(tuitionCatalogueContext("K29 CMU mới nhất", [user("tìm hiểu về học phí")], "2027-08-21"), null);
});

test("câu học phí lịch sử nhận đúng PDF và câu cụ thể dùng câu hỏi trước", () => {
  const answer = reviewedDtuAnswer("học phí năm 2025-2026", today);
  assert.match(answer?.content || "", /25\/09\/2025/);
  assert.equal(answer?.citations.length, 2);
  assert.equal(faqExplanationQuestion("cụ thể", [user("mẫu đăng ký học phần"), user("tra cứu ra cho tôi đi")]), "mẫu đăng ký học phần");
});

test("lượt tra tiếp giữ biểu mẫu học phần và lượt viết code chỉ dùng các ô minh họa", () => {
  const before = [user("code html sao"), user("tạo biểu mẫu"), user("mẫu đăng ký"), user("mẫu đăng ký học phần")];
  assert.equal(registrationFormContext("code html sao", [user("1+1=")]), "html-page");
  assert.match(starterHtmlPage, /<h1>/);
  assert.doesNotMatch(starterHtmlPage, /<form\b/);
  assert.equal(registrationFormContext("tạo biểu mẫu", before.slice(0, 1)), "html");
  assert.equal(registrationFormContext("tra cứu ra cho tôi đi", before), "course-pdf");
  assert.equal(registrationFormContext("cụ thể", [...before, user("tra cứu ra cho tôi đi")]), "course-details");
  assert.match(courseRegistrationFormDetails, /Số tín chỉ.*Mã lớp/);
  assert.match(courseRegistrationFormDetails, /Phòng Tổng hợp/);
  assert.equal(registrationFormContext("code html", [...before, user("tra cứu ra cho tôi đi"), user("cụ thể")]), "course-html");
  assert.match(registrationFormHtml(true), /Mã và tên học phần/);
  assert.match(registrationFormHtml(true), /\[1\]/);
  assert.doesNotMatch(registrationFormHtml(true), /\baction=/);
  assert.equal(registrationFormContext("cụ thể", [...before, user("điều kiện tốt nghiệp")]), null);
  assert.equal(asksForPreviousExample("Cho ví dụ minh họa dễ hiểu cho câu trả lời vừa rồi; ghi rõ đó là ví dụ và không bịa quy định."), true);
});
