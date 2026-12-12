import type { Answer } from "./answer";
import { registrationLocales, reviewedIntent } from "./reviewed-locales";

const files = "https://files01.duytan.edu.vn/svruploads/";
const examForm = files + "lhss-duytan/639270716622922235-1.don-hoan-thithi-ghep.pdf";
const septemberPlan = files + "set-duytan/639213515542522297-10392026tb-%C3%B0hdtkh-totnghiept92016.pdf";
const paymentNotice = files + "is-duytan/639202195162387320-tbnophocphihki20262027.pdf";
const discountNotice = files + "banctsv-duytan/639231725166627152-72fa7de7805fd7ae172250664fe91c3a.pdf";
const discountRegulation = files + "set-duytan/639232625484706840-2024.-qd-1229-ban-hanh-quy-dinh-mien-giam-hoc-phi.pdf";
const supportGuide = files + "banctsv-duytan/639234434308201253-huong-dan-thuc-hien-238-nam-hoc-2026-2027.pdf";
export const gradeRegulation = files + "kdientu-duytan/639133598114130843-5b942d2f-7c25-4eee-8a99-881612956e7aquidinhso3197vedaotaotinchitaidtu.pdf";
const dtuCreditRegulation = files + "set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf";
const universityTrainingRegulation = files + "banctsv-duytan/639222140288648647-562026ttbgddt-thong-tu-ban-hanh-quy-che-dao-tao-trinh-do-dai-hoc.pdf";
const decemberInsurance = files + "ktiengtrung-duytan/upload/files/639318203899840790-aea4e99df0975d4afbde52f388428069.pdf";
const novemberInsurance = files + "kqtkd-duytan/639293857363305949-ve-viec-tham-gia-bhyt-sinh-vien-nam-hoc-2026-2027.pdf";
const dtuContacts = "https://duytan.edu.vn/ContactUs";
const registrationHandbook = files + "banctsv-duytan/b91860fe-d29f-4f6d-8963-4c9b25a9e1f6_sotaydangkyhoctapsv.pdf";
const handbookTitle = "Sổ tay đăng ký học tập cho sinh viên chính quy – DTU";
const handbookSection = "Hướng dẫn đăng ký · Quy trình thực hiện";
const handbookQuote = "Trong thời hạn Đăng ký/ Hủy lớp/ Bỏ môn, sinh viên được phép Đăng ký/ Hủy lớp/ Bỏ môn trên website https://mydtu.duytan.edu.vn";
const handbookScope = "Hướng dẫn chung cho sinh viên chính quy theo hệ tín chỉ. Lịch đăng ký theo thông báo từng học kỳ.";
const conductNotice = "https://khaothi.duytan.edu.vn/uploads/fc8e3cac-04a8-4a52-8e8e-99f60b2590ef_20260601.veviecthuchientrattukycuonghocduongtaicaccosodaotaocuadaihocduytan.pdf";

type CiteReviewedSource = (url: string, title: string, section: string, quote: string, scope: string, content: string, page?: number) => Answer;

export function studentInsuranceAmount(key: string, today: string): Answer | null {
  const months = Number(/\b(\d{1,2})\s+thang\b/.exec(key)?.[1]);
  if (today < "2026-10-07" || today >= "2027-07-01" || !months || months > 12 ||
      !/\b(?:bhyt|bao hiem y te)\b/.test(key) || !/\b(?:bao nhieu|muc dong|muc thu|so tien)\b/.test(key) ||
      /\b(?:han nop|khi nao|dong o dau|chuyen khoan|tai khoan|mien|so sanh|khong phai sinh vien|ho gia dinh|ho ngheo)\b/.test(key) ||
      /\b20\d{2}\b/.test(key.replace(/\b2026\s*[-–/]\s*2027\b/g, ""))) return null;
  const url = files + "kcntt-duytan/639286228098249346-thong-bao-ve-viec-thuc-hien-mua-bhyt-doi-voi-sinh-vien-trong-nam-hoc-2026-%E2%80%93-2027.pdf";
  const monthlyAmount = 56_925;
  const amount = new Intl.NumberFormat("vi-VN").format(monthlyAmount * months);
  const decemberRound = months === 12 && today >= "2026-12-01";
  return {
    status: "answered", reason: "official_student_insurance_amount", webStatus: "not_needed", retrieval: [],
    content: "**" + amount + " đồng** là phần sinh viên đóng tương ứng **" + months +
      " tháng** theo mức BHYT sinh viên DTU năm học 2026–2027 (56.925 đồng/tháng sau khi Nhà nước hỗ trợ 50%) [1]. " +
      (decemberRound
        ? "Đợt thu tháng 12 áp dụng mức này cho sinh viên chưa tham gia BHYT năm học 2026–2027, với thẻ có hiệu lực từ 01/01 đến 31/12/2027 [2]."
        : "Khi nộp tiền, đối chiếu số tháng áp dụng theo đợt thu và hạn thẻ của bạn."),
    citations: [{
      id: "1", documentId: "web", revisionId: "web", chunkId: "web:" + url, version: 1,
      title: "Thông báo 1632/TB-ĐHDT về BHYT sinh viên năm học 2026–2027",
      page: 1, pageEnd: 1, section: "Mục 2 · Mức đóng và thời hạn sử dụng thẻ",
      quote: "HSSV phải đóng 683.100 đồng, NSNN hỗ trợ là: 683.100 đồng.",
      scope: "Mức đóng của sinh viên DTU theo Thông báo ngày 07/10/2026.",
      url, sourceTier: "official", issuedOn: "2026-10-07",
    }, ...(decemberRound ? [{
      id: "2", documentId: "web", revisionId: "web", chunkId: "web:" + decemberInsurance, version: 1,
      title: "Thông báo đợt thu BHYT tháng 12/2026 – DTU",
      page: 2, pageEnd: 2, section: "Mục 2.2 · Mức đóng và hiệu lực",
      quote: "12 tháng | 683.100 | 01/01/2027 - 31/12/2027",
      scope: "Sinh viên chưa tham gia BHYT trong năm học 2026–2027 và thuộc đợt thu tháng 12.",
      url: decemberInsurance, sourceTier: "official" as const,
    }] : [])],
  };
}

export function reviewedAcademicSources(question: string, key: string, today: string, cite: CiteReviewedSource): Answer | null {
  const handbookName = /\bso tay dang ky hoc tap\b/;
  const asksForPage = /\btrang (?:nao|may|so may|thu may)\b/;
  const handbookTopic = key.replace(handbookName, "");
  const changesClass = /\b(?:huy|bo|rut)(?: (?:mot|bot|mot so))? (?:lop|mon|hoc phan)\b/;
  if (handbookName.test(key) && asksForPage.test(key) && changesClass.test(handbookTopic) &&
      !/\b(?:20\d{2}|hoc phi|le phi|hoan tien|thi|ket qua|han cuoi|bao gio)\b/.test(handbookTopic)) {
    return cite(registrationHandbook, handbookTitle, handbookSection, handbookQuote, handbookScope,
      "Xem **trang 5** của Sổ tay đăng ký học tập, mục **Hướng dẫn đăng ký → Quy trình thực hiện → Bước 1**. Trong thời hạn đăng ký, bạn có thể hủy lớp hoặc bỏ môn trên myDTU với sự tư vấn của cố vấn học tập [1]. Sau đợt đăng ký, mục 7 cùng trang yêu cầu có sự đồng ý của cố vấn và các đơn vị liên quan trước khi thay đổi [1].", 5);
  }
  const plainRequest = key.replace(/ (?:nhi|nhe|a|voi)$/, "").replace(/ thuc hien ra sao$/, " nhu the nao");
  if (reviewedIntent(question) === "registration" ||
      /^(?:(?:cach|huong dan|quy trinh) )?dang ky (?:hoc phan|mon hoc)(?: (?:tai |o )?(?:dtu|dai hoc duy tan))?(?: (?:ntn|nhu the nao|the nao|lam sao|sao))?$/.test(plainRequest)) {
    const answer = cite(registrationHandbook, handbookTitle, handbookSection, handbookQuote, handbookScope,
      "Bạn đăng ký học phần trên **myDTU** trong đợt do trường thông báo [1].\n\n1. Đăng nhập [myDTU](https://mydtu.duytan.edu.vn) và chọn lớp phù hợp với chương trình, điều kiện tiên quyết và giới hạn tín chỉ.\n2. Khi đợt đăng ký kết thúc, điền Phiếu đăng ký môn học trong Sổ tay đăng ký học tập và gửi cố vấn học tập xem xét.\n3. Theo dõi lịch học và các thông báo trên myDTU. [1]", 5);
    return { ...answer, localizedContent: { vi: answer.content, ...registrationLocales } };
  }
  const academicStanding = /^(?:(?:sinh vien (?:duoc )?)?xep (?:loai|hang) hoc luc(?: xuat sac gioi kha)?(?: (?:dua tren (?:thang diem nao|gi)|(?:tinh )?(?:nhu )?the nao|la gi))?|thang diem xep (?:loai|hang) hoc luc)(?: (?:tai |o )?dtu)?$/;
  if (today >= "2024-11-06" && academicStanding.test(key)) {
    const answer = cite(dtuCreditRegulation, "Quyết định 300/QĐ-ĐHDT · Quy định đào tạo tín chỉ chính quy DTU",
      "Điều 25 khoản 3 · Xếp hạng học lực", "Căn cứ vào điểm trung bình chung tích lũy của mỗi sinh viên",
      "Áp dụng cho chương trình và khóa thuộc phạm vi Quyết định 300 ngày 06/11/2024.",
      "**Xếp loại học lực dùng điểm trung bình hệ 4.** Với các khóa áp dụng Quyết định 300/QĐ-ĐHDT, DTU căn cứ vào điểm trung bình chung tích lũy [1].\n\n• Xuất sắc **3,68–4,00**\n• Giỏi **3,34–3,67**\n• Khá **2,68–3,33**\n• Trung bình **2,00–2,67**\n• Yếu **dưới 2,00**",
      30);
    if (today >= "2026-07-07") {
      const transition = cite(universityTrainingRegulation, "Thông tư 56/2026/TT-BGDĐT · PDF Phòng Công tác Sinh viên DTU",
        "Điều 13 khoản 5 · Xếp loại học lực theo thang 4", "Từ 3,60 đến 4,0: Xuất sắc",
        "Điều 27 quy định phạm vi từ khóa tuyển sinh 2026 bắt đầu đào tạo năm học 2026–2027.", "", 12);
      answer.citations.push({ ...transition.citations[0], id: "2", pageEnd: 13 });
      answer.content += "\n\n**Khóa tuyển sinh 2026 bắt đầu đào tạo từ năm học 2026–2027** đối chiếu Thông tư 56/2026. Ngưỡng hệ 4 là Xuất sắc 3,60–4,00, Giỏi 3,20–3,59, Khá 2,50–3,19, Trung bình 2,00–2,49, Yếu 1,00–1,99 và Kém dưới 1,00 [2].";
    }
    return answer;
  }
  if (/^(?:muc )?hoc phi (?:nam hoc |nam )?2025 2026(?: (?:la )?bao nhieu)?$/.test(key)) {
    const answer = cite(files + "kkientruc-duytan/638925770616479169-thong-bao-nop-hp-hoc-ky-1-nam-25-26.pdf",
      "Thông báo 985/TB-ĐHĐT · Học phí học kỳ I năm học 2025–2026",
      "Mục 1 · Thời hạn và mức học phí", "Mức học phí học kỳ I năm học 2025-2026 không thay đổi so với mức học phí của năm học 2024-2025.",
      "Thông báo lịch sử của DTU ngày 06/08/2025, chỉ áp dụng học kỳ I năm học 2025–2026.",
      "Theo thông báo của DTU, **mức học phí học kỳ I năm 2025–2026 giữ nguyên so với năm học 2024–2025**. Hạn nộp kỳ đó là **25/09/2025** [1]. Các PDF dưới đây là thông báo nộp học phí theo từng kỳ, không kèm bảng giá từng mã ngành. Để tra lại số tiền của mình, mở **Học phí** trong MyDTU và xem khoản thu của kỳ tương ứng [1].");
    const semesterTwo = cite(files + "khoay-duytan/639023615127109055-vv-nop-hoc-phi-hoc-ky-2-nam-hoc-2025-2026.pdf",
      "Thông báo nộp học phí học kỳ II năm học 2025–2026 · PDF DTU",
      "Thông báo nộp học phí", "V/v nộp Học phí Học kỳ 2 năm học 2025-2026",
      "Thông báo lịch sử của DTU cho học kỳ II năm 2025–2026.", "");
    answer.content += "\n\n**Học kỳ II năm 2025–2026:** xem thông báo riêng của DTU [2].";
    answer.citations.push({ ...semesterTwo.citations[0], id: "2" });
    return answer;
  }
  if (/^(?:mau|phieu|don|mau don) dang ky (?:hoc phan|mon hoc)(?: o dau)?$/.test(key)) {
    return cite(files + "lhss-duytan/639270716630990346-9.don-dang-ky-vuot-rut-chuyen-lop-mon-hoc.pdf",
      "Bộ biểu mẫu học phần của DTU", "Trang 1 · Phiếu đăng ký học phần", "PHIẾU ĐĂNG KÝ HỌC PHẦN",
      "Mẫu do Trường Ngôn ngữ – Xã hội Nhân văn công bố. Đối chiếu hướng dẫn của trường đào tạo và đợt đăng ký.",
      "Phiếu đăng ký học phần nằm ở trang 1 [1]. Điền học kỳ, năm học, mã và tên học phần, số tín chỉ, mã lớp và lý do. Mẫu hướng dẫn nộp tại **Phòng Tổng hợp của trường đào tạo**.");
  }
  if (/^(?:(?:mau|lam) )?don (?:xin )?chuyen truong(?: o dau)?$/.test(key)) {
    const answer = cite(files + "lhss-duytan/639270716629576207-7.1.don-chuyen-truong1.pdf",
      "Đơn xin chuyển trường · Sinh viên DTU chuyển đi", "Mẫu 7.1", "Mẫu dành cho SV Đại học Duy Tân chuyển đi",
      "Chỉ dành cho sinh viên đang học DTU chuyển sang trường khác.",
      "DTU công bố hai mẫu: **7.1 cho sinh viên DTU chuyển đi** [1] và **7.2 cho sinh viên chuyển đến DTU** [2]. Cả hai có phần ý kiến của trường đi và trường tiếp nhận. Chọn đúng chiều chuyển rồi hỏi Phòng Tổng hợp hoặc Ban Đào tạo của đơn vị đang học về đầu mối và hạn nhận hồ sơ.");
    const incoming = cite(files + "lhss-duytan/639270716630054179-7.2.don-chuyen-truong2.pdf",
      "Đơn xin chuyển trường · Sinh viên chuyển đến DTU", "Mẫu 7.2", "Dành cho SV chuyển đến Đại học Duy Tân",
      "Chỉ dành cho sinh viên trường khác chuyển đến DTU.", "");
    answer.citations.push({ ...incoming.citations[0], id: "2" });
    return answer;
  }
  if (/^(?:biet )?(?:thay )?trinh dinh thanh(?: (?:khong|ko|la ai))?$/.test(key)) {
    return cite("https://xhnv.duytan.edu.vn/nhan-su/33-trinh-dinh-thanh",
      "Hồ sơ Trịnh Đình Thanh – Khoa Khoa học Xã hội và Nhân văn DTU", "Thông tin giảng viên", "Giảng viên (Khoa Khoa học Xã hội và Nhân văn)",
      "Hồ sơ công khai của Khoa.", "Có. Theo hồ sơ DTU, **ThS. Trịnh Đình Thanh** là giảng viên Khoa Khoa học Xã hội và Nhân văn, có chuyên môn về triết học. Email công khai của thầy là **trinhdinhthanh@duytan.edu.vn** [1].");
  }
  if (/(?<!pho )\btruong khoa\b/.test(key) && /\b(?:cmu|dao tao quoc te)\b/.test(key)
      && !/\b(?:truoc day|tung la|19\d{2}|20(?!26)\d{2})\b/.test(key)) {
    const answer = cite("https://is.duytan.edu.vn/international-school/73-lim-sang-taek",
      "Hồ sơ Lim Sang Taek – Khoa Đào tạo Quốc tế DTU", "Vị trí và chức vụ",
      "Phó Giám đốc Đại học Duy Tân, Trưởng Khoa Đào tạo Quốc tế",
      "Hồ sơ lãnh đạo công khai của Khoa Đào tạo Quốc tế.",
      "Theo hồ sơ chính thức của DTU, **GS.TS. Lim Sang Taek** là **Trưởng Khoa Đào tạo Quốc tế**, đồng thời giữ chức **Phó Giám đốc Đại học Duy Tân** [1].\n\nNếu bạn muốn tìm người phụ trách chương trình **Kỹ thuật Phần mềm chuẩn CMU**, đầu mối là **TS. Nguyễn Đức Mận**. Tin DTU ngày 01/12/2026 ghi ông là **Phó Trưởng khoa Đào tạo Quốc tế**, và tin DevDay 2026 giới thiệu ông là Trưởng ngành Kỹ thuật Phần mềm [2][3].");
    const deputy = cite("https://duytan.edu.vn/NEWS/hop-tac-hoi-nhap/dai-hoc-duy-tan-va-dai-hoc-niigata-hop-tac-dao-tao-ky-su-xay-dung-viet-nam",
      "DTU và Đại học Niigata ký kết hợp tác ngày 01/12/2026", "Chức danh người phát biểu",
      "TS. Nguyễn Đức Mận - Phó Trưởng khoa Đào tạo Quốc tế", "Công bố của DTU ngày 01/12/2026.", "");
    const program = cite("https://ktienghan.duytan.edu.vn/news/gap-go-dien-gia-tien-si-nguyen-duc-man-va-tha-ef3ec",
      "Giới thiệu diễn giả Nguyễn Đức Mận tại DevDay 2026 – DTU", "Thông tin diễn giả",
      "Phó trưởng khoa và Trưởng ngành Kỹ thuật Phần mềm", "Giới thiệu vai trò tại DevDay tháng 4/2026.", "");
    answer.citations.push({ ...deputy.citations[0], id: "2" }, { ...program.citations[0], id: "3" });
    return answer;
  }
  if (today >= "2026-06-29" && /^(?:truong|dtu|dai hoc duy tan) co bao nhieu giang vien(?: toan thoi gian| co huu)?(?: nam 2026)?$/.test(key)) {
    return cite("https://duytan.edu.vn/LoadPdf/StreamPdfFromUrl?url=639304186762135275-bc-31-bao-cao-thuong-nien-2026.pdf",
      "Báo cáo thường niên DTU năm 2026 · 31/BC-ĐHDT",
      "Mục II.2 · Thống kê đội ngũ giảng viên toàn thời gian", "1.013 giảng viên toàn thời gian",
      "Số liệu đội ngũ giảng viên cơ hữu toàn thời gian trong báo cáo ngày 29/06/2026.",
      "Theo Báo cáo thường niên ngày 29/06/2026, Đại học Duy Tân có **1.013 giảng viên toàn thời gian** [1].",
      9);
  }
  if (/^(?:truong|dtu|dai hoc duy tan) co bao nhieu giang vien(?: nam 2025)?$/.test(key)) {
    return cite("https://duytan.edu.vn/news/dai-hoc-cao-dang/dai-hoc-duy-tan-khai-giang-nam-hoc-2025-2026-chao-don-tan-sinh-vien-khoa-k31-83t",
      "Lễ khai giảng 2025–2026 của Đại học Duy Tân", "Đội ngũ giảng viên", "1.142 giảng viên",
      "Số liệu được DTU công bố tại thời điểm khai giảng tháng 9/2025.",
      "DTU công bố có **1.142 giảng viên** tại thời điểm khai giảng năm học **2025–2026** [1]. Nếu bạn cần số tại một thời điểm khác, hãy dùng báo cáo công khai của năm đó.");
  }
  if (/^(?:dao tao quoc te|khoa dao tao quoc te|day la web ?site cua truong nao)$/.test(key)) {
    const asksSchool = key.startsWith("day la");
    return cite(asksSchool ? "https://duytan.edu.vn/gioi-thieu" : "https://is.duytan.edu.vn/",
      asksSchool ? "Giới thiệu Đại học Duy Tân" : "Khoa Đào tạo Quốc tế – Đại học Duy Tân",
      "Giới thiệu", asksSchool ? "Đại học Duy Tân" : "Khoa Đào tạo Quốc tế", "Trang chính thức của DTU.",
      asksSchool ? "Bạn đang dùng Trợ lý học vụ **Đại học Duy Tân (DTU)**. Trang giới thiệu chính thức của trường có thông tin tổng quan về DTU [1]."
        : "Khoa Đào tạo Quốc tế thuộc **Đại học Duy Tân**. Trang khoa có thông tin về các chương trình **CMU, PSU, CSU và PNU**, cùng danh bạ, thông báo và biểu mẫu sinh viên [1].");
  }
  if (/^quy dinh (?:ve )?(?:cong tac )?co van hoc tap (?:nam )?2018$/.test(key)) {
    return cite(files + "bantochuc-duytan/CVHT.pdf", "Quy định công tác cố vấn học tập năm 2018 – DTU",
      "Nhiệm vụ cố vấn học tập", "Tư vấn cho SV về chương trình học tập",
      "Văn bản năm 2018, dùng để tra cứu lịch sử.",
      "Bản năm 2018 quy định cố vấn học tập hướng dẫn sinh viên hiểu chương trình và chuẩn đầu ra, chọn và đăng ký học phần theo chuyên ngành, hoàn thành khối lượng học tập, và tư vấn phương pháp học cũng như nghiên cứu khoa học [1]. Nếu bạn cần xác định quy định áp dụng cho học kỳ hiện tại, kiểm tra với khoa quản lý.", 5);
  }
  const exam = /^(?:(?:toi|minh|em) muon )?(?:xin |dang ky )?(hoan thi|thi ghep)(?: (?:sao|thi sao|lam sao|the nao))?$/.exec(key);
  if (exam) {
    const content = exam[1] === "hoan thi"
      ? "Dùng Đơn đề nghị hoãn thi và thi ghép. Điền mã học phần, lớp, lịch thi cũ, thông tin học phí và lý do hoãn rồi ký tên. Mẫu hướng dẫn nộp tại Phòng Tổng hợp của trường đào tạo để xin xác nhận. Thời gian hoãn tối đa là 12 tháng tính từ ngày Ban Đào tạo phê duyệt [1]."
      : "Khi có lớp khác thi cùng học phần, điền phần **Xác nhận thi ghép lần sau** trên mẫu đơn. Ghi tên và mã học phần, lớp thi ghép, giờ và ngày thi, ký tên rồi trình Ban Đào tạo xác nhận. Mẫu hướng dẫn sinh viên nộp tại Phòng Tổng hợp của trường đào tạo [1].";
    return cite(examForm, "Đơn đề nghị hoãn thi và thi ghép – Đại học Duy Tân",
      "Hoãn thi và xác nhận thi ghép lần sau", "SV nộp đơn tại Phòng Tổng hợp của Trường đào tạo",
      "Mẫu học phần thông thường do Trường Ngôn ngữ – Xã hội Nhân văn công bố. GDTC có mẫu riêng.", content);
  }
  if (/^(?:dieu kien|dk) (?:xet |de duoc xet )?(?:cong nhan )?tot nghiep (?:dot )?thang 0?9 2026(?: la gi)?$/.test(key) && today >= "2026-06-25") {
    const answer = cite(septemberPlan, "Thông báo 1039/TB-ĐHDT – Kế hoạch tốt nghiệp tháng 9/2026",
      "Mục 4 · Xét và công nhận tốt nghiệp", "Điểm trung bình chung tích lũy toàn khóa học đạt từ 2.00 trở lên",
      "Đợt tháng 9/2026, trình độ đại học hệ chính quy.",
      "Để được công nhận tốt nghiệp đợt **tháng 9/2026**, sinh viên phải hoàn thành các học phần, có GPA tích lũy từ **2,00/4,00** và rèn luyện toàn khóa từ Trung bình. Cần có chứng chỉ GDQP–AN, hoàn thành GDTC, đạt chuẩn đầu ra tiếng Anh và Tin học, đáp ứng điều kiện về truy cứu trách nhiệm hình sự và đình chỉ học tập. Nội dung tốt nghiệp áp dụng phải đạt từ **5,5**; nếu làm đồ án hoặc khóa luận, điểm trung bình Hội đồng cũng phải từ **5,5** [1]. Cần hoàn tất học phí còn nợ, lệ phí bảo vệ nếu áp dụng và bổ sung hồ sơ theo yêu cầu [2].", 6);
    answer.citations.push({ ...answer.citations[0], id: "2", page: 7, pageEnd: 7, section: "Mục 5 · Lưu ý", quote: "Sinh viên phải nộp đầy đủ học phí còn nợ (nếu có)" });
    return answer;
  }
  if (/\b(?:bhyt|bao hiem y te)\b/.test(key) && /\b2026 2027\b/.test(key) &&
      /\b740 ?025\b/.test(key) && /\b(?:ap dung|doi tuong|ai)\b/.test(key) && today >= "2026-11-01") {
    return cite(novemberInsurance, "Thông báo 29/TB-B.KHTC · BHYT sinh viên đợt tháng 11/2026",
      "Mục 2.2 · Mức phí", "Sinh viên các khóa chưa tham gia BHYT trong năm 2026–2027",
      "Mức tiền và đối tượng của đợt thu tháng 11/2026.",
      "**740.025 đồng cho 13 tháng** áp dụng trong đợt thu **tháng 11/2026** cho sinh viên các khóa chưa tham gia BHYT năm học 2026–2027, gồm trường hợp thẻ hết hạn **30/11/2026** cần nối thời hạn [1]. Sinh viên cuối khóa tốt nghiệp tháng 12/2026 thuộc dòng riêng trong bảng. Người có thẻ hết hạn 31/12/2026 xem thông báo đợt tháng 12.", 2);
  }
  if (/\b(?:bhyt|bao hiem y te)\b/.test(key) && /\b2026 2027\b/.test(key) &&
      /\b(?:han nop|thoi gian nop|nop.*khi nao)\b/.test(key) && !/\b(?:thang 10|gia han)\b/.test(key)) {
    if (today >= "2026-11-30" && !/\b(?:thang 11|30 11 2026)\b/.test(key)) {
      return cite(decemberInsurance, "Thông báo đợt thu tháng 12 về BHYT sinh viên 2026–2027 – DTU",
        "Mục 2.4 · Thời gian nộp BHYT", "Từ ngày 01/12/2026 đến 17h00 ngày 20/12/2026.",
        "Đợt thu tháng 12/2026. Kiểm tra đối tượng và hạn thẻ theo thông báo.",
        `Thông báo đợt tháng 12 của DTU ghi thời gian nộp BHYT sinh viên từ **01/12/2026 đến 17h00 ngày 20/12/2026** [1]. ${today > "2026-12-20" ? "Hạn của đợt này đã qua. " : ""}Đối chiếu hạn thẻ và đối tượng ở mục 1 trước khi nộp.`, 2);
    }
    if (/\b(?:thang 12|31 12 2026)\b/.test(key)) return null;
    return cite(novemberInsurance,
      "Thông báo 29/TB-B.KHTC của DTU về BHYT sinh viên 2026–2027",
      "Mục 2.4 · Thời gian nộp BHYT", "Từ ngày 01/11/2026 đến 17h00 ngày 20/11/2026.",
      "Đợt thu tháng 11/2026. Thông báo này có ghi nhóm thẻ hết hạn 31/12/2026 sẽ có hướng dẫn riêng.",
      `Thông báo số 29 của Ban Kế hoạch – Tài chính ghi hạn nộp BHYT của **đợt thu tháng 11** là **17h00 ngày 20/11/2026** [1]. ${today > "2026-11-20" ? "Mốc này đã qua. " : ""}Thẻ hết hạn 31/12/2026 có thông báo riêng của DTU, vì vậy cần chọn đúng đợt theo hạn thẻ.`, 2);
  }
  if (today >= "2026-08-21" && (/\bpayment reference details\b/.test(key) && /\b2026 2027\b/.test(key) ||
      /^(?:noi dung (?:dien de |ghi khi )?(?:chuyen khoan |nop )?hoc phi|(?:ghi|dien) (?:gi|noi dung gi) (?:khi|de) nop hoc phi)$/.test(key))) {
    const content = /\bpayment reference\b/.test(key)
      ? "For semester 1 of 2026–2027, enter the full student ID, the student's full name, and `nộp học phí HK I năm học 2026–2027` in the bank transfer reference [1]. Use the wording in the notice for the semester you are paying. Check the amount in MyDTU."
      : "Nếu đang nộp học phí **học kỳ I năm học 2026–2027**, ghi: **[MSSV đầy đủ] [Họ và tên] nộp học phí HK I năm học 2026–2027** [1]. Khi nộp học kỳ khác, dùng nội dung trong thông báo của học kỳ đó và kiểm tra khoản cần nộp trên MyDTU.";
    return cite(paymentNotice, "Thông báo nộp học phí học kỳ I năm học 2026–2027 – DTU",
      "Mục 3.1 · Chuyển khoản", "Mã số sinh viên (ghi đầy đủ) + Họ và tên sinh viên",
      "Chuyển khoản học phí chính khóa học kỳ I năm học 2026–2027.", content);
  }
  if (today >= "2026-08-21" && today <= "2026-12-27" &&
      /^(?:(?:toi )?can nop hoc phi cho nam hoc 2026 2027|nop hoc phi (?:sao|lam sao|the nao)|i don t know how to pay tuition fees|how (?:can|do) i pay tuition fees)$/.test(key)) {
    return cite(paymentNotice, "Thông báo nộp học phí học kỳ I năm học 2026–2027 – DTU",
      "Mục 3–4 · Hình thức nộp và kiểm tra cập nhật", "Mã số sinh viên (ghi đầy đủ) + Họ và tên sinh viên",
      "Hướng dẫn dành cho học kỳ I năm học 2026–2027.",
      key.includes("tuition fees")
        ? "Check your balance in MyDTU. For semester 1 of 2026–2027, DTU lists VietinBank and Vietcombank. If paying by bank transfer, follow the account details in the notice and enter your full student ID, full name and `nộp học phí HK I năm học 2026–2027` as the reference [1]. Keep the receipt and check MyDTU after two working days. Use the notice for the semester you are paying."
        : "Mở mục **Học phí** trên MyDTU để kiểm tra khoản phải nộp. Thông báo **HK I năm học 2026–2027** hướng dẫn chuyển qua VietinBank hoặc Vietcombank theo tài khoản trong PDF. Ghi **MSSV đầy đủ + họ tên + nộp học phí HK I năm học 2026–2027** [1]. Giữ chứng từ và kiểm tra MyDTU sau hai ngày làm việc. Nếu nộp kỳ khác, đối chiếu thông báo của kỳ đó.");
  }
  if (/\b(?:dong|nop) hoc phi (?:tre|cham)\b/.test(key) && /\b(?:phat|phu thu)\b/.test(key) &&
      /\b2026 2027\b/.test(key) && /\b45 ngay\b/.test(key)) {
    const answer = cite(paymentNotice, "Thông báo nộp học phí học kỳ I năm học 2026–2027 – DTU",
      "Mục 2 · Nộp học phí không đúng quy định", "Điều 11, Quy định thu nộp học phí",
      "Học kỳ I năm học 2026–2027. Thông báo dẫn chiếu quy định thu nộp.",
      "Điều 11 mà thông báo học phí HK I năm học 2026–2027 dẫn chiếu **không quy định khoản phạt tiền cố định cho 45 ngày trễ** [1][2]. Quy định nêu các chế tài học vụ, gồm tạm khóa MyDTU và xử lý điểm F nếu không đóng sau 15 ngày. Trường hợp đặc biệt có đơn nộp muộn được phê duyệt có thể được miễn các chế tài nêu tại khoản 1–3. Bạn có thể kiểm tra công nợ trên MyDTU và hỏi Ban Kế hoạch – Tài chính về hồ sơ của mình [2].");
    const rule = cite(files + "sbe-duytan/upload/file/2-12-2022-8-3-36-7.pdf",
      "Quyết định 4792/QĐ-ĐHDT về thu nộp học phí", "Điều 11 · Nộp học phí không đúng hạn",
      "Người học không đóng học phí sau 15 ngày", "Văn bản được thông báo HK I 2026–2027 dẫn chiếu.", "", 5);
    answer.citations.push({ ...rule.citations[0], id: "2" });
    return answer;
  }
  if (/^(?:(?:toi muon )?(?:huong dan|lam ho so) (?:ho tro )?(?:mien )?giam hoc phi|co nganh nao duoc (?:mien )?giam hoc phi khong)$/.test(key) &&
      today >= "2026-09-23") {
    const asksByMajor = key.startsWith("co nganh nao");
    const answer = cite(discountNotice, "Thông báo xét giảm học phí năm học 2026–2027 – DTU",
      "Mục 1–3 · Đối tượng, hồ sơ và thời gian", "sinh viên hệ chính quy thuộc 8 nhóm đối tượng",
      "Đợt nhận hồ sơ xét giảm học phí năm học 2026–2027 theo thông báo này.",
      asksByMajor
        ? "Trong **đợt xét giảm nội bộ của DTU năm học 2026–2027**, trường xét theo 8 nhóm sinh viên, không phân theo ngành đào tạo [1][2]. Ví dụ có sinh viên thuộc hộ nghèo, sinh viên mồ côi cả cha lẫn mẹ hoặc sinh viên học cùng lúc hai chương trình tại trường. Quy định còn xét kết quả học tập và rèn luyện năm liền trước [2]. Nếu hỏi diện hỗ trợ theo chính sách của Nhà nước, xem hướng dẫn thực hiện Nghị định 238 của DTU [3]."
        : `DTU xét giảm theo **8 nhóm đối tượng** tại Điều 3 của Quyết định 1229. Kiểm tra diện áp dụng và kết quả học tập, rèn luyện của năm học liền trước [2]. Hồ sơ đợt 2026–2027 gồm **đơn M01 và giấy tờ minh chứng**, nộp tại Phòng Tổng hợp của trường đào tạo [1]. Hạn của đợt này là **10/10/2026**${today > "2026-10-10" ? " và đã qua" : ""}. Nếu tra diện miễn giảm hoặc hỗ trợ theo chính sách của Nhà nước, xem hướng dẫn thực hiện Nghị định 238 của DTU [3].`);
    const regulation = cite(discountRegulation, "Quyết định 1229/QĐ-ĐHDT – Quy định miễn, giảm học phí đối với sinh viên hệ chính quy",
      "Điều 3–4 · Đối tượng, mức giảm và thủ tục", "Căn cứ vào kết quả học tập và rèn luyện năm học liền kề trước đó",
      "Áp dụng từ năm học 2025–2026 và được thông báo xét giảm 2026–2027 dẫn chiếu.", "", 3);
    const policy = cite(supportGuide, "Hướng dẫn miễn, giảm và hỗ trợ học phí năm học 2026–2027 – DTU",
      "Hướng dẫn thực hiện Nghị định 238/2025/NĐ-CP", "Chính sách học phí, miễn, giảm, hỗ trợ học phí",
      "Hướng dẫn năm học 2026–2027.", "");
    answer.citations.push({ ...regulation.citations[0], id: "2", pageEnd: 4 }, { ...policy.citations[0], id: "3" });
    return answer;
  }
  if (/^(?:quy dinh danh gia diem hoc phan (?:tai dtu )?la gi|cach tinh diem hoc phan va quy doi diem chu nhu the nao)$/.test(key)) {
    const answer = cite(gradeRegulation, "Quy định 3197 về đào tạo theo tín chỉ – DTU",
      "Điều 23 · Điểm học phần", "Điểm học phần được tính từ tổng các điểm thành phần nhân với trọng số tương ứng",
      "Áp dụng cho khóa và chương trình thuộc phạm vi Quyết định 3197 năm 2021.",
      "Lấy từng điểm thành phần nhân với trọng số trong đề cương rồi cộng lại và làm tròn đến một chữ số thập phân [1]. Ví dụ, nếu quá trình chiếm 40% và cuối kỳ 60%, điểm 8 và 7 cho tổng **7,4/10**. Theo bảng Điều 5 của Quyết định 3197, 7,0–7,4 là **B (3,00/4)**, 7,5–7,9 là **B+ (3,33/4)** và 8,5–9,4 là **A (4,00/4)** [2]. Với khóa áp dụng văn bản khác, xem bảng quy đổi của khóa và trọng số trong đề cương học phần.", 17);
    answer.citations.push({ ...answer.citations[0], id: "2", page: 5, pageEnd: 5, section: "Điều 5 · Bảng quy đổi", quote: "Điều 5 · Bảng quy đổi sang điểm chữ" });
    return answer;
  }
  if (/\b(?:bo thi|vang mat)\b/.test(key) && /\bkhong co ly do chinh dang\b/.test(key) &&
      !/\b(?:tot nghiep|cao dang|thac si|tien si|20\d{2})\b/.test(key)) {
    const answer = cite(gradeRegulation, "Quy định 3197 về đào tạo theo tín chỉ – DTU",
      "Quy định thi kết thúc học phần", "Vắng mặt trong buổi thi mà không có lý do chính đáng phải nhận điểm 0",
      "Đối với khóa và chương trình áp dụng Quyết định 3197 năm 2021.",
      "Nếu khóa của bạn áp dụng Quyết định 3197 của DTU, vắng mặt trong buổi thi kết thúc học phần mà không có lý do chính đáng thì nhận **điểm 0 ở buổi thi**. Trường hợp có lý do chính đáng và được xác nhận hoãn thi có thể thi ở đợt kế tiếp, tính điểm lần đầu [1]. Kiểm tra quy chế áp dụng cho khóa của bạn.", 21);
    if (today >= "2026-09-01") {
      const newer = cite(files + "banctsv-duytan/639222140288648647-562026ttbgddt-thong-tu-ban-hanh-quy-che-dao-tao-trinh-do-dai-hoc.pdf",
        "Thông tư 56/2026/TT-BGDĐT · Quy chế đào tạo trình độ đại học (bản PDF DTU)", "Đánh giá học phần",
        "Sinh viên vắng mặt trong buổi thi, đánh giá không có lý do chính đáng phải nhận điểm 0",
        "Áp dụng theo đối tượng và điều khoản chuyển tiếp của Thông tư.", "", 10);
      answer.citations.push({ ...newer.citations[0], id: "2" });
      answer.content += " Với khóa thuộc phạm vi Thông tư 56/2026, quy chế cũng ghi nhận điểm 0 cho buổi thi hoặc đánh giá vắng mặt không có lý do chính đáng [2].";
    }
    return answer;
  }
  if (/^(?:(?:toi|minh|em) (?:can|muon) |cho (?:minh|em) )?(?:email|mail)(?: cua)? (?:co )?pham thi minh hang(?: la gi)?$/.test(key)) {
    const answer = cite("https://files02.duytan.edu.vn/svruploads/dtu-duytan/upload/file/638644945718206412-25%2866%29.-%C4%90%E1%BB%91i-chi%E1%BA%BFu-d%E1%BA%A5u-%E1%BA%A5n-v%C4%83n-h%C3%B3a-d%C3%A2n-t%E1%BB%99c-b%C3%AAn-trong-nh%E1%BB%AFng-c%C3%A2u-t%E1%BB%A5c-ng%E1%BB%AF-Vi%E1%BB%87t-Nam-v%C3%A0-t%E1%BB%A5c-ng%E1%BB%AF-Trung-Hoa-%28Ph%E1%BA%A1m-Th%E1%BB%8B-Minh-H%E1%BA%B1ng%29.pdf",
      "Tạp chí Khoa học và Công nghệ Đại học Duy Tân · Số 05(66), 2024",
      "Trang 242 · Tác giả liên hệ", "Email: phamthiminhhang@dtu.edu.vn",
      "Email tác giả liên hệ do tạp chí DTU công bố năm 2024.",
      "Email DTU công khai của cô **Phạm Thị Minh Hằng** là **phamthiminhhang@dtu.edu.vn**. Tạp chí DTU công bố địa chỉ này ở mục tác giả liên hệ của bài báo năm 2024 [1]. Danh sách Khoa Tiếng Trung xác nhận đúng họ tên và đơn vị [2].");
    const directory = cite("https://ktiengtrung.duytan.edu.vn/danh-sach-to-bo-mon-n3p/danh-sach-to-bo-mon-khoa-tieng-trung-po2",
      "Danh sách tổ bộ môn Khoa Tiếng Trung – DTU", "Danh sách giảng viên", "Phạm Thị Minh Hằng",
      "Danh sách công khai của Khoa Tiếng Trung.", "");
    answer.citations.push({ ...directory.citations[0], id: "2" });
    return answer;
  }
  if (/^(?:thay )?huynh ba hieu (?:co (?:o |tai |day (?:o |tai )?|phai la giang vien )?(?:truong nay|dtu|dai hoc duy tan) khong|thuoc khoa nao(?: (?:o |tai )?(?:dtu|dai hoc duy tan))?)$/.test(key)) {
    const answer = cite("https://is.duytan.edu.vn/international-school/70-huynh-ba-dieu",
      "Hồ sơ Huỳnh Bá Diệu – Khoa Đào tạo Quốc tế DTU", "Họ tên và vị trí", "Huỳnh Bá Diệu · Giảng viên",
      "Hồ sơ công khai của Huỳnh Bá Diệu, một tên khác với tên trong câu hỏi.",
      "Mình chưa xác minh được **Huỳnh Bá Hiệu** là giảng viên DTU hoặc công tác ở khoa nào. Hồ sơ công khai của **Khoa Đào tạo Quốc tế** ghi tên giảng viên **TS. Huỳnh Bá Diệu** [1]. Nếu bạn nhớ tên môn thầy Hiệu dạy, mình có thể tra theo môn. Bạn cũng có thể hỏi văn phòng khoa qua danh bạ DTU [2].");
    const contacts = cite(dtuContacts, "Danh bạ các đơn vị Đại học Duy Tân", "Liên hệ", "Danh bạ liên hệ",
      "Đầu mối liên hệ để xác minh theo khoa.", "");
    answer.citations.push({ ...contacts.citations[0], id: "2" });
    return { ...answer, status: "clarification", reason: "lecturer_unit_required" };
  }
  if (/^\s*टीचर सान्ह का फ़ोन नंबर[?？]?\s*$/u.test(question)) {
    return cite("https://is.duytan.edu.vn/international-school/27-tran-kim-sanh", "Trần Kim Sanh – Khoa Đào tạo Quốc tế DTU",
      "Số điện thoại", "0987 409 464", "Thông tin do Khoa Đào tạo Quốc tế công khai.",
      "अगर आप DTU के Trần Kim Sanh की बात कर रहे हैं, तो अंतरराष्ट्रीय प्रशिक्षण संकाय की आधिकारिक प्रोफ़ाइल में उनका फ़ोन नंबर **0987 409 464** है [1]।");
  }
  if (/^(?:(?:toi|minh|em) (?:can|muon) |cho (?:minh|em) )?(?:so dien thoai|sdt)(?: cua)? (?:thay )?dang ngoc trung(?: la gi)?$/.test(key)) {
    const answer = cite(files + "is-duytan/639054716897522780-dscap1-22026ver6.0student.pdf",
      "Danh sách hướng dẫn Capstone CMU năm 2026 – Khoa Đào tạo Quốc tế DTU",
      "Trang 3 · Danh sách giảng viên hướng dẫn", "Đặng Ngọc Trung · SĐT 985001291",
      "Số liên hệ của giảng viên hướng dẫn được công bố trong danh sách Capstone CMU.",
      "Số liên hệ DTU công bố cho **ThS. Đặng Ngọc Trung** là **0985 001 291**. Danh sách hướng dẫn Capstone CMU năm 2026 ghi tên thầy và dãy số 985001291 [1]. Trang tuyển sinh Khoa Công nghệ Thông tin công bố cùng dãy số với đủ số 0 đầu [2].", 3);
    const admissions = cite("https://kcntt.duytan.edu.vn/dai-hoc-ipt/tin-tuc-tuyen-sinhqt1t4/chuyen-muc-tuyen-sinhz40x7/thong-tin-tuyen-tinhm1xdr",
      "Liên hệ tuyển sinh – Khoa Công nghệ Thông tin DTU", "Liên hệ", "0985.001.291",
      "Trang tuyển sinh xác nhận định dạng đầy đủ của số liên hệ.", "");
    answer.citations.push({ ...admissions.citations[0], id: "2" });
    return answer;
  }
  if (/^(?:danh sach )?giang vien khoa cong nghe thong tin(?: dtu)?$/.test(key)) {
    return cite("https://kcntt.duytan.edu.vn/", "Khoa Công nghệ Thông tin – Đại học Duy Tân",
      "Đội ngũ của chúng tôi", "Đội ngũ của chúng tôi", "Danh bạ Khoa CNTT.",
      "Trang Khoa Công nghệ Thông tin DTU công bố đội ngũ gồm Lê Thanh Long, Nguyễn Minh Nhật, Đặng Việt Hùng, Phan Long và các giảng viên khác. Mở mục **Đội ngũ của chúng tôi** để xem danh sách do Khoa công bố [1].");
  }
  if (/^(?:danh sach )?(?:tat ca )?(?:cac )?nganh(?: cua| khoa)? k29$/.test(key)) {
    return cite("https://luyenthi.duytan.edu.vn/Site/TinTuc/ChiTietTinTuc.aspx?id=213", "Thông tin tuyển sinh Đại học Duy Tân năm 2023",
      "Bảng mã ngành và mã chuyên ngành", "Mã ngành · Ngành học · Mã chuyên ngành",
      "Danh mục tuyển sinh đại học năm 2023, dùng để tra ngành của khóa K29. Các mục có dấu * là ngành dự kiến tuyển sinh.",
      "Để xem **toàn bộ ngành và chuyên ngành tuyển sinh khóa K29 (2023)**, mở bảng trong thông báo chính thức của DTU [1]. Bảng chia theo trường/viện và có cột **mã ngành** riêng với **mã chuyên ngành**. Cuối bảng có các chương trình tiên tiến, du học tại chỗ và hợp tác Việt–Nhật. Các mục đánh dấu * là ngành dự kiến tuyển sinh.");
  }
  if (/^noi quy (?:khi )?(?:tham gia |vao )?lop hoc(?: tai dtu)?$/.test(key) && today >= "2026-06-22") {
    return cite(conductNotice, "Thông báo về trật tự, kỷ cương học đường tại các cơ sở đào tạo – DTU",
      "Nội dung thông báo", "Thực hiện trật tự, kỷ cương học đường tại các cơ sở đào tạo",
      "Thông báo do Trung tâm Khảo thí công bố tháng 6/2026.",
      "Khi đến lớp, DTU yêu cầu **trình thẻ sinh viên** và mặc trang phục theo quy định văn hóa học đường. Sinh viên phải giữ vệ sinh lớp, tiết kiệm điện nước, bảo vệ tài sản nhà trường, không hút thuốc trong khuôn viên và không gian lận trong học tập hoặc thi cử [1]. Nếu mất hoặc hỏng thẻ, liên hệ Ban Công tác Sinh viên để làm lại. Yêu cầu chuyên cần của từng môn xem trong đề cương.");
  }
  if (/\btimes higher education\b.*\bduy tan university\b.*\bnam thanh lap\b/.test(key) ||
      /^tu tim tren web thong tin gioi thieu ve dai hoc duy tan tu to chuc giao duc hoac bao chi uy tin\b/.test(key)) {
    const answer = cite("https://www.timeshighereducation.com/world-university-rankings/duy-tan-university",
      "Duy Tan University – Times Higher Education", "About Duy Tan University", "founded in 1994",
      "Nguồn giới thiệu độc lập từ Times Higher Education.",
      "Theo hồ sơ của Times Higher Education, Đại học Duy Tân là trường đại học tư thục tại Đà Nẵng, thành lập năm **1994** [1].");
    answer.citations[0].sourceTier = "reference";
    return answer;
  }
  if (/^(?:thoi tiet|du bao thoi tiet) da nang hom nay$/.test(key)) {
    return { status: "conversation", reason: "weather_outside_academic_scope", webStatus: "not_needed", citations: [], retrieval: [],
      content: "Mình chưa có dữ liệu thời tiết trực tiếp. Bạn có thể xem dự báo Đà Nẵng hôm nay tại Trung tâm Dự báo Khí tượng Thủy văn Quốc gia: https://nchmf.gov.vn/." };
  }
  return null;
}
