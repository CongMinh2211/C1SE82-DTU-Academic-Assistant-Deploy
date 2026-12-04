const pdfRoot = "https://files01.duytan.edu.vn/svruploads/";

export const academicForms = [
  {
    id: "certificate",
    title: "Giấy xác nhận đang học",
    sourceTitle: "Hướng dẫn cấp giấy xác nhận trên MyDTU – Ban Công tác Sinh viên",
    url: pdfRoot + "banctsv-duytan/e74bdd94-0fa4-41f1-9063-828c42cb298b_hethongcapgiayxacnhandanhchosinhviendhduytan.pdf",
    scope: "Áp dụng cho các loại giấy xác nhận có trên MyDTU do Ban Công tác Sinh viên xử lý.",
    page: 3,
    quote: "Tại mục “Giấy xác nhận” chọn cụ thể loại Giấy xác nhận cần đăng ký.",
    instructions: "Đăng nhập MyDTU, mở mục Đăng ký Cấp Giấy xác nhận, chọn đúng loại giấy theo mục đích rồi gửi hồ sơ. Nếu không thấy loại giấy cần xin, liên hệ Ban Công tác Sinh viên để hỏi cách lấy đúng mẫu.",
    pattern: /^(?!.*\btra no\b).*\b(?:giay xac nhan (?:dang hoc|sinh vien|vay von|hoan nghia vu quan su|hoan nvqs|online|mydtu)|xac nhan (?:dang hoc|sinh vien))\b/,
  },
  {
    id: "certificate-retake",
    title: "Xác nhận đang học hoặc thi trả nợ",
    sourceTitle: "Đơn xin xác nhận đang học (thi) trả nợ – Đại học Duy Tân",
    url: pdfRoot + "lhss-duytan/639270716634458433-16.-mau-giay-xac-nhan-dang-hoc-thi-tra-no.pdf",
    scope: "Dành cho sinh viên đã hết thời gian đào tạo chính khóa và chưa được công nhận tốt nghiệp.",
    page: 1,
    quote: "ĐƠN XIN XÁC NHẬN ĐANG HỌC (THI) TRẢ NỢ",
    instructions: "Ghi các môn hoặc tín chỉ đang học hoặc thi trả nợ, thời gian tốt nghiệp dự kiến và đính kèm hóa đơn theo mẫu. Đơn có phần xác nhận của trường đào tạo.",
    pattern: /\bxac nhan (?:dang )?(?:(?:hoc|thi) ){0,2}tra no\b/,
  },
  {
    id: "transcript",
    title: "Đề nghị in hoặc cấp bảng điểm",
    sourceTitle: "Đơn đề nghị cấp giấy tờ xác nhận học tập – Đại học Duy Tân",
    url: pdfRoot + "lhss-duytan/639270716632863578-13.don-de-nghi-dang-ky-in-bang-diem-ghtct.pdf",
    scope: "Mẫu của Đại học Duy Tân dùng để đề nghị Ban Đào tạo cấp bảng điểm.",
    page: 1,
    quote: "SV nộp đơn tại Ban Đào tạo của Đại học Duy Tân",
    instructions: "Điền thông tin sinh viên, đánh dấu mục Bảng điểm và nộp đơn tại Ban Đào tạo.",
    pattern: /\b(?:(?:in|cap|xin|lay) bang diem|(?:mau|don)(?: \w+){0,4} bang diem)\b/,
  },
  {
    id: "course",
    title: "Chuyển lớp hoặc rút bớt học phần",
    sourceTitle: "Bộ mẫu đăng ký, rút và chuyển lớp học phần – Đại học Duy Tân",
    url: pdfRoot + "lhss-duytan/639270716630990346-9.don-dang-ky-vuot-rut-chuyen-lop-mon-hoc.pdf",
    scope: "Bộ mẫu do Trường Ngôn ngữ – Xã hội Nhân văn công bố. Đối chiếu thông báo của trường đào tạo và học kỳ của bạn.",
    page: 4,
    quote: "SV nộp đơn tại Phòng Tổng hợp của Trường đào tạo",
    instructions: "Đơn rút bớt học phần ở trang 4, đơn chuyển lớp học phần ở trang 5. Ghi thông tin học phần, lớp và lý do rồi nộp tại Phòng Tổng hợp của trường đào tạo theo hướng dẫn trên mẫu.",
    pattern: /\b(?:(?:doi|chuyen)(?: lop)? (?:mon(?: hoc)?|hoc phan)|rut(?: bot)? (?:mon(?: hoc)?|hoc phan))\b/,
  },
  {
    id: "exam-review",
    title: "Xem xét lại bài thi kết thúc học phần",
    sourceTitle: "Đơn đề nghị xem xét lại bài thi KTHP – Đại học Duy Tân",
    url: pdfRoot + "lhss-duytan/639270716632390847-12.don-xin-xem-xet-bai-thi-kthp.pdf",
    scope: "Dành cho bài thi kết thúc học phần (KTHP). Đối chiếu thông báo của Trung tâm Khảo thí về đợt thi.",
    page: 1,
    quote: "SV nộp đơn tại Trung tâm Khảo thí của Đại học Duy Tân",
    instructions: "Điền mã học phần, thông tin buổi thi, điểm thi, lý do xin xem xét và nộp đơn tại Trung tâm Khảo thí.",
    pattern: /\b(?:phuc khao|xem xet lai (?:bai thi|ket qua thi|diem thi))\b/,
  },
] as const;

export function normalizeFormQuery(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}

export function findAcademicForm(key: string) {
  if (/\b(?:han chot|may ngay|bao lau|bao nhieu|le phi|hoc phi|ket qua phuc khao|diem qua trinh|diem thanh phan|tuyen sinh|thi tot nghiep|dieu kien|20\d{2})\b/.test(key)) return null;
  const separateExam = /\b(?:vstep|thi tn|khao sat (?:ngoai ngu|tin hoc|anh van|tieng anh|tieng han|tieng trung))\b/.test(key);
  const matches = academicForms.filter((form) => form.pattern.test(key) && (form.id !== "exam-review" || !separateExam));
  return matches.length === 1 ? matches[0] : null;
}
