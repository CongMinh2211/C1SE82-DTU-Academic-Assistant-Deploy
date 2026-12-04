import type { Answer } from "./answer";
import { universityDate } from "./date";
import { expandAcademicShorthand } from "./academic-shorthand";
import { faqQuestionKey } from "./faq-answer";
import { findAcademicForm } from "../../FE/lib/academic-forms";

const academicFormsBase = "https://files01.duytan.edu.vn/svruploads/is-duytan/";
const tuitionNoticeUrl = academicFormsBase + "639202195162387320-tbnophocphihki20262027.pdf";
const graduationUrl = "https://files01.duytan.edu.vn/svruploads/set-duytan/639235058923923299-khtn122026.pdf";
const graduationOfficeUrl = "https://pdaotao.duytan.edu.vn/uploads/Mark/KE%20HOACH%20TOT%20NGHIEP%20THANG%2012-2026_1.pdf";
const physicalEducationForm = "https://files01.duytan.edu.vn/svruploads/gdtcqp-duytan/639033748103443609-gdtc-hoan-thi-va-thi-ghep.pdf";
const capstoneUrl = "https://is.duytan.edu.vn/chuong-trinh-cmu/software-engineering/mo-ta-mon-hoc4dtup/mo-ta-mon-hoc-b09";

const capstoneTwoUrl = "https://is.duytan.edu.vn/en/programs-curriculum/software-engineering/1/18/curriculum-bachelor-degree-in-software-engineering/614";
const capstoneTwoMisUrl = "https://is.duytan.edu.vn/en/programs-curriculum/management-information-system/2/50/curriculum-bachelor-degree-in-management-information-system/626";
const softwareCoursesUrl = "https://is.duytan.edu.vn/en/programs/software-engineering/course-description-bachelor-degree-in-software-engineering/software-engineering-courses-core-description-s5x";

function fromOfficialSource(url: string, title: string, section: string, quote: string, scope: string, content: string, page = 1): Answer {
  return {
    status: "answered", reason: "reviewed_dtu_source", webStatus: "not_needed", retrieval: [],
    content: content.includes("[1]") ? content : content + " [1]",
    citations: [{
      id: "1", chunkId: "web:" + url, documentId: "web", revisionId: "web",
      title, version: 1, page, pageEnd: page, section, quote, scope, url, sourceTier: "official",
    }],
  };
}

export function reviewedDtuAnswer(question: string, today = universityDate(), explain = false): Answer | null {
  const key = faqQuestionKey(expandAcademicShorthand(question))
    .replace(/^(?:cho minh hoi|cho em hoi|minh muon hoi|em muon hoi|xin hoi) /, "")
    .replace(/(?: (?:voi|a|nhe|nhi|vay|ak))+$/, "");
  const form = findAcademicForm(key);
  if (form) {
    const page = form.id === "course" && !/\brut\b/.test(key) ? 5 : form.page;
    return fromOfficialSource(form.url, form.sourceTitle, form.title, form.quote, form.scope,
      `${form.instructions} [1]\n\n${form.scope}`, page);
  }
  if (/^(?:mau )?don (?:xin |de nghi )?bao luu(?: ket qua hoc tap)?(?: (?:o dau|tai o dau))?$/.test(key)) {
    return fromOfficialSource(
      academicFormsBase + "638961140798980768-2.Don-xin-Bao-luu.pdf", "Đơn đề nghị bảo lưu kết quả học tập – Khoa Đào tạo Quốc tế DTU",
      "Ghi chú trên mẫu đơn", "SV nộp đơn tại Phòng Tổng hợp của Trường đào tạo",
      "Mẫu đơn công khai của Khoa Đào tạo Quốc tế.",
      "Bạn có thể tải mẫu Đơn đề nghị bảo lưu kết quả học tập của Khoa Đào tạo Quốc tế [1]. Điền thời gian xin bảo lưu, lý do, số kỳ đã học và đã đóng học phí. Mẫu có phần ký của sinh viên, phụ huynh và cố vấn học tập. Ghi chú trên mẫu hướng dẫn nộp tại Phòng Tổng hợp của Trường đào tạo.",
    );
  }
  if (/^(?:mau )?don (?:xin |de nghi )?(?:xet )?(?:di )?hoc lai sau (?:khi )?(?:bao luu|nghi hoc|tam ngung hoc)(?: (?:o dau|tai o dau))?$/.test(key)) {
    return fromOfficialSource(
      academicFormsBase + "638961140799591021-3.Don-xin-Hoc-lai.pdf", "Đơn đề nghị xét học lại – Khoa Đào tạo Quốc tế DTU",
      "Đơn đề nghị xét học lại", "ĐƠN ĐỀ NGHỊ XÉT HỌC LẠI",
      "Mẫu dùng để xin trở lại học sau thời gian nghỉ, bảo lưu hoặc tạm ngưng.",
      "Bạn có thể tải mẫu Đơn đề nghị xét học lại của Khoa Đào tạo Quốc tế [1]. Mẫu yêu cầu ghi lý do, thời gian đã nghỉ và thông tin quyết định bảo lưu hoặc tạm ngưng học nếu thuộc diện đó. Mẫu cũng ghi sinh viên nghỉ từ một học kỳ trở lên cần có xác nhận của địa phương hoặc cơ quan đang công tác.",
    );
  }
  if (/^(?:mau )?don (?:xin |de nghi )?thoi hoc(?: (?:o dau|tai o dau))?$/.test(key)) {
    return fromOfficialSource(
      academicFormsBase + "638961140800108978-4.Don-xin-Thoi-hoc.pdf", "Đơn đề nghị thôi học – Khoa Đào tạo Quốc tế DTU",
      "Ghi chú trên mẫu đơn", "SV nộp đơn tại Phòng Tổng hợp của Trường đào tạo",
      "Mẫu đơn công khai của Khoa Đào tạo Quốc tế.",
      "Bạn có thể tải mẫu Đơn đề nghị thôi học của Khoa Đào tạo Quốc tế [1]. Điền thông tin sinh viên, ngành và lý do. Mẫu có phần xác nhận của phụ huynh và cố vấn học tập; ghi chú hướng dẫn nộp tại Phòng Tổng hợp của Trường đào tạo.",
    );
  }
  if (today >= "2026-08-21" && /^(?:xin |cho minh )?thong bao (?:ve viec )?nop hoc phi (?:hk i|hk1|hk 1|hoc ky (?:i|1)) (?:nam hoc )?2026 2027(?: o dau)?$/.test(key)) {
    return fromOfficialSource(
      tuitionNoticeUrl, "Thông báo nộp học phí học kỳ I năm học 2026–2027 – PDF DTU",
      "Thông báo nộp học phí học kỳ I", "V/v nộp học phí học kỳ I năm học 2026–2027",
      "Thông báo áp dụng cho học kỳ I năm học 2026–2027.",
      "Đây là thông báo nộp học phí học kỳ I năm học 2026–2027 của DTU [1]. Bạn xem thời hạn, đối tượng và cách nộp trong PDF. Khi thanh toán cho học kỳ khác, dùng thông báo đúng học kỳ đang nộp.",
    );
  }
  if (today >= "2026-01-01" && /\bgiao duc the chat\b/.test(key)
      && /\b(?:hoan thi|thi ghep)\b/.test(key)
      && !/\b(?:20[0-9]{2}|le phi|bao nhieu tien|nop phi|lich thi ghep|thi ghep ngay nao)\b/.test(key)) {
    return fromOfficialSource(
      physicalEducationForm, "Đơn đề nghị hoãn thi và thi ghép Giáo dục thể chất – Đại học Duy Tân",
      "Đề nghị hoãn thi và xác nhận thi ghép lần sau", "SV nộp đơn tại Trung tâm GDTC & QP;",
      "Mẫu dành riêng cho các học phần Giáo dục thể chất, Trung tâm GDTC–QP công bố áp dụng từ tháng 01/2026.",
      "Nếu không thể dự thi Giáo dục thể chất, bạn dùng mẫu đơn của Trung tâm GDTC–QP đang áp dụng từ tháng 01/2026 [1].\n\n1. Xin hoãn thi: ghi học phần, mã lớp, lịch thi cũ, thông tin học phí và lý do hoãn. Ký tên rồi nộp đơn tại Trung tâm GDTC–QP, phòng 124 nhà A, 120 Hoàng Minh Thảo. Mẫu có phần xác nhận của Trung tâm và Ban Đào tạo.\n2. Khi có lớp tổ chức thi lại học phần đó, điền phần «Xác nhận thi ghép lần sau» với mã học phần, lớp ghép, ngày và giờ thi. Mẫu ghi nơi Ban Đào tạo xác nhận là phòng 202, 03 Quang Trung.\n\nThời gian hoãn tối đa 12 tháng kể từ ngày Ban Đào tạo phê duyệt đơn [1].",
    );
  }
  if (/^(?:do an )?capstone 1(?: la gi)?$/.test(key)) {
    return fromOfficialSource(
      capstoneUrl, "Mô tả môn học Kỹ thuật Phần mềm chuẩn CMU – Khoa Đào tạo Quốc tế DTU",
      "Mục 45 · Đồ án Capstone 1", "Các nhóm báo cáo về tiến độ dự án của họ bằng cách thuyết trình và gửi các bài tập liên quan đến dự án.",
      "Mô tả học phần Kỹ thuật Phần mềm chuẩn CMU. Lịch thực hiện theo từng đợt.",
      "Trong chương trình Kỹ thuật Phần mềm chuẩn CMU tại DTU, Capstone 1 là đồ án nhóm 3 tín chỉ. Nhóm xây dựng một sản phẩm phần mềm hoặc hệ thống và báo cáo tiến độ qua các buổi trình bày và bài nộp.\n\nBốn phần cần chuẩn bị theo mô tả học phần\n1. Đề xuất đề tài và ý tưởng.\n2. Viết đặc tả yêu cầu phần mềm hoặc hệ thống.\n3. Thiết kế và xây dựng mô hình.\n4. Triển khai, trình bày sản phẩm hoặc dịch vụ của nhóm.",
    );
  }
  if (/^(?:(?:do an )?(?:tot nghiep )?capstone 2(?: la gi| gom gi| ntn| can gi| co bao nhieu tin chi| bao nhieu tin chi)?|dieu kien (?:hoc |lam )?(?:do an )?capstone 2|cmu se 451(?: la gi)?)$/.test(key)) {
    const answer = fromOfficialSource(
      capstoneTwoUrl, "Capstone Project for Software Engineering 2 – Khoa Đào tạo Quốc tế DTU",
      "CMU-SE 451", "Course Number: CMU-SE 451. Number of Credit Hours: 3 Credits.",
      "Chương trình Kỹ thuật Phần mềm chuẩn CMU.",
      "Trong chương trình Kỹ thuật Phần mềm chuẩn CMU của DTU, Capstone 2 là học phần CMU-SE 451, gồm 3 tín chỉ. Học phần tiên quyết là Capstone 1 (CMU-SE 450) [1].\n\nNhóm tiếp tục phát triển một dự án phần mềm thực tế, báo cáo tiến độ với người hướng dẫn và nộp sản phẩm theo các mốc yêu cầu, thiết kế và triển khai. Cuối kỳ, nhóm bảo vệ đồ án bằng bản demo, poster và phần trình bày [2].\n\nLịch nộp và lịch bảo vệ do Khoa Đào tạo Quốc tế thông báo theo từng đợt.",
    );
    answer.citations.push({
      ...answer.citations[0],
      id: "2", chunkId: "web:" + softwareCoursesUrl, url: softwareCoursesUrl,
      title: "Mô tả học phần cốt lõi ngành Kỹ thuật Phần mềm – DTU",
      quote: "At the end of the semester there will be a Capstone Projects Defense with project demos, posters, and presentations.",
    });
    return answer;
  }
  if (/^(?:(?:do an )?capstone 2 (?:nganh |chuong trinh )?(?:he thong thong tin quan ly|htttql|mis)|cmu is 451)(?: la gi| can gi| bao nhieu tin chi)?$/.test(key)) {
    return fromOfficialSource(
      capstoneTwoMisUrl, "Capstone Project for Information Systems 2 – Khoa Đào tạo Quốc tế DTU",
      "CMU-IS 451", "Course Number: CMU-IS 451. Number of Credit Hours: 3 Credits.",
      "Chương trình Hệ thống Thông tin Quản lý chuẩn CMU.",
      "Trong chương trình Hệ thống Thông tin Quản lý chuẩn CMU, Capstone 2 là học phần CMU-IS 451, gồm 3 tín chỉ. Học phần tiên quyết là Capstone 1 (CMU-IS 450). Nhóm thực hiện một dự án thực tế qua các bước phân tích yêu cầu, thiết kế, triển khai và đánh giá giải pháp.",
    );
  }
  const missingGraduationRequirement = /\b(?:thieu|chua co|chua dat|chua hoan thanh|no)\b/.test(key)
    && /\b(?:gdqp|gdtc|quoc phong|giao duc the chat|tin hoc|ngoai ngu)\b/.test(key);
  if (today >= "2026-08-26" && today <= "2026-12-23"
      && /\bbao ve (?:kltn|datn|khoa luan|do an)\b/.test(key)
      && missingGraduationRequirement
      && !/\b(?:dieu kien tot nghiep|cao dang|sau dai hoc|thac si|tien si|thang (?:[1-9]|10|11)|20(?!26)\d{2})\b/.test(key)) {
    const answer = fromOfficialSource(
      graduationOfficeUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026",
      "Mục 5 · Một số lưu ý quan trọng", "vẫn được bảo vệ ĐATN/KLTN, học và thi các học phần Thi tốt nghiệp.",
      "Áp dụng cho sinh viên trình độ đại học trong đợt tháng 12/2026.",
      "Có. Trong đợt tốt nghiệp đại học tháng 12/2026, bạn vẫn có thể bảo vệ khóa luận hoặc đồ án nếu thiếu chứng chỉ GDQP–AN, chưa hoàn thành Giáo dục thể chất hoặc chưa đạt khảo sát đầu ra Tin học hoặc Ngoại ngữ [1].\n\nĐể dự bảo vệ, bạn vẫn cần nộp học phí còn nợ nếu có, nộp lệ phí bảo vệ và bổ sung hồ sơ theo yêu cầu. Các chuẩn còn thiếu vẫn phải hoàn thành để được xét công nhận tốt nghiệp [1][2].",
      6,
    );
    answer.citations.push({
      ...answer.citations[0], id: "2", page: 7, pageEnd: 7,
      quote: "Sinh viên phải nộp đầy đủ học phí còn nợ (nếu có), lệ phí bảo vệ ĐATN/KLTN",
    });
    return answer;
  }
  const generalGraduation = /^(?:sinh vien )?(?:can (?:thoa man )?nhung dieu kien gi de duoc xet (?:cong nhan )?tot nghiep|dieu kien (?:de duoc )?(?:xet (?:va )?)?(?:cong nhan )?tot nghiep(?: (?:la gi|gom (?:nhung )?gi|can gi|can nhung gi|the nao|ntn))?|(?:xet )?tot nghiep can (?:nhung )?(?:gi|dieu kien gi))(?: (?:tai |o )?(?:dtu|dai hoc duy tan))?$/.test(key);
  if (!generalGraduation || today < "2026-08-26" || today > "2027-01-08") return null;
  const answer = fromOfficialSource(
    graduationUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026 (PDF)",
    "Mục 4 · Xét công nhận tốt nghiệp và cấp bằng",
    "Điểm trung bình chung tích lũy toàn khóa học đạt từ 2.00 trở lên.",
    "Thông báo 1411/TB-DHDT ngày 26/08/2026, đợt tháng 12/2026.",
    "Theo Thông báo 1411/TB-DHDT cho đợt xét tốt nghiệp tháng 12/2026, sinh viên cần đáp ứng các điều kiện sau [1].\n\n1. Hoàn thành các học phần trong chương trình đào tạo.\n2. Điểm trung bình tích lũy toàn khóa từ 2,00/4,00 và điểm rèn luyện toàn khóa từ mức Trung bình trở lên.\n3. Có chứng chỉ Giáo dục quốc phòng – an ninh và hoàn thành các học phần Giáo dục thể chất.\n4. Đạt chuẩn đầu ra Ngoại ngữ và Tin học.\n5. Đáp ứng điều kiện về truy cứu trách nhiệm hình sự và kỷ luật đình chỉ học tập tại thời điểm xét.\n6. Nộp đủ học phí còn nợ, lệ phí bảo vệ đồ án hoặc khóa luận nếu thuộc diện áp dụng, và bổ sung hồ sơ theo yêu cầu.\n7. Đạt từ 5,5 điểm ở các nội dung tốt nghiệp cuối khóa áp dụng cho mình và đạt điểm trung bình của hội đồng chấm đồ án hoặc khóa luận từ 5,5 nếu làm đồ án hoặc khóa luận.\n\nNếu bạn xét ở đợt khác, đối chiếu thông báo của đợt đó.",
    6,
  );
  if (!explain) return answer;
  return {
    ...answer, reason: "reviewed_dtu_explanation",
    content: "Hiểu đơn giản, khi xét tốt nghiệp đợt tháng 12/2026, bạn có thể tự kiểm tra theo ba nhóm [1].\n\n• Kết quả học: hoàn thành các học phần, GPA tích lũy từ 2,00/4,00 và rèn luyện từ Trung bình. Các nội dung tốt nghiệp áp dụng cho bạn phải đạt từ 5,5 điểm. Nếu làm đồ án hoặc khóa luận, điểm trung bình của hội đồng cũng phải từ 5,5.\n• Chuẩn bắt buộc: có chứng chỉ Giáo dục quốc phòng – an ninh, hoàn thành Giáo dục thể chất và đạt chuẩn đầu ra Ngoại ngữ, Tin học.\n• Điều kiện khi xét: bổ sung hồ sơ, hoàn thành các khoản phải nộp, và đáp ứng yêu cầu về kỷ luật đình chỉ học tập hoặc truy cứu trách nhiệm hình sự.\n\nNếu xét đợt khác, hãy xem thông báo của đợt đó.",
  };
}
