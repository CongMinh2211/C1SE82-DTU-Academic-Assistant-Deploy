import { semesterExamOverview } from "../rag/exam-directory";
import { quickConversation } from "../rag/intent";
import test from "node:test";
import assert from "node:assert/strict";
import { tuitionFollowUp, explicitTopicShift, rewriteAcademicFollowUp, faqExplanationQuestion, standaloneAcademicLookup, asksForWebEvidence } from "../rag/context";
import { matchesCapstone, questionCohorts, questionMajorCodes } from "../rag/retrieve";

import { matchesExplicitDocumentScope } from "../rag/source-scope";
import { expandAcademicShorthand } from "../rag/academic-shorthand";
import { conversationSummary } from "../rag/dialogue";
import { reviewedCapstoneDefense, reviewedDtuAnswer, reviewedGraduationExamSchedule, reviewedGraduationCriterion, reviewedRetake, reviewedThesisCase } from "../rag/reviewed-dtu-answer";

test("December 2026 separates permission to defend from graduation recognition", () => {
  const faq = "Sinh viên chưa có chứng chỉ GDQP-AN hoặc chưa đạt chuẩn Tin học/Ngoại ngữ có được bảo vệ KLTN không?";
  const answer = reviewedDtuAnswer(faq, "2026-12-04");
  assert.equal(answer?.status, "answered");
  assert.match(answer.content, /^Có\./);
  assert.match(answer.content, /vẫn phải hoàn thành để được xét công nhận tốt nghiệp/);
  assert.deepEqual(answer.citations.map(citation => citation.page), [6, 7]);
  assert.equal(reviewedDtuAnswer(faq, "2027-01-04"), null);
  assert.equal(reviewedDtuAnswer(faq + " Đợt tháng 6/2026.", "2026-12-04"), null);
});
import { answerLanguageForQuestion } from "../rag/translate-answer";

type Turn = { role: "user" | "assistant"; content: string };
const user = (content: string): Turn => ({role:"user",content});
const ai = (content: string): Turn => ({role:"assistant",content});

test("tra cứu thông báo có số xác định không cần mô hình phân loại, kể cả khi có lịch sử", () => {
  const history = [user("Học phí K29 là bao nhiêu?")];
  assert.equal(standaloneAcademicLookup("Thông báo 1411 ghi ngày nào bắt đầu thi tốt nghiệp?", history), true);
  assert.equal(standaloneAcademicLookup("Vẫn theo 1411, em được xét vớt không?", history), true);
  assert.equal(standaloneAcademicLookup("Theo thông báo 1411 em nên soạn mail như thế nào?", history), false);
  assert.equal(standaloneAcademicLookup("Vậy em được xét không?", history), false);
});

test("Thông báo 1411 áp dụng điểm, xét vớt và lịch bảo vệ đúng phạm vi, đúng trang", () => {
  const today = "2026-12-05";
  const gpa = "Theo thông báo 1411 đợt tháng 12/2026, nếu chuyên ngành cho chọn thi hoặc khóa luận, GPA 3,10 và không nợ học phần thì em đạt mốc GPA chọn khóa luận chưa?";
  const answer = reviewedThesisCase(gpa, undefined, today);
  assert.match(answer?.content ?? "", /3,10\/4,00.*chưa đạt mốc GPA 3,20/);
  assert.equal(answer?.citations[0].page, 3);
  assert.match(reviewedThesisCase(gpa.replace("3,10", "3.25"), undefined, today)?.content ?? "", /3,25\/4,00.*\*\*đạt mốc GPA 3,20/);
  assert.equal(reviewedThesisCase(gpa.replace("12/2026", "6/2027"), undefined, today), null);
  assert.equal(reviewedThesisCase(gpa.replace("1411", "3122"), undefined, today), null);
  const prerequisite = "Vậy nếu học 120 tín chỉ, còn 6 tín chỉ chưa hoàn thành và có F ở học phần tiên quyết thì được xét vớt không?";
  assert.match(reviewedThesisCase(prerequisite, gpa, today)?.content ?? "", /6\/120.*5%.*không đạt điều kiện xét vớt/);
  assert.equal(reviewedThesisCase(prerequisite, "Học phí DTU", today), null);
  assert.equal(reviewedThesisCase(prerequisite.replace("có F", "không có F"), gpa, today), null);
  const schedule = reviewedThesisCase("Thông báo 1411 ghi khung thời gian bảo vệ KLTN/ĐATN đợt tháng 12/2026 bắt đầu và kết thúc ngày nào?", undefined, today);
  assert.match(schedule?.content ?? "", /20\/12\/2026 đến 23\/12\/2026.*không ghi riêng ngày bảo vệ KLTN/);
  assert.equal(schedule?.citations[0].page, 2);
});

test("a thesis follow-up keeps the notice round and uses the supplied GPA", () => {
  const starter = "Thông báo 1411 – Kế hoạch tốt nghiệp tháng 12/2026. Điều kiện KLTN";
  const question = "Ngành em cho chọn giữa thi và làm khóa luận, em GPA 3,10 và không nợ môn thì sao?";
  assert.match(reviewedThesisCase(question, starter, "2026-12-15")?.content ?? "", /3,10.*chưa đạt mốc GPA 3,20/);
  assert.equal(reviewedThesisCase(question, "Điều kiện học bổng", "2026-12-15"), null);
  assert.equal(reviewedThesisCase(question + " Đợt tháng 9/2026", starter, "2026-12-15"), null);
  assert.equal(matchesExplicitDocumentScope(starter, "Kế hoạch tốt nghiệp tháng 9/2026"), false);
  assert.equal(matchesExplicitDocumentScope(starter, "Quy chế đào tạo trình độ đại học"), true);
});

test("recognition follow-ups use the cited notice and preserve the distinction from defense", () => {
  const december = "Thông báo 1411 – Kế hoạch tốt nghiệp tháng 12 năm 2026";
  const first = reviewedGraduationCriterion("Vậy rèn luyện dưới mức Trung bình thì sao?", december);
  assert.match(first?.content ?? "", /chưa đáp ứng điều kiện này.*rèn luyện toàn khóa/);
  assert.equal(first?.citations[0].page, 6);
  assert.match(reviewedGraduationCriterion("Chưa có GDQP-AN thì đã được công nhận tốt nghiệp chưa?", december)?.content ?? "", /chưa đáp ứng/);
  assert.equal(reviewedGraduationCriterion("Thiếu GDQP-AN có được bảo vệ không?", december), null);
  assert.equal(reviewedGraduationCriterion("Rèn luyện dưới Trung bình đợt tháng 9/2026 thì sao?", december), null);
  assert.equal(matchesExplicitDocumentScope(december, "Kế hoạch tốt nghiệp tháng 9 năm 2026"), false);
});

test("lịch thi tốt nghiệp giữ giờ kế hoạch và cả hai ca trong phụ lục ban hành sau", async () => {
  const today = "2026-12-05";
  const question = "Theo thông báo 1411 đợt tháng 12/2026, thi các học phần tốt nghiệp lúc mấy giờ và ngày nào?";
  const schedule = await reviewedGraduationExamSchedule(question, undefined, today);
  assert.equal(schedule?.status, "answered");
  assert.match(schedule.content, /13h00 ngày 12\/12\/2026.*13h00 và 15h00 ngày 12\/12\/2026.*120 Hoàng Minh Thảo/);
  assert.deepEqual(schedule.citations.map(({ title, page, pageEnd }) => [title.match(/\b(?:1411|1933)\b/)?.[0], page, pageEnd]), [
    ["1411", 2, 2], ["1933", 3, 4],
  ]);
  assert.equal((await reviewedGraduationExamSchedule("Thi TN lúc mấy h?", undefined, today))?.status, "answered");
  assert.equal((await reviewedGraduationExamSchedule("Vậy thi ở đâu?", question, today))?.status, "answered");
  assert.equal(await reviewedGraduationExamSchedule("Vậy thi ở đâu?", "Lịch khảo sát Tin học", today), null);
  assert.equal(await reviewedGraduationExamSchedule(question.replace("12/2026", "6/2026"), undefined, today), null);
  assert.equal(await reviewedGraduationExamSchedule("Thi TN lúc mấy h?", undefined, "2027-01-03"), null);
});

test("Thông báo 1411 tách lịch học từ 26/10 và lịch thi ngày 12/12", async () => {
  const today = "2026-12-05";
  const question = "Thông báo 1411 ghi thời điểm học các học phần thi tốt nghiệp đợt tháng 12/2026 bắt đầu khi nào?";
  const result = await reviewedGraduationExamSchedule(question, undefined, today);
  assert.equal(result?.status, "answered");
  assert.match(result.content, /26\/10\/2026.*05\/12\/2026.*MyDTU/);
  assert.doesNotMatch(result.content, /12\/12\/2026|15h00/);
  assert.equal(result.citations[0]?.page, 2);
  assert.match(result.citations[0]?.title ?? "", /1411/);
  const followUp = await reviewedGraduationExamSchedule("Còn lịch học cụ thể xem ở đâu?", question, today);
  assert.match(followUp?.content ?? "", /^Bạn xem lịch học cụ thể trên MyDTU/);
  assert.equal(await reviewedGraduationExamSchedule(question.replace("12/2026", "6/2027"), undefined, today), null);
  assert.equal(await reviewedGraduationExamSchedule(question.replace("1411", "1933"), undefined, today), null);
});

test("lịch Capstone tháng 12/2026 dùng PDF hội đồng và giữ mã nhóm ở lượt hỏi tiếp", () => {
  const today = "2026-12-05";
  const query = "lịch bảo vệ capstone 1";
  const overview = reviewedCapstoneDefense(query, undefined, today);
  assert.equal(overview?.status, "answered");
  assert.match(overview.content, /14 đến 20\/12\/2026.*An ninh mạng.*14 và 15\/12\/2026/);
  assert.match(overview.citations[0].url ?? "", /639320603601296068.*\.pdf$/);
  assert.deepEqual([overview.citations[0].page, overview.citations[0].pageEnd], [4, 12]);
  const group = reviewedCapstoneDefense("nhóm c1se11", query, today);
  assert.match(group?.content ?? "", /C1SE\.11.*chiều ngày 14\/12\/2026.*Hội đồng 1.*505G/);
  assert.equal(group?.citations[0].page, 4);
  const otherLevel = reviewedCapstoneDefense("nhóm C2NE.01 bảo vệ khi nào?", undefined, today);
  assert.match(otherLevel?.content ?? "", /Capstone 2.*tối ngày 13\/12\/2026.*Hội đồng 22/);
  assert.equal(otherLevel?.citations[0].page, 3);
  assert.equal(reviewedCapstoneDefense(query + " tháng 6/2027", undefined, today), null);
  assert.equal(reviewedCapstoneDefense(query, undefined, "2027-01-03"), null);
  assert.equal(reviewedCapstoneDefense("nhóm C1SE.11", "lịch bảo vệ capstone 1 tháng 6/2026", today), null);
});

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

test("tóm tắt và giải thích đúng đoạn chat trước, phân biệt yêu cầu tóm tắt tài liệu", () => {
  const history = [user("Đồ án Capstone 1"), ai("Đây là đồ án nhóm. [1]")];
  assert.match(conversationSummary("Tóm tắt đoạn chat phía trên", history)?.content || "", /Đồ án Capstone 1.*\n.*đồ án nhóm/);
  assert.match(conversationSummary("Giải thích đoạn chat trên", history)?.content || "", /^Giải thích đoạn chat/);
  assert.equal(conversationSummary("Tóm tắt tài liệu về tốt nghiệp", history), null);
});

test("trả lời FAQ có nguồn theo phạm vi, không trộn Capstone 2 và giới hạn đợt tốt nghiệp", () => {
  const capstone = reviewedDtuAnswer("đồ án capstone 1")!;
  assert.match(capstone.content, /3 tín chỉ/);
  assert.match(capstone.citations[0].url || "", /duytan\.edu\.vn/);
  assert.equal(matchesCapstone("đồ án capstone 1", "Đăng ký Capstone 2"), false);
  assert.equal(matchesCapstone("capstone 1", "Capstone 1 và Capstone 2"), true);
  assert.equal(matchesCapstone("Lịch bảo vệ đồ án Capstone 1 và 2 chuẩn CMU", "Lịch bảo vệ Capstone 2"), true);
  assert.equal(matchesCapstone("Lịch bảo vệ Capstone 1 & 2", "Hội đồng Capstone 2"), true);
  assert.equal(matchesCapstone("Lịch bảo vệ Cap 1, 2", "Hội đồng Capstone 2"), true);
  assert.equal(matchesCapstone("Lịch bảo vệ Capstone 1/2", "Hội đồng Capstone 2"), true);
  assert.equal(matchesCapstone("xin cấp 1 giấy xác nhận", "Capstone 2"), true);
  const question = "Sinh viên cần thỏa mãn những điều kiện gì để được xét công nhận tốt nghiệp?";
  const graduation = reviewedDtuAnswer(question, "2026-12-04")!;
  assert.match(graduation.content, /2,00\/4,00/);
  assert.match(graduation.citations[0].scope, /1411\/TB-DHDT/);
  assert.match(graduation.citations[0].url || "", /\.pdf$/);
  assert.equal(graduation.citations[0].page, 6);
  assert.match(graduation.content, /5,5 điểm/);
  assert.equal(reviewedDtuAnswer(question, "2027-02-01"), null);
});

test("nhận diện tiếng Hàn và tiếng Trung khi chọn theo câu hỏi", () => {
  assert.equal(answerLanguageForQuestion("auto", "졸업 요건은 무엇인가요?"), "ko");
  assert.equal(answerLanguageForQuestion("auto", "毕业条件是什么？"), "zh");
  assert.equal(answerLanguageForQuestion("zh", "Xin chào"), "zh");
});

test("câu tiếng Việt viết tắt và cách nói ngắn vẫn dùng đúng nguồn", () => {
  for (const question of ["điều kiện tốt nghiệp", "dk t.n. voi", "đk tn ntn", "Cho em hỏi đk tn ở DTU ạ", "Tốt nghiệp cần điều kiện gì?"]) {
    assert.match(reviewedDtuAnswer(question, "2026-12-04")?.citations[0].title || "", /1411/);
  }
  assert.match(reviewedDtuAnswer("đk tn tháng 9/2026", "2026-12-04")?.citations[0].title ?? "", /1039/);
  assert.equal(reviewedDtuAnswer("đk tn, thiếu GDQP có được bảo vệ KLTN?", "2026-12-04"), null);
  const explained = reviewedDtuAnswer("đk tn", "2026-12-04", true);
  assert.match(explained?.content || "", /ba nhóm/);
  assert.equal(explained?.citations[0].page, 6);
  assert.equal(expandAcademicShorthand("lich thi GDTC 101"), "lich thi GDTC 101");
  assert.equal(expandAcademicShorthand("đk hp K31 ntn"), "đăng ký học phần K31 ntn");
  assert.match(reviewedDtuAnswer("đồ án capstone1", "2026-12-04")?.content || "", /3 tín chỉ/);
});

test("hoãn thi GDTC dùng đúng mẫu của Trung tâm từ tháng 1/2026", () => {
  const q = "Tìm trên web chính thức của DTU: nếu sinh viên không thể dự thi Giáo dục thể chất, cần làm gì để xin hoãn thi và đăng ký thi ghép? Cho mình đường dẫn nguồn.";
  for (const question of [q, "hoan thi gdtc ntn"]) {
    const answer = reviewedDtuAnswer(question, "2026-12-04");
    assert.match(answer?.citations[0].url || "", /gdtc-hoan-thi-va-thi-ghep\.pdf$/);
    assert.match(answer?.content || "", /12 tháng/);
    assert.doesNotMatch(answer?.content || "", /\\n/);
  }
  assert.equal(reviewedDtuAnswer("hoãn thi gdtc năm 2025", "2026-12-04"), null);
  assert.equal(reviewedDtuAnswer("lệ phí thi ghép gdtc bao nhiêu", "2026-12-04"), null);
});

test("Capstone 2 có mã học phần, điều kiện tiên quyết và nguồn DTU riêng", () => {
  for (const question of ["đồ án capstone 2", "capstone2", "CMU-SE 451", "điều kiện học capstone 2"]) {
    const answer = reviewedDtuAnswer(question, "2026-12-04");
    assert.match(answer?.content || "", /CMU-SE 451.*3 tín chỉ/);
    assert.match(answer?.content || "", /tiên quyết.*CMU-SE 450/);
    assert.match(answer?.content || "", /demo, poster/);
    assert.equal(answer?.citations.length, 2);
    assert.match(answer?.citations[0].url || "", /\/614$/);
  }
  const mis = reviewedDtuAnswer("Capstone 2 ngành HTTTQL");
  assert.match(mis?.content || "", /CMU-IS 451.*CMU-IS 450/);
  assert.match(mis?.citations[0].url || "", /\/626$/);
  assert.equal(reviewedDtuAnswer("Lịch bảo vệ Capstone 2 tháng 12/2026"), null);
  assert.equal(reviewedDtuAnswer("Capstone 2 chương trình An ninh mạng"), null);
});

test("reviewed DTU form lookups cite only the matching PDF and keep their scope", () => {
  assert.match(reviewedDtuAnswer("Mẫu đơn xin bảo lưu")?.citations[0].url || "", /Bao-luu\.pdf$/);
  assert.match(reviewedDtuAnswer("mau don xin di hoc lai sau bao luu")?.content || "", /một học kỳ/);
  assert.match(reviewedDtuAnswer("Mẫu đơn thôi học")?.citations[0].url || "", /Thoi-hoc\.pdf$/);
  assert.match(reviewedDtuAnswer("thông báo nộp học phí HK1 2026-2027", "2026-12-04")?.citations[0].url || "", /tbnophocphihki20262027\.pdf$/);
  assert.equal(reviewedDtuAnswer("quy trình đăng ký học lại một môn"), null);
  assert.equal(reviewedDtuAnswer("thông báo nộp học phí HK2 2026-2027", "2026-12-04"), null);
  assert.match(rewriteAcademicFollowUp("Mình cần làm bước gì tiếp theo theo nguồn vừa dùng?", [user("Mẫu đơn xin bảo lưu")]) || "", /Mẫu đơn xin bảo lưu/);
});

test("câu Capstone gõ tắt giữ cấp độ, nhóm và nguồn qua các lượt", () => {
  const today = "2026-12-05";
  const first = { role: "user", content: "lịch báo cáo cap" } as const;
  const answer = reviewedCapstoneDefense(first.content, undefined, today);
  assert.match(answer?.content ?? "", /Capstone 1.*14 đến 20/);
  assert.match(answer?.content ?? "", /Capstone 2.*13 và 14/);
  assert.match(answer?.citations[0].url ?? "", /dshoidongcapstone/);
  const group = { role: "user", content: "nhóm c1se11" } as const;
  const selected = reviewedCapstoneDefense(group.content, [first], today);
  const location = reviewedCapstoneDefense("ở đâu?", [first, group], today);
  assert.match(selected?.content ?? "", /C1SE\.11.*phòng/);
  assert.match(location?.content ?? "", /C1SE\.11.*phòng.*Tòa G/);
  assert.doesNotMatch(location?.content ?? "", /Khung giờ chung/);
  assert.equal(reviewedCapstoneDefense("lịch cấp bằng", [first], today), null);
});

test("rớt môn, hỏi tiếp môn tự chọn rồi xin ví dụ đều bám đúng nguồn", () => {
  const today = "2026-12-05";
  const first = { role: "user", content: "nếu em học rớt môn thì phải làm sao" } as const;
  const next = { role: "user", content: "còn môn tự chọn thì sao" } as const;
  const answer = reviewedRetake(first.content, [], today);
  assert.match(answer?.content ?? "", /myDTU/);
  assert.equal(answer?.citations[0].page, 11);
  const follow = reviewedRetake(next.content, [first], today);
  assert.match(follow?.content ?? "", /cùng nhóm tự chọn/);
  const example = reviewedRetake("cho vd", [first, next], today);
  assert.match(example?.content ?? "", /^Ví dụ minh họa/);
  assert.match(example?.content ?? "", /môn B.*trong cùng nhóm/);
  assert.equal(example?.citations[0].url, answer?.citations[0].url);
  assert.equal(reviewedRetake("cho vd", [first, { role: "user", content: "học phí" }], today), null);
});

test("lịch học kì viết tắt có đúng đợt và ngay lượt sau tra được bản điều chỉnh", () => {
  const question = "lịch thi học kì 2 năm 2026";
  const overview = semesterExamOverview(question);
  assert.match(overview?.content ?? "", /2025–2026.*18–31\/05\/2026/);
  assert.equal(overview?.citations.length, 3);
  assert.match(overview?.citations[0].url ?? "", /chinh-thuc\.xlsx$/);
  assert.match(semesterExamOverview("còn bản điều chỉnh?", question)?.content ?? "", /28\/05\/2026/);
  assert.equal(semesterExamOverview("lịch thi học kỳ 2 năm học 2026-2027"), null);
  assert.match(quickConversation("bạn tên gì?") ?? "", /Trợ lý học vụ DTU/);
  assert.equal(quickConversation("bạn tên gì? học phí kỳ này"), null);
});

test("a personal report and a bare course type can carry a later cohort without repeating the question", async () => {
  const { rewriteAcademicFollowUp } = await import("../rag/context");
  const history = [
    { role: "user" as const, content: "tôi rớt 2 môn rồi" },
    { role: "assistant" as const, content: "Môn bắt buộc hay tự chọn?" },
    { role: "user" as const, content: "môn tự chọn á" },
    { role: "assistant" as const, content: "Xem quy định về môn cùng nhóm." },
  ];
  const next = rewriteAcademicFollowUp("K28 công nghệ phần mềm", history);
  assert.match(next ?? "", /rớt 2 môn.*tự chọn.*K28/);
  assert.equal(rewriteAcademicFollowUp("lịch thi IELTS tháng 5", history), null);
});

test("colloquial requests route capability lookup and academic retake without requiring the model", async () => {
  const { answerQuestion } = await import("../rag/answer");
  assert.equal((await answerQuestion("ban lam dc gi", [], false)).reason, "capabilities");
  const question = "tôi rớt 1 môn rồi";
  const retake = await answerQuestion(question, [], false);
  assert.equal(retake.status, "answered");
  assert.match(retake.content, /Môn bạn vừa rớt là môn bắt buộc hay tự chọn\?/);
  const elective = await answerQuestion("môn tự chọn á", [
    { role: "user", content: question },
    { role: "assistant", content: retake.content, status: retake.status, citations: retake.citations },
  ], false);
  assert.match(elective.content, /môn tương đương/);
  assert.match(elective.citations[0].section, /Điều 12/);
});

test("a dated fee notice never falls through to another term's directory link", async () => {
  const { portalAnswer } = await import("../rag/portal");
  assert.equal(portalAnswer("Xem cách nộp học phí học kỳ 2 năm học 2025–2026"), null);
  assert.equal(portalAnswer("xin link nộp học phí học kỳ hè"), null);
  assert.ok(portalAnswer("Nộp học phí thế nào?"));
});
test("calculator respects parentheses and rejects incomplete or unsafe input", async () => {
  const { calculateExpression } = await import("../rag/calculator");
  assert.match(calculateExpression("(7 + 11) / (2 - 5)") ?? "", /= -6$/);
  assert.equal(calculateExpression("(7 + 11 / 2"), undefined);
  assert.equal(calculateExpression("2(4 + 5)"), undefined);
  assert.equal(calculateExpression("6 / (2 - 2)"), undefined);
  assert.equal(calculateExpression("16 tín chỉ nhân 1.270.000 bằng bao nhiêu?"), "16 * 1270000 = 20320000");
  assert.equal(calculateExpression("2,5 cộng 3 là bao nhiêu?"), "2.5 + 3 = 5.5");
  assert.equal(calculateExpression("15 tín chỉ nhân học phí chính thức K29"), undefined);
});

test("academic shorthand keeps the full Vietnamese noun phrase", async () => {
  const { expandAcademicShorthand } = await import("../rag/academic-shorthand");
  assert.equal(expandAcademicShorthand("đăng ký môn học ở trường"),"đăng ký học phần ở trường");
  assert.equal(expandAcademicShorthand("dang ky mon hoc o truong"),"đăng ký học phần o truong");
});

test("graduation progress carries missed credits and language across course and programme details", async () => {
  const { reviewedGraduationProgress } = await import("../rag/reviewed-dtu-answer");
  const first = "Còn nợ mấy học phần, chưa đạt chuẩn đầu ra tiếng Anh, em xét tốt nghiệp đợt tới được không?";
  const details = "K30 PSU, có môn bắt buộc và môn tự chọn";
  const answer = reviewedGraduationProgress(details, [{ role: "user", content: first }]);
  assert.equal(answer?.diagnostic?.kind, "partial");
  assert.match(answer?.content || "", /K30 PSU/);
  assert.match(answer?.content || "", /học lại đúng môn/);
  assert.match(answer?.content || "", /chuẩn ngoại ngữ/);
  assert.deepEqual(answer?.citations.map(c => c.page), [27, 11]);
  assert.equal(reviewedGraduationProgress(details, [{ role: "user", content: first }, { role: "user", content: "Em hỏi lịch thi kỳ khác" }]), null);
});

test("a generic request to explain conditions refers to the preceding topic", async () => {
  const { previousAnswerIntent } = await import("../rag/dialogue");
  assert.equal(previousAnswerIntent("giải thích điều kiện quan trọng và cho mình nguồn"), "explanation");
  assert.equal(previousAnswerIntent("giải thích điều kiện xét tốt nghiệp ngành du lịch"), null);
  assert.equal(previousAnswerIntent("explain the requirements for the physics course"), null);
});

test("explicit official source searches are distinct from asking for prior citations", () => {
  assert.equal(asksForWebEvidence("Tìm nguồn chính thức DTU giúp em: phúc khảo trong bao nhiêu ngày?"), true);
  assert.equal(asksForWebEvidence("tra cuu giup minh van ban cua DTU ve doi nganh"), true);
  assert.equal(asksForWebEvidence("nguồn đâu?"), false);
  assert.equal(asksForWebEvidence("cho em câu trả lời có nguồn"), false);
});

test("tuitionFollowUp never hijacks unrelated non-tuition follow-ups containing 'còn ... thì sao' or a year/cohort", () => {
  const tuitionHistory = [
    { role: "user" as const, content: "Học phí ngành Công nghệ phần mềm chuẩn CMU K29 năm học 2026-2027 là bao nhiêu?" },
    { role: "assistant" as const, content: "Khóa K29 mã 102(CMU): 17.600.000 đồng/học kỳ." },
  ];
  // Legitimate tuition follow-ups continue working
  assert.match(tuitionFollowUp("K30 thì sao?", tuitionHistory) || "", /K30/);
  assert.match(tuitionFollowUp("Đổi sang K30 thì sao?", tuitionHistory) || "", /K30/);
  assert.match(tuitionFollowUp("Nếu cả hai khóa đó thì sao?", tuitionHistory) || "", /K29/);
  assert.match(tuitionFollowUp("Còn mã 102 hệ thường thì sao?", tuitionHistory) || "", /hệ chuẩn/);
  assert.match(tuitionFollowUp("Nhầm, mình hỏi hệ thường chứ không phải CMU", tuitionHistory) || "", /hệ chuẩn/);
  // Unrelated non-tuition follow-ups must NEVER be hijacked into structured_tuition
  for (const offTopic of [
    "Còn lịch nghỉ Tết năm học 2026-2027 thì sao?",
    "Còn thủ tục vay vốn tín dụng sinh viên năm học 2026-2027 thì sao?",
    "Còn điểm rèn luyện K29 thì sao?",
    "Còn cố vấn học tập năm 2018 thì sao?",
    "Còn khai báo ngoại trú 2026-2027 thì sao?",
    "Còn mượn sách thư viện K29 thì sao?",
    "Còn câu lạc bộ sinh viên năm 2026-2027 thì sao?",
  ]) {
    assert.equal(tuitionFollowUp(offTopic, tuitionHistory), null, offTopic);
  }
});
