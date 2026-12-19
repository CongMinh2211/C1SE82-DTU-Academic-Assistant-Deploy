import { expandAcademicShorthand } from "./academic-shorthand";
import { academicForms } from "../../FE/lib/academic-forms";
import capstoneDefenseRows from "./capstone-defense-cmu-2026-12.json";
import courseSources from "./reviewed-course-sources.json";
import { universityDate } from "./date";
import type { Turn } from "./dialogue";
import { normalize } from "./parser";
import { matchesCapstone, matchesEducationLevel, questionCohorts, type Evidence } from "./retrieve";
import { preferRecentWithinScope, usableForQuestion } from "./source-validity";

const files = "https://files01.duytan.edu.vn/svruploads/";
const isFiles = files + "is-duytan/";

const urls = {
  qd300: files + "set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf",
  qd3197: files + "kdientu-duytan/639133598114130843-5b942d2f-7c25-4eee-8a99-881612956e7aquidinhso3197vedaotaotinchitaidtu.pdf",
  tt56: files + "banctsv-duytan/639222140288648647-562026ttbgddt-thong-tu-ban-hanh-quy-che-dao-tao-trinh-do-dai-hoc.pdf",
  k29Enroll: "https://duytan.edu.vn/tuyen-sinh/Page/EnrollArticleViewDetail.aspx?id=927",
  k29Majors: "https://luyenthi.duytan.edu.vn/Site/TinTuc/ChiTietTinTuc.aspx?id=213",
  gradDec: files + "set-duytan/639235058923923299-khtn122026.pdf",
  gradDecOffice: "https://pdaotao.duytan.edu.vn/uploads/Mark/KE%20HOACH%20TOT%20NGHIEP%20THANG%2012-2026_1.pdf",
  gradDecExam: "https://files01.duytan.edu.vn/svruploads/banctsv-duytan/639310474964172153-thong-bao-to-chuc-thi-cac-hoc-phan-thi-tot-nghiep-va-khao-sat-ngoai-ngu-tin-hoc-dot-thang-12.2026.pdf",
  gradDecExamArchive: "https://khaothi.duytan.edu.vn/uploads/a5b4b174-2287-46f2-8131-79e5fdcd92df_vetochucthicachocphanthitotnghiepvakhaosatngoaingutinhocdotthang122026.pdf",
  gradSep: files + "set-duytan/639213515542522297-10392026tb-%C3%B0hdtkh-totnghiept92016.pdf",
  regHandbook: files + "banctsv-duytan/b91860fe-d29f-4f6d-8963-4c9b25a9e1f6_sotaydangkyhoctapsv.pdf",
  regNoticeHk2: files + "ktiengtrung-duytan/upload/files/639324891672914440-a443192f55cdab03555d4303f4b9001f-1.pdf",
  regNoticeHk1: "https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf",
  mydtuPortal: "https://mydtu.duytan.edu.vn/",
  mydtuGradeGuide: files + "ktiengtrung-duytan/upload/file/11-12-2023-8-51-56-95.pdf",
  tuitionNoticeHk1: isFiles + "639202195162387320-tbnophocphihki20262027.pdf",
  tuitionNoticeHk1Web: "https://hssv.duytan.edu.vn/thong-bao-ag5/thong-bao-ve-viec-nop-hoc-phi-hoc-ky-1-nam-hoc-2026-2027zlkd2",
  tuition2526Hk1: files + "kkientruc-duytan/638925770616479169-thong-bao-nop-hp-hoc-ky-1-nam-25-26.pdf",
  tuition2526Hk2: files + "khoay-duytan/639023615127109055-vv-nop-hoc-phi-hoc-ky-2-nam-hoc-2025-2026.pdf",
  qd4792: files + "sbe-duytan/upload/file/2-12-2022-8-3-36-7.pdf",
  discountNotice: files + "banctsv-duytan/639231725166627152-72fa7de7805fd7ae172250664fe91c3a.pdf",
  discountReg: files + "set-duytan/639232625484706840-2024.-qd-1229-ban-hanh-quy-dinh-mien-giam-hoc-phi.pdf",
  discountPolicy: files + "banctsv-duytan/639234434308201253-huong-dan-thuc-hien-238-nam-hoc-2026-2027.pdf",
  bhytNov: files + "kqtkd-duytan/639293857363305949-ve-viec-tham-gia-bhyt-sinh-vien-nam-hoc-2026-2027.pdf",
  bhytDec: files + "ktiengtrung-duytan/upload/files/639318203899840790-aea4e99df0975d4afbde52f388428069.pdf",
  courseReviewGuide: "https://khaothi.duytan.edu.vn/uploads/f29f4e79-1338-4a8b-8140-a578b02f5311_huongdanghidonxinxemxetlaiketquathiketthuchocphanwebsite.pdf",
  vstepSep: files + "ltc-duytan-vn/639244794594651780-thong-bao-phuc-khao-vstep-dot-thi-thang-9.2026.pdf",
  vstepNov: "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-dang-ky-phuc-khao-bai-thi-vstep-ngay-12112026ge943",
  vstepForm: "https://ltc.duytan.edu.vn/bieu-mau-c4v/mau-don-xin-phuc-khao-bai-thi6h8tu",
  vstepLookup: "https://ltc.duytan.edu.vn/vi/tra-cuu-42t2u",
  vstepSepCert: "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-nhan-chung-chi-vstep-dot-thi-ngay-05092026mr1tj",
  gradSepAppeal: files + "kcntt-duytan/639254021031138881-thong-bao-ve-viec-tiep-nhan-don-phuc-khao-bai-thi-khao-sat-ngoai-ngu-tin-hoc-va-cac-hoc-phan-thi-tot-nghiep.pdf",
  universityFeeSchedule2026: files + "banctsv-duytan/639031974186059635-qui-dinh-ve-viec-ban-hanh-muc-thu-le-phi-he-dai-hoc-nam-2026.pdf",
  gradNotices: "https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN",
  gradSepResults: "https://xhnv.duytan.edu.vn/thong-bao-on4/ket-qua-phuc-khao-tot-nghiep-khao-sat-ngoai-ngu-tin-hoc-thang-092026em2rw",
  dtuContacts: "https://duytan.edu.vn/ContactUs",
  dtuHome: "https://duytan.edu.vn/",
  dtuAbout: "https://duytan.edu.vn/gioi-thieu",
  library: "https://sbe.duytan.edu.vn/library-services/19",
  leaveForm: isFiles + "638961140798980768-2.Don-xin-Bao-luu.pdf",
  leaveDir: "https://is.duytan.edu.vn/is/bieu-mau/mau-don-cn-bl-th-hl",
  reEnrollForm: isFiles + "638961140799591021-3.Don-xin-Hoc-lai.pdf",
  withdrawForm: isFiles + "638961140800108978-4.Don-xin-Thoi-hoc.pdf",
  examDeferForm: files + "lhss-duytan/639270716622922235-1.don-hoan-thithi-ghep.pdf",
  gdtcDeferForm: files + "gdtcqp-duytan/639033748103443609-gdtc-hoan-thi-va-thi-ghep.pdf",
  transferOutForm: files + "lhss-duytan/639270716629576207-7.1.don-chuyen-truong1.pdf",
  transferInForm: files + "lhss-duytan/639270716630054179-7.2.don-chuyen-truong2.pdf",
  capstoneDefNotice: "https://is.duytan.edu.vn/study-corner/thong-bao---lich-chinh-thuc-hoi-dong-bao-ve-do-an-capstone-1-2-thang-12202664t7v",
  capstoneDefPdf: isFiles + "639320603601296068-dshoidongcapstone1-2finalstudentfinal.pdf",
  isDirectory: "https://is.duytan.edu.vn/international-school",
  isPortal: "https://is.duytan.edu.vn/",
  kcnttHome: "https://kcntt.duytan.edu.vn/",
  cvht2018: files + "bantochuc-duytan/CVHT.pdf",
  conductNotice: "https://khaothi.duytan.edu.vn/uploads/fc8e3cac-04a8-4a52-8e8e-99f60b2590ef_20260601.veviecthuchientrattukycuonghocduongtaicaccosodaotaocuadaihocduytan.pdf",
  annualReport2026: "https://duytan.edu.vn/LoadPdf/StreamPdfFromUrl?url=639304186762135275-bc-31-bao-cao-thuong-nien-2026.pdf",
  opening2025: "https://duytan.edu.vn/news/dai-hoc-cao-dang/dai-hoc-duy-tan-khai-giang-nam-hoc-2025-2026-chao-don-tan-sinh-vien-khoa-k31-83t",
  theRanking: "https://www.timeshighereducation.com/world-university-rankings/duy-tan-university",
};

type CuratedSource = {
  id: string;
  title: string;
  url: string;
  page: number;
  pageEnd: number;
  section: string;
  scope: string;
  text: string;
  sourceTier: "official" | "reference";
  issuedOn?: string;
  effectiveFrom?: string;
  effectiveUntil?: string;
  scopeKey?: string;
  cohorts?: string[];
  months?: string[];
  semester?: 1 | 2;
  requirePhrase?: boolean;
  topics: string[];
  phrases: string[];
};

const CURATED_SOURCES: CuratedSource[] = [
  {
    id: "curated:sakai-assignment-confirmation",
    title: "Trợ giúp Sakai trên hệ thống DTU – Xác nhận nộp bài tập",
    url: "https://studyresource.duytan.edu.vn/portal/help/TOCDisplay/content.hlp?docId=howdostudentssubmitanassignment",
    page: 1, pageEnd: 1,
    section: "How do students submit an assignment?",
    scope: "Hướng dẫn nộp bài và kiểm tra xác nhận trong công cụ Assignments trên trang trợ giúp Sakai của DTU. Mục Tests & Quizzes có quy trình riêng.",
    text: [
      "Tóm lược hướng dẫn: Trong trang học phần, mở công cụ Assignments rồi chọn tên bài tập cần làm.",
      "Nếu bài cho phép đính kèm tệp, dùng Attachments → Choose File và chọn tệp. Tên tệp hiển thị ở Attachments mới xác nhận tệp đã được đính kèm.",
      "Có thể xem trước bằng Preview. Nếu giao diện hiện Proceed, bấm để đi đến bước duyệt bài. Kiểm tra phần Submission và Attachments, rồi chọn Submit để gửi.",
      "Dấu hiệu gửi thành công theo trang trợ giúp: Once you have submitted your assignment, you will receive a confirmation message on screen.",
      "Nếu đã bật thông báo qua email, người học còn nhận được email xác nhận.",
    ].join("\n"),
    sourceTier: "official",
    topics: ["bài tập", "nộp bài", "gửi bài", "assignments", "submission", "submitted", "thành công", "đính kèm"],
    phrases: ["sakai"],
    requirePhrase: true,
  },
  {
    id: "curated:dtu-graduation-project-registration",
    title: "Thông báo nộp đơn tham dự tốt nghiệp tháng 12/2026 – Khoa Đào tạo Quốc tế",
    url: "https://is.duytan.edu.vn/news/thong-bao-ve-nop-don-tham-du-tot-nghiep-dot-thang-122026-thuc-tap-tot-nghiep-thi-tot-nghiep-khoa-luan-tot-nghiep-do-an-tot-nghiep-capstone-2n5rpw",
    page: 1,
    pageEnd: 1,
    section: "Trường hợp khóa cũ và tốt nghiệp sớm",
    scope: "Khoa Đào tạo Quốc tế; đợt tốt nghiệp tháng 12/2026; thông báo chỉ nêu các đối tượng nộp đơn được liệt kê.",
    sourceTier: "official",
    issuedOn: "2026-08-15",
    scopeKey: "dtu-graduation-project-registration",
    topics: ["do an tot nghiep", "thuc tap tot nghiep", "capstone 2", "dang ky", "tu dang ky", "truong dang ky", "cmu", "khoa dao tao quoc te"],
    phrases: [
      "dang ky do an tot nghiep",
      "dang ky thuc tap tot nghiep",
      "tu dang ky do an",
      "truong tu dang ky",
      "tu dang ky hay truong dang ky",
      "dang ky capstone 2",
      "hoan thuc tap tot nghiep",
      "no do an tot nghiep",
      "tot nghiep som",
    ],
    text:
      "Khoa Đào tạo Quốc tế thông báo cho sinh viên khóa cũ và sinh viên tốt nghiệp sớm nộp đơn tham dự tốt nghiệp đợt tháng 12/2026. Khối CMU gồm sinh viên K28 bậc đại học trở về trước chưa làm đồ án Capstone 2. Sinh viên tốt nghiệp sớm đủ điều kiện nộp đơn về văn phòng khoa để xét. Hạn nộp đến 10h00 ngày 22/08/2026. Thông báo này không xác nhận ai đăng ký tín chỉ Capstone 2 trên myDTU cho sinh viên đúng khóa.",
  },
  {
    id: "curated:graduation-internship-economics-june-2026",
    title: "Thông báo nộp giấy giới thiệu thực tập tốt nghiệp đợt tháng 06/2026 – Khoa Kinh tế - Tài chính",
    url: "https://kkttc.duytan.edu.vn/tot-nghiep/thong-bao-nop-giay-gioi-thieu-thuc-tap-tot-ng-uteve",
    page: 1, pageEnd: 1, section: "Đăng ký tín chỉ thực tập và hoãn thực tập",
    scope: "Sinh viên chính khóa K28 Khoa Kinh tế - Tài chính, đợt tốt nghiệp tháng 06/2026; không khẳng định áp dụng cho khoa hay đợt khác.",
    sourceTier: "official", topics: ["thuc tap tot nghiep", "dang ky", "tu dang ky", "truong dang ky", "k28"],
    phrases: ["dang ky thuc tap tot nghiep", "truong tu dang ky", "hoan thuc tap tot nghiep"],
    text: "Thông báo Khoa Kinh tế - Tài chính về đợt tốt nghiệp tháng 06/2026: sinh viên chính khóa K28 được nhà trường đăng ký tín chỉ thực tập vào hệ thống; sinh viên không thực tập đợt này phải làm đơn hoãn trước ngày 17/01/2026. Đây là quy định của thông báo cụ thể, không xác nhận việc đăng ký Capstone hay áp dụng cho khoa và đợt khác.",
  },
  {
    id: "curated:capstone2-cmu-dec-2026-list",
    title: "Danh sách xét tham gia Đồ án tốt nghiệp Capstone 2 đợt tháng 12/2026 chương trình CMU",
    url: "https://is.duytan.edu.vn/is/announcements/danh-sach-sinh-vien-xet-tham-gia-lam-do-an-tot-nghiep-capstone-2-dot-thang-122026-chuong-trinh-cmuttqf3",
    page: 1, pageEnd: 1, section: "Danh sách xét tham gia Capstone 2",
    scope: "Các ngành CMU thuộc Khoa Đào tạo Quốc tế, đợt tháng 12/2026.", sourceTier: "official",
    topics: ["do an tot nghiep", "capstone 2", "dang ky", "cmu", "khoa dao tao quoc te"],
    phrases: ["dang ky capstone 2", "danh sach capstone 2", "dang ky do an tot nghiep"],
    text: "Khoa Đào tạo Quốc tế thông báo danh sách xét tham gia thực hiện đồ án Capstone 2 đợt tháng 12/2026 cho các ngành Công nghệ phần mềm, Hệ thống thông tin quản lý và An toàn thông tin chuẩn CMU. Danh sách cụ thể nằm trong file đính kèm; thông báo không nêu ai đăng ký tín chỉ trên myDTU.",
  },
  {
    id: "curated:k29-intake",
    title: "Hướng dẫn nhập học K29 – Đại học Duy Tân",
    url: urls.k29Enroll,
    page: 1,
    pageEnd: 1,
    section: "Xác nhận khóa tuyển sinh K29",
    scope: "Áp dụng cho sinh viên khóa K29 (Khóa tuyển sinh năm 2023) hệ đại học chính quy Đại học Duy Tân.",
    text: "Hướng dẫn nhập học K29 xác nhận sinh viên K29 là Khóa tuyển sinh năm 2023 (K29) tại Đại học Duy Tân. Các quy chế áp dụng cho K29 căn cứ theo quy định hiện hành tại thời điểm tuyển sinh năm 2023 và các quyết định cập nhật của DTU như Quyết định 300/QĐ-ĐHDT.",
    sourceTier: "official",
    cohorts: ["29"],
    topics: ["k29", "tuyen sinh", "khoa 2023", "nhap hoc", "hoc luc", "hoc dong thoi", "tot nghiep", "rot mon"],
    phrases: ["k29", "khoa 29", "khoa 2023", "nhap hoc k29"],
  },
  {
    id: "curated:qd3197-retake",
    title: "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    url: urls.qd3197,
    page: 11,
    pageEnd: 11,
    section: "Điều 12 khoản 7 · Đăng ký lại học phần chưa đạt",
    scope: "Áp dụng cho khóa và chương trình thuộc phạm vi Quy định 3197.",
    text: "Điều 12 khoản 7 Quy định 3197: Sinh viên có học phần bắt buộc bị điểm F phải đăng ký học lại học phần đó ở một trong các học kỳ tiếp theo cho đến khi đạt. Nếu học phần chưa đạt (điểm F) là học phần tự chọn, sinh viên phải đăng ký học lại học phần đó hoặc đăng ký học một học phần tự chọn tương đương trong cùng nhóm học phần theo chương trình đào tạo của ngành. Sinh viên kiểm tra mã học phần và nhóm tự chọn trong khung chương trình rồi đăng ký trên myDTU trong đợt mở lớp theo khóa; nếu chưa có lớp phù hợp, liên hệ Khoa hoặc Ban Đào tạo trước khi chọn môn thay thế.",
    sourceTier: "official",
    topics: ["rot mon", "rot hoc phan", "truot mon", "no mon", "no hoc phan", "khong qua mon", "diem f", "hoc lai", "mon bat buoc", "hoc phan bat buoc", "mon tu chon", "hoc phan tu chon", "tuong duong", "dang ky hoc lai"],
    phrases: ["rot mon", "rot 1 mon", "rot mot mon", "rot hoc phan", "rot mot hoc phan", "rot 1 hoc phan", "no mon", "no 1 mon", "no hoc phan", "truot mon", "truot 1 mon", "khong qua mon", "diem f", "hoc lai", "mon tu chon", "hoc phan tu chon", "mon bat buoc", "hoc phan bat buoc", "tuong duong"],
  },
  {
    id: "curated:qd3197-graduation",
    title: "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    url: urls.qd3197,
    page: 27,
    pageEnd: 27,
    section: "Điều 31 khoản 1 · Điều kiện công nhận tốt nghiệp",
    scope: "Áp dụng cho khóa và chương trình thuộc phạm vi Quy định 3197.",
    text: "Điều 31 khoản 1 Quy định 3197: DTU xét và công nhận tốt nghiệp khi sinh viên tích lũy đủ học phần, số tín chỉ theo yêu cầu của chương trình đào tạo (CTĐT), đạt chuẩn đầu ra về ngoại ngữ và các điều kiện khác của đúng ngành và khóa. Nếu còn nợ môn (kể cả bắt buộc hay tự chọn) khiến chưa đủ học phần hoặc tín chỉ trong CTĐT thì phần điều kiện tích lũy này chưa hoàn thành; nếu đổi sang môn tự chọn tương đương trong cùng nhóm, việc mới đăng ký chưa tự động bù tín chỉ cho đến khi hoàn thành và được ghi nhận điểm đạt. Để biết có kịp một đợt xét cụ thể hay không, cần đối chiếu ngày chốt điểm, chuẩn đầu ra của ngành/khóa và kế hoạch của đúng đợt xét tốt nghiệp.",
    sourceTier: "official",
    topics: ["tot nghiep", "nhan bang", "tich luy", "tin chi", "rot mon", "no mon", "ngoai ngu", "toeic", "ielts", "chuong trinh dao tao"],
    phrases: ["anh huong tot nghiep", "duoc tot nghiep", "xet tot nghiep", "tich luy du hoc phan", "chuan ngoai ngu"],
  },
  {
    id: "curated:reg-notice-hk1-2627",
    title: "Thông báo đăng ký học phần học kỳ I năm học 2026–2027 – DTU",
    url: urls.regNoticeHk1,
    semester: 1,
    page: 1,
    pageEnd: 3,
    section: "Mục 2–5 và 7 · Đăng ký học lại và giới hạn tín chỉ",
    scope: "Học kỳ I năm học 2026–2027. Không tính 1 tín chỉ Giáo dục thể chất.",
    issuedOn: "2026-07-13",
    effectiveFrom: "2026-07-13",
    effectiveUntil: "2027-01-31",
    text: "Thông báo đăng ký học phần HK I năm học 2026–2027: Sinh viên đăng ký học phần và đăng ký học lại theo thời gian quy định tùy theo khóa trên cổng myDTU. Mục 5 quy định số tín chỉ đăng ký tối đa trong học kỳ I năm học 2026–2027 là 19 tín chỉ đối với chương trình thường và 20 tín chỉ đối với chương trình Tiên tiến và Quốc tế (cả hai mức đều không tính 1 tín chỉ Giáo dục thể chất). Tổng tín chỉ tốt nghiệp toàn khóa hoặc số tín chỉ của một học phần cụ thể cần tra trong khung chương trình ngành và đề cương học phần.",
    sourceTier: "official",
    topics: ["dang ky hoc phan", "tin chi", "toi da", "hoc lai", "hk1", "2026-2027", "chuong trinh thuong", "tien tien", "quoc te"],
    phrases: ["bao nhieu tin chi", "toi da bao nhieu tin chi", "19 tin chi", "20 tin chi", "dang ky hoc lai"],
  },
  {
    id: "curated:reg-notice-hk2-2627",
    title: "Thông báo đăng ký học phần học kỳ II năm học 2026–2027 – DTU",
    url: urls.regNoticeHk2,
    semester: 2,
    page: 1,
    pageEnd: 2,
    section: "Mục 3–5 · Đối tượng, lịch đăng ký và số tín chỉ",
    scope: "Toàn Đại học Duy Tân, học kỳ II năm học 2026–2027. Phân biệt lịch đăng ký theo khóa với diện được trường đăng ký hộ.",
    issuedOn: "2026-12-09",
    effectiveFrom: "2026-12-09",
    effectiveUntil: "2027-05-30",
    text: "Đăng ký hoặc hủy học phần và chuyển lớp từ 14/12/2026 đến hết 10/01/2027. Mở theo khóa: K29 trở về trước từ 14/12, K30 từ 16/12, K31 từ 18/12/2026. DTU đăng ký hộ cho K32, các khóa thuộc nhóm ngành sức khỏe và sinh viên liên thông, cùng các chương trình/ngành thuộc danh sách mục 4. Diện đăng ký hộ có thể điều chỉnh hoặc bổ sung trên hệ thống từ 19/12/2026. Giai đoạn rút học phần nhận điểm W/R là 11–16/01/2027. Tối đa 19 tín chỉ chương trình thường và 20 tín chỉ chương trình Tiên tiến và Quốc tế, đều chưa tính 1 tín chỉ GDTC.",
    sourceTier: "official",
    topics: ["dang ky hoc phan", "dang ky tin chi", "mo dang ky", "hoc lai", "huy mon", "chuyen lop", "rut hoc phan", "w r", "diem w", "toi da", "hk2", "hoc ky ii"],
    phrases: ["dang ky hoc phan", "dang ky mon", "dang ky tin chi", "dang ky hoc lai", "mo dang ky", "dang ky ho"],
  },
  {
    id: "curated:reg-notice-hk2-2627-adjustment",
    title: "Thông báo đăng ký học phần học kỳ II năm học 2026–2027 – DTU",
    url: urls.regNoticeHk2,
    semester: 2,
    page: 3,
    pageEnd: 4,
    section: "Mục 6–7 · Đăng ký bổ sung, rút học phần và học phí",
    scope: "Học kỳ II năm học 2026–2027. Quy định xử lý tín chỉ đăng ký, không phải bảng đơn giá học phí.",
    issuedOn: "2026-12-09",
    effectiveFrom: "2026-12-09",
    effectiveUntil: "2027-05-30",
    text: "Sinh viên không rút học phần đúng hạn vẫn phải đóng học phí theo số tín chỉ đã đăng ký. Từ 21/12/2026 đến 10/01/2027, sinh viên đăng ký dưới 14 tín chỉ (chưa tính 1 tín chỉ GDTC) có thể gửi đề nghị đăng ký bổ sung trên myDTU để Ban Đào tạo xem xét. Sinh viên muốn cải thiện điểm liên hệ khoa chủ quản. Danh sách học phần mở được công bố trên myDTU và courses.duytan.edu.vn.",
    sourceTier: "official",
    topics: ["dang ky bo sung", "rut hoc phan", "huy hoc phan", "w r", "diem w", "dong hoc phi", "tin chi", "mydtu", "hoc cai thien"],
    phrases: ["dang ky bo sung", "rut hoc phan", "rut mon", "huy hoc phan", "w r", "diem w", "hoc cai thien", "duoi 14 tin chi"],
    requirePhrase: true,
  },
  {
    id: "curated:qd300-concurrent",
    title: "Quyết định 300/QĐ-ĐHDT · Quy định đào tạo tín chỉ chính quy DTU",
    url: urls.qd300,
    page: 18,
    pageEnd: 18,
    section: "Điều 18 · Học cùng lúc hai chương trình",
    scope: "Áp dụng từ khóa tuyển sinh năm 2021 thuộc phạm vi Quyết định 300/QĐ-ĐHDT ngày 06/11/2024.",
    issuedOn: "2024-11-06",
    effectiveFrom: "2024-11-06",
    effectiveUntil: "2099-12-31",
    text: "Điều 18 Quyết định 300/QĐ-ĐHDT về học cùng lúc hai chương trình: Ngành đào tạo chính tại chương trình thứ hai phải khác ngành đào tạo chính tại chương trình thứ nhất. Điều kiện đăng ký: đã hoàn thành năm thứ nhất của chương trình thứ nhất; tại thời điểm đăng ký, điểm trung bình chung tích lũy đạt từ 2,68 trở lên (theo thang 4) và tỷ lệ tín chỉ chưa đạt dưới 10% tổng số tín chỉ đã học (hoặc chương trình thứ nhất xếp loại học lực từ Khá trở lên và đáp ứng ngưỡng bảo đảm chất lượng của chương trình thứ hai). Nếu điểm trung bình chung tích lũy dưới 2,68 (ví dụ 2,60) thì chưa đạt điều kiện về điểm để đăng ký học đồng thời theo Điều 18; từ 2,68 trở lên (ví dụ 2,80) thì đạt điều kiện về điểm trung bình chung tích lũy, nhưng vẫn cần kiểm tra đầy đủ các điều kiện còn lại (đã xong năm nhất, tỷ lệ tín chỉ chưa đạt dưới 10%, ngành khác chương trình thứ nhất và ngưỡng của chương trình thứ hai).",
    sourceTier: "official",
    topics: ["hoc dong thoi", "hai chuong trinh", "song nganh", "nganh thu hai", "2.68", "diem tich luy", "gpa"],
    phrases: ["hoc dong thoi", "cung luc hai chuong trinh", "hai chuong trinh", "dieu 18", "2 68", "2.68"],
  },
  {
    id: "curated:qd300-standing",
    title: "Quyết định 300/QĐ-ĐHDT · Quy định đào tạo tín chỉ chính quy DTU",
    url: urls.qd300,
    page: 30,
    pageEnd: 30,
    section: "Điều 25 khoản 3 · Xếp hạng học lực",
    scope: "Áp dụng cho chương trình và khóa thuộc phạm vi Quyết định 300 ngày 06/11/2024 (bao gồm K29 tuyển sinh năm 2023).",
    issuedOn: "2024-11-06",
    effectiveFrom: "2024-11-06",
    effectiveUntil: "2099-12-31",
    text: "Điều 25 khoản 3 Quyết định 300/QĐ-ĐHDT: Xếp hạng học lực của sinh viên căn cứ vào điểm trung bình chung tích lũy theo thang điểm 4: Xuất sắc từ 3,68 đến 4,00; Giỏi từ 3,34 đến 3,67; Khá từ 2,68 đến 3,33; Trung bình từ 2,00 đến 2,67; Yếu dưới 2,00.",
    sourceTier: "official",
    topics: ["xep loai", "xep hang", "hoc luc", "thang diem 4", "gpa", "xuat sac", "gioi", "kha", "trung binh", "yeu"],
    phrases: ["xep loai hoc luc", "xep hang hoc luc", "thang diem", "hoc luc"],
  },
  {
    id: "curated:tt56-standing",
    title: "Thông tư 56/2026/TT-BGDĐT · PDF Phòng Công tác Sinh viên DTU",
    url: urls.tt56,
    page: 12,
    pageEnd: 13,
    section: "Điều 13 khoản 5 và Điều 27 · Xếp loại học lực và phạm vi áp dụng",
    scope: "Điều 27 quy định áp dụng cho khóa tuyển sinh năm 2026 bắt đầu đào tạo năm học 2026–2027; khóa cũ theo quy chế tại thời điểm tuyển sinh.",
    issuedOn: "2026-07-07",
    effectiveFrom: "2026-07-07",
    effectiveUntil: "2099-12-31",
    text: "Thông tư 56/2026/TT-BGDĐT (Điều 13 khoản 5 và Điều 27): Áp dụng cho khóa tuyển sinh năm 2026 bắt đầu đào tạo năm học 2026–2027 (khóa cũ theo quy chế tại thời điểm tuyển sinh). Thang điểm 4 xếp loại học lực: Từ 3,60 đến 4,00 là Xuất sắc; từ 3,20 đến cận 3,60 (3,20–3,59) là Giỏi; từ 2,50 đến cận 3,20 (2,50–3,19) là Khá; từ 2,00 đến cận 2,50 (2,00–2,49) là Trung bình; từ 1,00 đến cận 2,00 (1,00–1,99) là Yếu; dưới 1,00 là Kém.",
    sourceTier: "official",
    topics: ["thong tu 56", "2026", "xep loai", "xep hang", "hoc luc", "thang diem 4", "gpa", "khoa tuyen sinh 2026"],
    phrases: ["thong tu 56", "xep loai hoc luc", "khoa 2026", "khoa tuyen sinh 2026", "tuyen sinh nam 2026"],
  },
  {
    id: "curated:qd3197-grades",
    title: "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    url: urls.qd3197,
    page: 5,
    pageEnd: 17,
    section: "Điều 5 và Điều 23 · Tính điểm học phần và bảng quy đổi",
    scope: "Áp dụng cho khóa và chương trình thuộc phạm vi Quyết định 3197 năm 2021.",
    text: "Điều 23 Quy định 3197 (trang 17): Điểm học phần được tính từ tổng các điểm thành phần nhân với trọng số tương ứng ghi trong đề cương chi tiết học phần và làm tròn đến một chữ số thập phân. Điều 5 (trang 5) quy đổi sang điểm chữ và hệ 4: 8,5–9,4 là A (4,00/4); 7,5–7,9 là B+ (3,33/4); 7,0–7,4 là B (3,00/4). Các khóa áp dụng văn bản khác cần đối chiếu bảng quy đổi của khóa và trọng số trong đề cương học phần.",
    sourceTier: "official",
    topics: ["tinh diem", "diem hoc phan", "quy doi", "diem chu", "trong so", "thang diem"],
    phrases: ["tinh diem hoc phan", "quy doi diem chu", "danh gia diem hoc phan"],
  },
  {
    id: "curated:qd3197-tt56-absent",
    title: "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    url: urls.qd3197,
    page: 21,
    pageEnd: 21,
    section: "Quy định thi kết thúc học phần · Vắng thi",
    scope: "Đối với khóa và chương trình áp dụng Quyết định 3197 năm 2021.",
    text: "Quy định 3197 (trang 21): Sinh viên vắng mặt trong buổi thi kết thúc học phần mà không có lý do chính đáng phải nhận điểm 0 ở buổi thi đó. Trường hợp có lý do chính đáng và được xác nhận hoãn thi hợp lệ có thể dự thi ở đợt kế tiếp và tính điểm thi lần đầu.",
    sourceTier: "official",
    topics: ["bo thi", "vang mat", "vang thi", "diem 0", "hoan thi", "ly do chinh dang"],
    phrases: ["bo thi", "vang mat", "khong co ly do chinh dang"],
  },
  {
    id: "curated:tt56-absent",
    title: "Thông tư 56/2026/TT-BGDĐT · PDF Phòng Công tác Sinh viên DTU",
    url: urls.tt56,
    page: 10,
    pageEnd: 10,
    section: "Đánh giá học phần · Vắng mặt không lý do",
    scope: "Áp dụng cho khóa tuyển sinh năm 2026 và theo điều khoản chuyển tiếp của Thông tư.",
    issuedOn: "2026-07-07",
    effectiveFrom: "2026-07-07",
    effectiveUntil: "2099-12-31",
    text: "Thông tư 56/2026/TT-BGDĐT (trang 10): Sinh viên vắng mặt trong buổi thi, đánh giá mà không có lý do chính đáng phải nhận điểm 0.",
    sourceTier: "official",
    topics: ["bo thi", "vang mat", "vang thi", "diem 0", "ly do chinh dang", "2026"],
    phrases: ["bo thi", "vang mat", "khong co ly do chinh dang"],
  },
  {
    id: "curated:reg-handbook-p5",
    title: "Sổ tay đăng ký học tập cho sinh viên chính quy – DTU",
    url: urls.regHandbook,
    page: 5,
    pageEnd: 5,
    section: "Hướng dẫn đăng ký · Quy trình thực hiện (Bước 1 và Mục 7)",
    scope: "Hướng dẫn chung cho sinh viên chính quy theo hệ tín chỉ. Lịch đăng ký theo thông báo từng học kỳ.",
    text: "Trang 5 Sổ tay đăng ký học tập (Hướng dẫn đăng ký -> Quy trình thực hiện -> Bước 1 và Mục 7): Trong thời hạn Đăng ký/ Hủy lớp/ Bỏ môn, sinh viên được phép Đăng ký/ Hủy lớp/ Bỏ môn trên website https://mydtu.duytan.edu.vn với sự tư vấn của cố vấn học tập. Quy trình đăng ký học phần trên myDTU: (1) Đăng nhập myDTU và chọn lớp phù hợp với chương trình đào tạo, điều kiện tiên quyết và giới hạn tín chỉ; (2) Khi đợt đăng ký kết thúc, điền Phiếu đăng ký môn học trong Sổ tay đăng ký học tập gửi cố vấn học tập xem xét; (3) Sau đợt đăng ký, mục 7 yêu cầu phải có sự đồng ý của cố vấn học tập và các đơn vị liên quan trước khi thay đổi. Theo dõi lịch học và thông báo trên myDTU.",
    sourceTier: "official",
    topics: ["dang ky", "hoc phan", "mon hoc", "huy lop", "bo lop", "bo mot lop", "bo mon", "huy mon", "rut lop", "rut mon", "so tay", "mydtu", "trang 5"],
    phrases: ["dang ky hoc phan", "dang ky mon hoc", "huy lop", "bo lop", "bo mot lop", "bo mon", "huy mon", "rut lop", "so tay dang ky hoc tap", "trang nao"],
  },
  {
    id: "curated:mydtu-portal-dir",
    title: "Cổng thông tin sinh viên MyDTU – Đại học Duy Tân",
    url: urls.mydtuPortal,
    page: 1,
    pageEnd: 1,
    section: "Tra cứu học tập và học phí trên MyDTU",
    scope: "Cổng sinh viên chính thức của DTU tại https://mydtu.duytan.edu.vn/.",
    text: "Cổng MyDTU (https://mydtu.duytan.edu.vn/) là cổng sinh viên chính thức của Đại học Duy Tân. Sinh viên tự đăng nhập MyDTU để: mở mục Học phí xem số tiền, công nợ, hóa đơn hoặc lịch sử thanh toán; vào Học tập -> Bảng điểm để xem điểm học phần theo học kỳ; mở Lịch học để xem thời khóa biểu; vào Học tập -> Đăng ký môn học để đăng ký hoặc rút/hủy lớp trong đợt mở đăng ký. Trợ lý học vụ không có quyền đăng nhập hộ hoặc xem dữ liệu cá nhân trong tài khoản MyDTU của sinh viên.",
    sourceTier: "official",
    topics: ["mydtu", "xem hoc phi", "lich hoc", "bang diem", "hoa don", "lich su thanh toan", "tai khoan"],
    phrases: ["xem hoc phi o dau", "hoc phi xem o dau", "tra cuu hoc phi", "coi bang diem", "xem lich hoc"],
  },
  {
    id: "curated:grad-dec-eligibility",
    title: "Thông báo 1411/TB-ĐHDT – Kế hoạch tốt nghiệp tháng 12/2026",
    url: urls.gradDec,
    page: 2,
    pageEnd: 7,
    section: "Mục 1.2.2, 2, 4 và 5 · Điều kiện ĐATN/KLTN, xét vớt và công nhận tốt nghiệp",
    scope: "Thông báo 1411/TB-ĐHDT ngày 26/08/2026, áp dụng cho trình độ đại học chính quy đợt tháng 12/2026.",
    issuedOn: "2026-08-26",
    effectiveFrom: "2026-08-26",
    effectiveUntil: "2027-01-08",
    months: ["2026-12"],
    text: "Thông báo 1411/TB-ĐHDT đợt tốt nghiệp đại học chính quy tháng 12/2026 (trang 2–7): (1) Diện tham gia thông thường (ĐATN/KLTN hoặc học/thi tốt nghiệp) cần hoàn thành tất cả học phần, điểm trung bình chung tích lũy (GPA) từ 2,00/4,00 trở lên, không nợ học phí, không đang bị đình chỉ học tập và không bị truy cứu trách nhiệm hình sự. (2) Nếu chuyên ngành cho chọn giữa thi tốt nghiệp và làm KLTN/ĐATN, sinh viên chọn KLTN/ĐATN phải có GPA tích lũy quá trình học tập đạt từ 3,20/4,00 trở lên và không nợ học phần (Khoa có thể đề xuất ngưỡng cao hơn nếu được trường phê duyệt). Do đó GPA 3,10 vượt mốc 2,00 nhưng chưa đạt 3,20; GPA 3,25 đạt mốc 3,20 (vẫn cần đối chiếu tiêu chí riêng của Khoa nếu có). (3) Diện xét vớt KLTN/ĐATN (Mục 1.2.2.b, trang 3): đáp ứng điều kiện học phí, kỷ luật, trách nhiệm hình sự, số tín chỉ chưa hoàn thành tối đa 5% tổng tín chỉ chương trình, VÀ không bị điểm F ở bất kỳ học phần tiên quyết nào (có điểm F ở môn tiên quyết thì không đạt điều kiện xét vớt dù còn dưới 5% tín chỉ). (4) Lưu ý trang 6–7: Sinh viên chưa có chứng chỉ GDQP-AN, chưa hoàn thành GDTC hoặc chưa đạt khảo sát Ngoại ngữ/Tin học vẫn được bảo vệ ĐATN/KLTN hoặc học/thi các học phần Thi tốt nghiệp trong đợt 12/2026, nhưng phải hoàn thành đủ các chuẩn này và nộp đủ học phí còn nợ, lệ phí bảo vệ ĐATN/KLTN (nếu có) và hồ sơ (đơn đề nghị công nhận tốt nghiệp nộp tại Phòng Tổng hợp trường đào tạo trước 15/12/2026; chứng chỉ Ngoại ngữ/Tin học nộp riêng hạn 20/11/2026) mới được xét công nhận tốt nghiệp. Điểm rèn luyện toàn khóa từ Trung bình trở lên, các nội dung thi tốt nghiệp cuối khóa áp dụng đạt từ 5,5 và điểm trung bình hội đồng chấm ĐATN/KLTN đạt từ 5,5.",
    sourceTier: "official",
    topics: ["kltn", "datn", "khoa luan", "do an tot nghiep", "xet vot", "tot nghiep", "thang 12", "1411", "3.20", "3,2", "5%", "gdqp", "gdtc", "no hoc phi", "ho so tot nghiep"],
    phrases: ["thong bao 1411", "thang 12/2026", "khoa luan tot nghiep", "do an tot nghiep", "xet vot", "dieu kien tot nghiep", "thieu gdqp"],
  },
  {
    id: "curated:grad-dec-schedule",
    title: "Thông báo 1411/TB-ĐHDT và Thông báo 1933/TB-ĐHDT-ĐT – Lịch giảng dạy và thi tốt nghiệp tháng 12/2026",
    url: urls.gradDecExam,
    page: 2,
    pageEnd: 4,
    section: "Mục 1.1.b–c TB 1411 và Phụ lục TB 1933 · Lịch bảo vệ ĐATN, giảng dạy và thi tốt nghiệp 12/2026",
    scope: "Đợt tốt nghiệp đại học chính quy tháng 12/2026. TB 1933 ban hành ngày 23/11/2026.",
    issuedOn: "2026-11-23",
    effectiveFrom: "2026-08-26",
    effectiveUntil: "2027-01-08",
    months: ["2026-12"],
    text: "Đợt tốt nghiệp tháng 12/2026: (a) Theo Thông báo 1411 mục 1.1.b trang 2, khung thời gian bảo vệ ĐATN từ 20/12/2026 đến 23/12/2026 (không ghi riêng ngày bảo vệ KLTN trong mục này; đối chiếu lịch Khoa). (b) Theo Thông báo 1411 mục 1.1.c trang 2, thời gian giảng dạy các học phần thi tốt nghiệp từ 26/10/2026 đến 05/12/2026 theo lịch trên myDTU. (c) Về thi các học phần thi tốt nghiệp: kế hoạch trong Thông báo 1411 ghi 13h00 ngày 12/12/2026; lịch chi tiết tại Thông báo 1933/TB-ĐHDT-ĐT (trang 3–4) tổ chức hai ca 13h00 và 15h00 ngày 12/12/2026 tại 120 Hoàng Minh Thảo (sinh viên tra đúng ca theo chuyên ngành và học phần trong bảng). Tham khảo bản PDF Thông báo 1411 tại https://files01.duytan.edu.vn/svruploads/set-duytan/639235058923923299-khtn122026.pdf.",
    sourceTier: "official",
    topics: ["thi tot nghiep", "lich thi", "lich hoc", "1933", "1411", "bao ve datn", "thang 12/2026", "120 hoang minh thao"],
    phrases: ["thi tot nghiep", "thong bao 1933", "khung thoi gian bao ve", "hoc phan thi tot nghiep"],
  },
  {
    id: "curated:grad-sep-2026",
    title: "Thông báo 1039/TB-ĐHDT – Kế hoạch tốt nghiệp tháng 9/2026",
    url: urls.gradSep,
    page: 6,
    pageEnd: 7,
    section: "Mục 4–5 · Điều kiện xét và công nhận tốt nghiệp đợt tháng 9/2026",
    scope: "Đợt tháng 9/2026, trình độ đại học hệ chính quy. Thông báo ngày 25/06/2026.",
    issuedOn: "2026-06-25",
    effectiveFrom: "2026-06-25",
    months: ["2026-09"],
    requirePhrase: true,
    text: "Thông báo 1039/TB-ĐHDT cho đợt xét công nhận tốt nghiệp đại học chính quy tháng 9/2026 (trang 6–7): Sinh viên phải hoàn thành các học phần, đạt GPA tích lũy từ 2,00/4,00 trở lên, điểm rèn luyện toàn khóa từ Trung bình trở lên, có chứng chỉ GDQP-AN, hoàn thành GDTC, đạt chuẩn đầu ra tiếng Anh và Tin học, đáp ứng điều kiện về truy cứu trách nhiệm hình sự và đình chỉ học tập. Các nội dung thi tốt nghiệp áp dụng phải đạt từ 5,5 và điểm trung bình hội đồng chấm đồ án/khóa luận (nếu làm) từ 5,5. Phải nộp đủ học phí còn nợ, lệ phí bảo vệ nếu thuộc diện áp dụng và bổ sung hồ sơ theo yêu cầu.",
    sourceTier: "official",
    topics: ["tot nghiep", "thang 9", "09/2026", "1039"],
    phrases: ["thang 9/2026", "thang 09/2026", "1039", "dot thang 9"],
  },
  {
    id: "curated:tuition-hk1-2627",
    title: "Thông báo nộp học phí học kỳ I năm học 2026–2027 – DTU",
    url: urls.tuitionNoticeHk1,
    page: 1,
    pageEnd: 2,
    section: "Mục 2–4 · Chế tài trễ hạn, chuyển khoản và kiểm tra MyDTU",
    scope: "Áp dụng cho học kỳ I năm học 2026–2027. Dẫn chiếu Điều 11 Quy định thu nộp học phí (QĐ 4792/QĐ-ĐHDT).",
    issuedOn: "2026-08-21",
    effectiveFrom: "2026-08-21",
    effectiveUntil: "2027-01-31",
    text: "Thông báo nộp học phí học kỳ I năm học 2026–2027: Sinh viên mở mục Học phí trên MyDTU để kiểm tra khoản phải nộp. Thông báo hướng dẫn chuyển khoản qua VietinBank hoặc Vietcombank theo tài khoản trong PDF, ghi nội dung chuyển khoản: [MSSV đầy đủ] [Họ và tên] nộp học phí HK I năm học 2026–2027; giữ chứng từ và kiểm tra lại MyDTU sau hai ngày làm việc. Mục 2 dẫn chiếu Điều 11 Quy định thu nộp học phí về nộp không đúng quy định (áp dụng từ thông báo HK I 2026–2027; kỳ khác xem thông báo của kỳ đó).",
    sourceTier: "official",
    topics: ["hoc phi", "nop hoc phi", "chuyen khoan", "noi dung chuyen khoan", "vietinbank", "vietcombank", "hk1", "2026-2027", "tre han"],
    phrases: ["nop hoc phi", "chuyen khoan", "noi dung chuyen khoan", "hoc ky i nam hoc 2026", "hk1 2026"],
  },
  {
    id: "curated:qd4792-late-tuition",
    title: "Quyết định 4792/QĐ-ĐHDT về thu nộp học phí",
    url: urls.qd4792,
    page: 5,
    pageEnd: 5,
    section: "Điều 11 · Nộp học phí không đúng hạn",
    scope: "Quy định khung về thu nộp học phí được Thông báo HK I 2026–2027 dẫn chiếu.",
    text: "Điều 11 Quyết định 4792/QĐ-ĐHDT về nộp học phí không đúng hạn: Quy định KHÔNG nêu mức phạt tiền cố định (như phạt bao nhiêu đồng cho trường hợp trễ 45 ngày), mà quy định chế tài học vụ gồm tạm khóa tài khoản MyDTU và xử lý điểm F nếu người học không đóng học phí sau 15 ngày kể từ hạn quy định. Trường hợp đặc biệt có đơn nộp muộn được phê duyệt có thể được xem xét miễn các chế tài tại khoản 1–3. Sinh viên kiểm tra công nợ trên MyDTU và liên hệ Ban Kế hoạch – Tài chính để xác nhận hồ sơ cụ thể.",
    sourceTier: "official",
    topics: ["tre", "cham", "phat", "phu thu", "45 ngay", "15 ngay", "hoc phi", "che tai", "4792"],
    phrases: ["hoc phi tre", "hoc phi cham", "45 ngay", "phat bao nhieu", "4792", "khoa mydtu"],
  },
  {
    id: "curated:tuition-2526-history",
    title: "Thông báo 985/TB-ĐHĐT · Học phí học kỳ I và II năm học 2025–2026",
    url: urls.tuition2526Hk1,
    page: 1,
    pageEnd: 1,
    section: "Mục 1 · Thời hạn và mức học phí 2025–2026",
    scope: "Thông báo lịch sử của DTU ngày 06/08/2025 cho năm học 2025–2026 (chỉ áp dụng HK I và HK II 2025–2026).",
    issuedOn: "2025-08-06",
    effectiveFrom: "2025-08-06",
    requirePhrase: true,
    text: "Thông báo 985/TB-ĐHĐT: Mức học phí học kỳ I năm học 2025–2026 không thay đổi so với mức học phí của năm học 2024–2025; hạn nộp học kỳ I năm học 2025–2026 là 25/09/2025. Các PDF thông báo nộp học phí theo kỳ không kèm bảng giá chi tiết từng mã ngành; để tra lại số tiền của mình cho HK I hoặc HK II 2025–2026, sinh viên mở mục Học phí trong MyDTU. Thông báo riêng cho học kỳ II năm học 2025–2026 xem tại https://files01.duytan.edu.vn/svruploads/khoay-duytan/639023615127109055-vv-nop-hoc-phi-hoc-ky-2-nam-hoc-2025-2026.pdf.",
    sourceTier: "official",
    topics: ["hoc phi", "2025-2026", "2025 2026", "985"],
    phrases: ["2025-2026", "2025 2026", "985/tb"],
  },
  {
    id: "curated:tuition-discount",
    title: "Thông báo xét giảm học phí 2026–2027 và Quyết định 1229/QĐ-ĐHDT",
    url: urls.discountNotice,
    page: 1,
    pageEnd: 4,
    section: "Đối tượng, mức giảm, hồ sơ và Hướng dẫn Nghị định 238/2025/NĐ-CP",
    scope: "Đợt xét giảm học phí nội bộ năm học 2026–2027 (QĐ 1229/QĐ-ĐHDT và Hướng dẫn thực hiện NĐ 238/2025/NĐ-CP).",
    issuedOn: "2026-09-23",
    effectiveFrom: "2026-09-23",
    effectiveUntil: "2027-07-31",
    text: "Chính sách miễn, giảm và hỗ trợ học phí DTU năm học 2026–2027: (1) Trong đợt xét giảm nội bộ của DTU theo Quyết định 1229/QĐ-ĐHDT (Điều 3–4, trang 3–4, https://files01.duytan.edu.vn/svruploads/set-duytan/639232625484706840-2024.-qd-1229-ban-hanh-quy-dinh-mien-giam-hoc-phi.pdf), trường xét cho sinh viên hệ chính quy thuộc 8 nhóm đối tượng (như hộ nghèo, mồ côi cả cha lẫn mẹ, học cùng lúc hai chương trình tại DTU), KHÔNG phân theo ngành đào tạo, đồng thời căn cứ kết quả học tập và rèn luyện của năm học liền kề trước đó. (2) Hồ sơ đợt 2026–2027 gồm đơn M01 và giấy tờ minh chứng, nộp tại Phòng Tổng hợp của trường đào tạo với hạn nộp là 10/10/2026 (đã qua nếu hiện tại sau 10/10/2026). (3) Đối với diện miễn, giảm hoặc hỗ trợ học phí theo chính sách của Nhà nước, xem Hướng dẫn thực hiện Nghị định 238/2025/NĐ-CP năm học 2026–2027 tại https://files01.duytan.edu.vn/svruploads/banctsv-duytan/639234434308201253-huong-dan-thuc-hien-238-nam-hoc-2026-2027.pdf.",
    sourceTier: "official",
    topics: ["mien giam", "mien hoc phi", "giam hoc phi", "ho tro hoc phi", "nganh nao duoc giam", "1229", "238", "8 nhom"],
    phrases: ["giam hoc phi", "mien giam hoc phi", "mien hoc phi", "ho tro hoc phi", "nganh nao", "1229", "nghi dinh 238"],
  },
  {
    id: "curated:bhyt-nov-2026",
    title: "Thông báo 29/TB-B.KHTC · BHYT sinh viên đợt tháng 11/2026",
    url: urls.bhytNov,
    page: 2,
    pageEnd: 2,
    section: "Mục 2.2 và 2.4 · Mức phí và thời gian nộp BHYT đợt tháng 11/2026",
    scope: "Đợt thu BHYT tháng 11/2026 (năm học 2026–2027). Nhóm thẻ hết hạn 31/12/2026 có thông báo riêng.",
    issuedOn: "2026-11-01",
    effectiveFrom: "2026-11-01",
    effectiveUntil: "2026-12-31",
    months: ["2026-11"],
    requirePhrase: true,
    text: "Thông báo 29/TB-B.KHTC đợt thu tháng 11/2026 về BHYT sinh viên năm học 2026–2027 (trang 2): Thời gian nộp BHYT của đợt thu tháng 11 từ ngày 01/11/2026 đến 17h00 ngày 20/11/2026. Mức thu 740.025 đồng cho 13 tháng áp dụng trong đợt thu tháng 11/2026 cho sinh viên các khóa chưa tham gia BHYT trong năm học 2026–2027, bao gồm trường hợp thẻ hết hạn 30/11/2026 cần nối thời hạn. Sinh viên cuối khóa tốt nghiệp tháng 12/2026 thuộc dòng riêng trong bảng; thẻ hết hạn 31/12/2026 theo thông báo đợt tháng 12.",
    sourceTier: "official",
    topics: ["bhyt", "bao hiem y te", "740025", "740.025", "thang 11", "han nop", "2026-2027"],
    phrases: ["bhyt", "bao hiem y te", "740.025", "740025", "dot thang 11"],
  },
  {
    id: "curated:bhyt-dec-2026",
    title: "Thông báo đợt thu tháng 12 về BHYT sinh viên 2026–2027 – DTU",
    url: urls.bhytDec,
    page: 2,
    pageEnd: 2,
    section: "Mục 2.4 · Thời gian nộp BHYT đợt tháng 12/2026",
    scope: "Đợt thu BHYT tháng 12/2026 (năm học 2026–2027). Kiểm tra đối tượng và hạn thẻ theo Mục 1.",
    issuedOn: "2026-11-30",
    effectiveFrom: "2026-11-30",
    effectiveUntil: "2026-12-31",
    months: ["2026-12"],
    requirePhrase: true,
    text: "Thông báo đợt thu tháng 12 về BHYT sinh viên năm học 2026–2027 (trang 2, mục 2.4): Thời gian nộp BHYT sinh viên từ ngày 01/12/2026 đến 17h00 ngày 20/12/2026. Cần đối chiếu hạn thẻ (như nhóm thẻ hết hạn 31/12/2026) và đối tượng ở mục 1 trước khi nộp.",
    sourceTier: "official",
    topics: ["bhyt", "bao hiem y te", "thang 12", "han nop", "2026-2027"],
    phrases: ["bhyt", "bao hiem y te", "dot thang 12", "20/12/2026"],
  },
  {
    id: "curated:university-appeal-fee-2026",
    title: "Quyết định 6295/QĐ-ĐHDT ban hành mức thu lệ phí hệ đại học năm 2026",
    url: urls.universityFeeSchedule2026,
    page: 2,
    pageEnd: 2,
    section: "Điều 1 · Dòng lệ phí phúc khảo",
    scope: "Mức lệ phí phúc khảo hệ đại học năm 2026. Dòng trong bảng không liệt kê loại bài thi hoặc thủ tục xin xem lại bài thi.",
    issuedOn: "2025-12-23",
    effectiveFrom: "2025-12-23",
    effectiveUntil: "2026-12-31",
    text: "Quyết định 6295/QĐ-ĐHDT ngày 23/12/2025 ban hành mức thu lệ phí hệ đại học năm 2026. Tại Điều 1, bảng trang 2: Lệ phí phúc khảo — 150.000 VND. Bảng có dòng riêng về lệ phí thi lại tại Trung tâm Từ xa; đó là khoản khác.",
    sourceTier: "official",
    topics: ["le phi phuc khao", "muc thu", "6295", "nam 2026"],
    phrases: ["le phi phuc khao", "muc thu le phi", "6295"],
    requirePhrase: true,
  },
  {
    id: "curated:exam-review-kthp",
    title: "Quyết định 300/QĐ-ĐHĐT về đào tạo tín chỉ chính quy DTU",
    url: urls.qd300,
    page: 30,
    pageEnd: 31,
    section: "Điều 26 khoản 2–3 · Khiếu nại và sửa điểm bài thi kết thúc học phần",
    scope: "Bài thi kết thúc học phần (KTHP) hệ đại học chính quy theo Quyết định 300 ngày 06/11/2024.",
    issuedOn: "2024-11-06",
    effectiveFrom: "2024-11-06",
    effectiveUntil: "2099-12-31",
    text: "Trong vòng 7 ngày kể từ ngày công bố điểm tổng kết học phần, sinh viên có thể nộp đơn xin xem lại bài thi kết thúc học phần gửi về Trung tâm Khảo thí để bố trí giảng viên kiểm tra lại. Sau thời hạn này, mọi yêu cầu sửa điểm đều không được chấp thuận. Nếu trong quá trình chấm có sai sót về cộng điểm thành phần thì giảng viên kiểm tra bài thi phải lập biên bản điều chỉnh điểm thi kết thúc học phần gửi Trung tâm Khảo thí xác nhận và nộp về Ban Đào tạo để điều chỉnh và lưu trữ. Bài thi kết thúc học phần không thuộc diện được phúc khảo. Khoản 3 hướng dẫn làm đơn gửi Ban Đào tạo khi điểm công bố khác với điểm trong tài khoản.",
    sourceTier: "official",
    topics: ["phuc khao", "kthp", "xem xet lai bai thi", "han nop", "mydtu", "diem cu", "ban dao tao", "khao thi"],
    phrases: ["phuc khao", "xem lai bai thi", "kthp", "ket thuc hoc phan", "7 ngay", "diem cu"],
  },
  {
    id: "curated:exam-review-kthp-guide",
    title: "Hướng dẫn ghi đơn xin xem xét lại kết quả thi KTHP – Trung tâm Khảo thí DTU",
    url: urls.courseReviewGuide,
    page: 1,
    pageEnd: 1,
    section: "Bước 1–3 · Ghi và nộp đơn",
    scope: "Hướng dẫn của Trung tâm Khảo thí cho đơn xin xem xét lại kết quả thi kết thúc học phần.",
    text: "Kết quả của đơn sẽ được phản hồi qua email (cột 6) nên cần ghi rõ ràng, chính xác. Sinh viên ghi thông tin của mình vào Sổ tiếp nhận ở bàn tiếp sinh viên, điền số thứ tự từ cột 1 của sổ vào góc phải đơn, điền đầy đủ thông tin, ký tên rồi đặt đơn vào thùng nhận đơn ở bàn ghi sổ.",
    sourceTier: "official",
    topics: ["phuc khao", "kthp", "xem xet lai", "ket qua", "email", "so tiep nhan", "nop don"],
    phrases: ["xem xet lai ket qua", "tra ket qua", "nhan ket qua", "phan hoi", "ket qua qua dau", "so tiep nhan"],
    requirePhrase: true,
  },
  {
    id: "curated:exam-review-vstep-sep",
    title: "Thông báo phúc khảo VSTEP đợt thi 05/09/2026 – LTC DTU",
    url: urls.vstepSep,
    page: 1,
    pageEnd: 1,
    section: "Thời gian, địa điểm, lệ phí và nhận chứng chỉ VSTEP 05/09/2026",
    scope: "Chỉ áp dụng cho kỳ thi VSTEP tại DTU ngày 05/09/2026.",
    issuedOn: "2026-09-08",
    effectiveFrom: "2026-09-08",
    requirePhrase: true,
    text: "Phúc khảo VSTEP đợt thi 05/09/2026 tại DTU: Thời gian nhận đơn từ 07h00 ngày 09/09/2026 đến 17h00 ngày 13/09/2026 (thời hạn đã kết thúc). Điền mẫu đơn tại https://ltc.duytan.edu.vn/bieu-mau-c4v/mau-don-xin-phuc-khao-bai-thi6h8tu và nộp tại phòng 501, tầng 5, Đại học Duy Tân, cơ sở 254 Nguyễn Văn Linh, Đà Nẵng. Lệ phí phúc khảo: 400.000 VND/kỹ năng (tiền mặt hoặc chuyển khoản). Thông báo không nêu ngày trả kết quả phúc khảo. Tra điểm tại https://ltc.duytan.edu.vn/vi/tra-cuu-42t2u bằng số báo danh/mã hồ sơ và số CCCD/hộ chiếu, hoặc liên hệ trungtamkhaothi@dtu.edu.vn. Theo thông báo nhận chứng chỉ đợt 05/09/2026 (https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-nhan-chung-chi-vstep-dot-thi-ngay-05092026mr1tj), LTC không chuyển điểm thi về Ban Đào tạo nên sinh viên nộp chứng chỉ về khoa để xét công nhận tốt nghiệp.",
    sourceTier: "official",
    topics: ["vstep", "phuc khao", "05/09/2026", "400000", "400.000", "ltc"],
    phrases: ["vstep", "05/09/2026", "05 09 2026"],
  },
  {
    id: "curated:exam-review-vstep-nov",
    title: "Thông báo đăng ký phúc khảo VSTEP đợt thi 12/11/2026 – LTC DTU",
    url: urls.vstepNov,
    page: 1,
    pageEnd: 1,
    section: "Thời gian, địa điểm và lệ phí phúc khảo VSTEP 12/11/2026",
    scope: "Chỉ áp dụng cho kỳ thi VSTEP tại DTU ngày 12/11/2026.",
    issuedOn: "2026-11-16",
    effectiveFrom: "2026-11-16",
    requirePhrase: true,
    text: "Phúc khảo VSTEP đợt thi 12/11/2026 tại DTU: Thời gian nhận đơn từ 13h00 ngày 16/11/2026 đến 17h00 ngày 19/11/2026 (thời hạn đã kết thúc). Nộp mẫu đơn (https://ltc.duytan.edu.vn/bieu-mau-c4v/mau-don-xin-phuc-khao-bai-thi6h8tu) tại phòng 501, tầng 5, cơ sở 254 Nguyễn Văn Linh, Đà Nẵng. Lệ phí phúc khảo: 400.000 VND/kỹ năng. Thông báo không nêu ngày trả kết quả phúc khảo và không nêu việc cập nhật lên myDTU; tra điểm trên hệ thống LTC (https://ltc.duytan.edu.vn/vi/tra-cuu-42t2u) hoặc liên hệ trungtamkhaothi@dtu.edu.vn.",
    sourceTier: "official",
    topics: ["vstep", "phuc khao", "12/11/2026", "400000", "400.000", "ltc"],
    phrases: ["vstep", "12/11/2026", "12 11 2026"],
  },
  {
    id: "curated:exam-review-grad-sep",
    title: "Thông báo 1560/TB-ĐHDT-HĐTN · Phúc khảo thi tốt nghiệp và khảo sát đợt tháng 9/2026",
    url: urls.gradSepAppeal,
    page: 1,
    pageEnd: 2,
    section: "Mục 1–3 · Phúc khảo đợt 09/2026 và biểu phí 6295/QĐ-ĐHDT",
    scope: "Chỉ áp dụng cho khảo sát Tin học 05/09, Ngoại ngữ 05–06/09 và thi học phần tốt nghiệp 12/09/2026.",
    issuedOn: "2026-09-18",
    effectiveFrom: "2026-09-18",
    months: ["2026-09"],
    requirePhrase: true,
    text: "Thông báo 1560 đợt tháng 09/2026 (thi tốt nghiệp 12/09, khảo sát Tin học 05/09, Ngoại ngữ 05–06/09/2026): Nhận đơn phúc khảo từ 19/09/2026 đến 16h00 ngày 23/09/2026, đóng lệ phí và nộp theo hướng dẫn tại 137 Nguyễn Văn Linh, Đà Nẵng (thời hạn đã kết thúc). Thông báo 1560 không nêu số tiền cụ thể; Quyết định 6295/QĐ-ĐHDT về lệ phí hệ đại học năm 2026 (trang 2, https://files01.duytan.edu.vn/svruploads/banctsv-duytan/639031974186059635-qui-dinh-ve-viec-ban-hanh-muc-thu-le-phi-he-dai-hoc-nam-2026.pdf) niêm yết Lệ phí phúc khảo: 150.000 VND (không ghi cách tính nhiều bài). Thông báo hẹn công bố sau 25/09/2026 tại https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN; thực tế Ban Đào tạo đăng kết quả ngày 02/10/2026 (9 ngày lịch sau 23/09) tại https://xhnv.duytan.edu.vn/thong-bao-on4/ket-qua-phuc-khao-tot-nghiep-khao-sat-ngoai-ngu-tin-hoc-thang-092026em2rw (kèm tệp PDF từng môn). Thông báo 1560 không nêu việc tự cập nhật lên myDTU; nếu lệch điểm liên hệ Ban Đào tạo (bandaotao@duytan.edu.vn).",
    sourceTier: "official",
    topics: ["phuc khao", "thi tot nghiep", "khao sat", "ngoai ngu", "tin hoc", "09/2026", "thang 9", "1560", "6295", "150000"],
    phrases: ["phuc khao thi tn", "phuc khao khao sat", "thong bao 1560", "thang 9/2026", "t9/2026"],
  },
  {
    id: "curated:exam-review-grad-dec-gap",
    title: "Thông báo 1933/TB-ĐHDT-ĐT · Tổ chức thi tốt nghiệp và khảo sát đợt tháng 12/2026",
    url: urls.gradDecExamArchive,
    page: 1,
    pageEnd: 2,
    section: "Tổ chức thi và khảo sát đợt 12/2026 (phần phúc khảo)",
    scope: "Thông báo tổ chức thi tốt nghiệp và khảo sát tháng 12/2026.",
    issuedOn: "2026-11-23",
    effectiveFrom: "2026-11-23",
    effectiveUntil: "2027-01-08",
    months: ["2026-12"],
    requirePhrase: true,
    text: "Thông báo tổ chức thi 1933/TB-ĐHDT-ĐT và Kế hoạch tốt nghiệp 1411 đợt tháng 12/2026 hiện CHƯA nêu hạn nộp đơn phúc khảo, mức lệ phí phúc khảo, nơi/cách nộp đơn, ngày trả kết quả, cách tra kết quả phúc khảo hay việc cập nhật điểm phúc khảo lên myDTU cho đợt tháng 12/2026. Sinh viên theo dõi thông báo tiếp nhận riêng tại mục Tốt nghiệp của Ban Đào tạo (https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN); nếu điểm xác nhận bị lệch so với myDTU có thể liên hệ Ban Đào tạo (bandaotao@duytan.edu.vn).",
    sourceTier: "official",
    topics: ["phuc khao", "thi tot nghiep", "khao sat", "12/2026", "thang 12", "1933"],
    phrases: ["phuc khao thi tn t12", "phuc khao dot t12", "phuc khao thang 12", "phuc khao dot thang 12", "phuc khao thi tot nghiep", "phuc khao tot nghiep", "phuc khao khao sat", "xem lai bai thi tot nghiep"],
  },
  {
    id: "curated:leave-re-enroll-withdraw-forms",
    title: "Biểu mẫu bảo lưu, học lại, thôi học – Khoa Đào tạo Quốc tế DTU",
    url: urls.leaveDir,
    page: 1,
    pageEnd: 1,
    section: "Đơn bảo lưu, xét học lại và thôi học",
    scope: "Mẫu đơn công khai của Khoa Đào tạo Quốc tế DTU. Cần xác nhận quy trình và thời điểm nộp hiện hành với khoa hoặc cố vấn học tập.",
    text: "Bộ biểu mẫu của Khoa Đào tạo Quốc tế (https://is.duytan.edu.vn/is/bieu-mau/mau-don-cn-bl-th-hl): (1) Đơn đề nghị bảo lưu kết quả học tập (https://files01.duytan.edu.vn/svruploads/is-duytan/638961140798980768-2.Don-xin-Bao-luu.pdf): điền thời gian xin bảo lưu, lý do, số kỳ đã học/đã đóng học phí, xin chữ ký sinh viên, phụ huynh và cố vấn học tập, gửi tại Phòng Tổng hợp của Trường đào tạo chủ quản. (2) Đơn đề nghị xét học lại sau bảo lưu/tạm ngưng (https://files01.duytan.edu.vn/svruploads/is-duytan/638961140799591021-3.Don-xin-Hoc-lai.pdf): ghi lý do, thời gian nghỉ, thông tin quyết định bảo lưu; nghỉ từ một học kỳ trở lên cần xác nhận của địa phương hoặc cơ quan đang công tác. (3) Đơn đề nghị thôi học (https://files01.duytan.edu.vn/svruploads/is-duytan/638961140800108978-4.Don-xin-Thoi-hoc.pdf): có xác nhận của phụ huynh và cố vấn học tập, nộp tại Phòng Tổng hợp của Trường đào tạo.",
    sourceTier: "official",
    topics: ["bao luu", "nghi hoc tam thoi", "tam dung hoc", "hoc lai sau bao luu", "thoi hoc", "bieu mau", "don"],
    phrases: ["bao luu", "nghi hoc tam thoi", "tam dung hoc", "hoc lai sau khi bao luu", "hoc lai sau bao luu", "thoi hoc", "xin nghi hoc"],
  },
  {
    id: "curated:exam-deferral-forms",
    title: "Đơn đề nghị hoãn thi và thi ghép – Đại học Duy Tân",
    url: urls.examDeferForm,
    page: 1,
    pageEnd: 1,
    section: "Hoãn thi và xác nhận thi ghép lần sau (học phần thường và GDTC)",
    scope: "Mẫu học phần thường (Trường NN-XHNV công bố) và mẫu riêng GDTC từ 01/2026 (Trung tâm GDTC-QP).",
    issuedOn: "2026-01-01",
    effectiveFrom: "2026-01-01",
    effectiveUntil: "2099-12-31",
    text: "Thủ tục hoãn thi và thi ghép tại DTU: (1) Học phần thông thường (https://files01.duytan.edu.vn/svruploads/lhss-duytan/639270716622922235-1.don-hoan-thithi-ghep.pdf): dùng Đơn đề nghị hoãn thi và thi ghép; điền mã học phần, lớp, lịch thi cũ, thông tin học phí, lý do hoãn và nộp tại Phòng Tổng hợp của Trường đào tạo. Khi có lớp khác thi cùng học phần, điền phần Xác nhận thi ghép lần sau và trình Ban Đào tạo xác nhận. Thời gian hoãn tối đa 12 tháng tính từ ngày Ban Đào tạo phê duyệt. (2) Riêng các học phần Giáo dục thể chất áp dụng mẫu riêng từ tháng 01/2026 (https://files01.duytan.edu.vn/svruploads/gdtcqp-duytan/639033748103443609-gdtc-hoan-thi-va-thi-ghep.pdf): nộp tại Trung tâm GDTC-QP phòng 124 nhà A, 120 Hoàng Minh Thảo (có phần xác nhận của Trung tâm và Ban Đào tạo tại phòng 202, 03 Quang Trung); hoãn tối đa 12 tháng kể từ ngày Ban Đào tạo phê duyệt.",
    sourceTier: "official",
    topics: ["hoan thi", "thi ghep", "giao duc the chat", "gdtc"],
    phrases: ["hoan thi", "thi ghep", "giao duc the chat"],
  },
  {
    id: "curated:transfer-and-course-forms",
    title: "Đơn chuyển trường (Mẫu 7.1, 7.2) và Phiếu đăng ký học phần – DTU",
    url: urls.transferOutForm,
    page: 1,
    pageEnd: 1,
    section: "Biểu mẫu chuyển trường và đăng ký học phần",
    scope: "Mẫu đơn công khai của Trường Ngôn ngữ – Xã hội Nhân văn DTU. Kiểm tra đầu mối và hạn nhận hồ sơ của đơn vị đang học.",
    text: "Biểu mẫu chuyển trường và đăng ký học phần: (1) Đơn xin chuyển trường có hai mẫu: Mẫu 7.1 dành cho sinh viên DTU chuyển đi (https://files01.duytan.edu.vn/svruploads/lhss-duytan/639270716629576207-7.1.don-chuyen-truong1.pdf) và Mẫu 7.2 dành cho sinh viên trường khác chuyển đến DTU (https://files01.duytan.edu.vn/svruploads/lhss-duytan/639270716630054179-7.2.don-chuyen-truong2.pdf), cả hai có phần ý kiến của trường đi và trường tiếp nhận, hỏi Phòng Tổng hợp hoặc Ban Đào tạo về đầu mối nộp. (2) Phiếu đăng ký học phần nằm ở trang 1 bộ biểu mẫu 9.don-dang-ky-vuot-rut-chuyen-lop-mon-hoc.pdf (https://files01.duytan.edu.vn/svruploads/lhss-duytan/639270716630990346-9.don-dang-ky-vuot-rut-chuyen-lop-mon-hoc.pdf), điền học kỳ, năm học, mã/tên học phần, số tín chỉ, mã lớp, lý do và nộp tại Phòng Tổng hợp của trường đào tạo.",
    sourceTier: "official",
    topics: ["chuyen truong", "phieu dang ky hoc phan", "mau 7.1", "mau 7.2"],
    phrases: ["chuyen truong", "phieu dang ky hoc phan", "mau dang ky hoc phan"],
  },
  ...academicForms.map((form): CuratedSource => ({
    id: `curated:form-${form.id}`,
    title: form.sourceTitle,
    url: form.url,
    page: form.page,
    pageEnd: form.id === "course" ? 5 : form.page,
    section: form.title,
    scope: form.scope,
    text: `${form.title}: "${form.quote}". ${form.instructions}`,
    sourceTier: "official",
    requirePhrase: true,
    topics: ["bieu mau", "mau don", form.title],
    phrases: [
      form.title,
      ...(form.id === "certificate" ? ["giay xac nhan dang hoc", "xac nhan sinh vien", "giay xac nhan vay von", "giay xac nhan hoan nvqs", "giay xac nhan hoan nghia vu quan su", "cap giay xac nhan"] : []),
      ...(form.id === "certificate-retake" ? ["xac nhan dang hoc tra no", "xac nhan thi tra no"] : []),
      ...(form.id === "transcript" ? ["in bang diem", "cap bang diem", "mau bang diem"] : []),
      ...(form.id === "course" ? ["chuyen lop hoc phan", "doi lop hoc phan", "rut bot hoc phan", "rut mon hoc"] : []),
      ...(form.id === "exam-review" ? ["mau don phuc khao", "don xem xet lai bai thi"] : []),
    ],
  })),
  {
    id: "curated:library-locations",
    title: "Dịch vụ Thư viện DTU – Trường Kinh tế & Kinh doanh",
    url: urls.library,
    page: 1,
    pageEnd: 1,
    section: "Địa điểm thư viện DTU",
    scope: "Thông tin được trang Trường Kinh tế & Kinh doanh công bố (không nêu ngày cập nhật); cần xác nhận qua https://elib.duytan.edu.vn/ trước khi đến.",
    text: "Theo trang Trường Kinh tế & Kinh doanh DTU (https://sbe.duytan.edu.vn/library-services/19), thư viện DTU được giới thiệu tại các địa điểm: Phòng 607 số 254 Nguyễn Văn Linh; Phòng 601 số 3 Quang Trung; và Tòa nhà F, Hòa Khánh Nam, Đà Nẵng. Trang này không nêu ngày cập nhật, sinh viên nên kiểm tra thêm tại https://elib.duytan.edu.vn/ hoặc liên hệ thư viện trước khi đến.",
    sourceTier: "official",
    topics: ["thu vien", "elib", "nguyen van linh", "quang trung", "hoa khanh nam"],
    phrases: ["thu vien o dau", "dia chi thu vien", "vi tri thu vien"],
  },
  {
    id: "curated:is-leadership-and-directory",
    title: "Khoa Đào tạo Quốc tế (IS) và Danh bạ giảng viên DTU",
    url: urls.isDirectory,
    page: 1,
    pageEnd: 1,
    section: "Lãnh đạo Khoa ĐTQT, chương trình CMU/PSU và giảng viên công khai",
    scope: "Hồ sơ công khai trên trang Khoa Đào tạo Quốc tế, tin tức DTU 2026 và các đơn vị DTU.",
    text: "Thông tin tổ chức và giảng viên công khai DTU: (1) Khoa Đào tạo Quốc tế (https://is.duytan.edu.vn/) quản lý các chương trình CMU, PSU, CSU và PNU. Trưởng Khoa Đào tạo Quốc tế là GS.TS. Lim Sang Taek (đồng thời giữ chức Phó Giám đốc Đại học Duy Tân, https://is.duytan.edu.vn/international-school/73-lim-sang-taek). Phó Trưởng khoa Đào tạo Quốc tế (tin DTU 01/12/2026, https://duytan.edu.vn/NEWS/hop-tac-hoi-nhap/dai-hoc-duy-tan-va-dai-hoc-niigata-hop-tac-dao-tao-ky-su-xay-dung-viet-nam) và Trưởng ngành Kỹ thuật Phần mềm chuẩn CMU (DevDay 04/2026) là TS. Nguyễn Đức Mận. (2) Cô Lưu Thị Thu Hương là Trưởng chương trình Quản lý Kinh tế (PSU) tại Khoa ĐTQT (https://is.duytan.edu.vn/international-school/2-luu-thi-thu-huong). (3) Danh bạ Khoa ĐTQT công khai liệt kê Nguyễn Đức Mận, Trần Văn Đức, Lưu Thị Thu Hương, Hong Soon Goo, TS. Huỳnh Bá Diệu (https://is.duytan.edu.vn/international-school/70-huynh-ba-dieu; lưu ý nếu hỏi tên khác chưa có hồ sơ công khai như 'Huỳnh Bá Hiệu' thì không thể khẳng định mà chỉ báo chưa xác minh được và gợi ý danh bạ https://duytan.edu.vn/ContactUs). (4) Cô Phạm Thị Minh Hằng (Khoa Tiếng Trung): email công khai phamthiminhhang@dtu.edu.vn (Tạp chí KH&CN DTU số 05(66) 2024). (5) ThS. Đặng Ngọc Trung: SĐT công khai 0985 001 291 (danh sách Capstone CMU 2026 trang 3 và tuyển sinh Khoa CNTT). (6) ThS. Trịnh Đình Thanh (Khoa KHXH&NV): email trinhdinhthanh@duytan.edu.vn. (7) ThS. Trần Kim Sanh (Khoa ĐTQT): SĐT 0987 409 464. (8) Khoa CNTT (https://kcntt.duytan.edu.vn/) công bố đội ngũ gồm Lê Thanh Long, Nguyễn Minh Nhật, Đặng Việt Hùng, Phan Long.",
    sourceTier: "official",
    topics: ["truong khoa", "giam doc psu", "giang vien", "dao tao quoc te", "cmu", "lim sang taek", "nguyen duc man", "luu thi thu huong", "pham thi minh hang", "dang ngoc trung", "trinh dinh thanh", "huynh ba dieu", "huynh ba hieu", "tran kim sanh", "khoa cong nghe thong tin"],
    phrases: ["truong khoa", "giam doc psu", "dao tao quoc te", "pham thi minh hang", "dang ngoc trung", "huynh ba hieu", "trinh dinh thanh"],
  },
  {
    id: "curated:capstone-courses-cmu",
    title: "Mô tả học phần Capstone và cốt lõi chuẩn CMU – Khoa Đào tạo Quốc tế DTU",
    url: courseSources.software2.url,
    page: 1,
    pageEnd: 1,
    section: "Capstone 1 (CMU-SE 450) và Capstone 2 (CMU-SE 451 / CMU-IS 451)",
    scope: "Chương trình Kỹ thuật Phần mềm chuẩn CMU và Hệ thống Thông tin Quản lý chuẩn CMU.",
    text: "Mô tả học phần Capstone chuẩn CMU tại DTU: (1) Capstone 1 Kỹ thuật Phần mềm (CMU-SE 450, 3 tín chỉ, tiên quyết N/A, https://is.duytan.edu.vn/chuong-trinh-cmu/software-engineering/mo-ta-mon-hoc4dtup/mo-ta-mon-hoc-b09): làm dự án mô phỏng theo nhóm qua 4 phần: đề xuất đề tài/ý tưởng, viết đặc tả yêu cầu phần mềm hoặc hệ thống, thiết kế và xây dựng mô hình, triển khai và trình bày sản phẩm/tiến độ. (2) Capstone 2 Kỹ thuật Phần mềm (CMU-SE 451, 3 tín chỉ, tiên quyết CMU-SE 450, https://is.duytan.edu.vn/en/programs-curriculum/software-engineering/1/18/curriculum-bachelor-degree-in-software-engineering/614): tiếp tục dự án phần mềm thực tế theo các mốc yêu cầu, thiết kế, triển khai và bảo vệ cuối kỳ bằng demo, poster và thuyết trình. (3) Capstone 2 ngành Hệ thống Thông tin Quản lý / HTTTQL / MIS (CMU-IS 451, 3 tín chỉ, tiên quyết CMU-IS 450, https://is.duytan.edu.vn/en/programs-curriculum/management-information-system/2/50/curriculum-bachelor-degree-in-management-information-system/626).",
    sourceTier: "official",
    topics: ["capstone", "capstone 1", "capstone 2", "cmu se 450", "cmu se 451", "cmu is 451", "htttql", "ky thuat phan mem"],
    phrases: ["capstone 1", "capstone 2", "cmu-se 450", "cmu-se 451", "cmu-is 451"],
  },
  {
    id: "curated:capstone-defense-dec-2026",
    title: "Lịch chính thức Hội đồng bảo vệ Capstone 1 & 2 chuẩn CMU – tháng 12/2026",
    url: urls.capstoneDefPdf,
    page: 1,
    pageEnd: 12,
    section: "Lịch bảo vệ Capstone 1 và 2 tháng 12/2026",
    scope: "Khoa Đào tạo Quốc tế DTU, chương trình chuẩn CMU, đợt bảo vệ tháng 12/2026.",
    issuedOn: "2026-12-05",
    effectiveFrom: "2026-12-05",
    effectiveUntil: "2026-12-23",
    months: ["2026-12"],
    text: "Lịch bảo vệ đồ án Capstone 1 & 2 chuẩn CMU đợt tháng 12/2026 (https://is.duytan.edu.vn/study-corner/thong-bao---lich-chinh-thuc-hoi-dong-bao-ve-do-an-capstone-1-2-thang-12202664t7v và PDF danh sách hội đồng): Capstone 1 ngành Công nghệ phần mềm và HTTTQL bảo vệ từ 14 đến 20/12/2026; An ninh mạng bảo vệ các ca tối 14 và 15/12/2026 (trang 4–12). Capstone 2 ngành Công nghệ phần mềm và HTTTQL bảo vệ ngày 13 và 14/12/2026; hai nhóm An ninh mạng bảo vệ tối 13/12/2026 (trang 1–3). Địa điểm: Tòa G, cơ sở 120 Hoàng Minh Thảo (Hòa Khánh Nam). Khung giờ: Ca sáng 07h30–11h00, ca chiều 13h30–17h00, ca tối 18h00–21h00; có mặt trước ít nhất 30 phút. Cần mã nhóm (ví dụ C1SE.xx, C2SE.xx, C1NE.xx) để tra phòng và hội đồng cụ thể.",
    sourceTier: "official",
    topics: ["capstone", "bao ve", "hoi dong", "lich bao ve", "thang 12/2026"],
    phrases: ["lich bao ve capstone", "hoi dong bao ve", "bao ve cap 1", "bao ve cap 2"],
  },
  {
    id: "curated:k29-majors-2023",
    title: "Thông tin tuyển sinh Đại học Duy Tân năm 2023 (Khóa K29)",
    url: urls.k29Majors,
    page: 1,
    pageEnd: 1,
    section: "Bảng mã ngành và mã chuyên ngành tuyển sinh năm 2023",
    scope: "Danh mục tuyển sinh đại học năm 2023 dùng để tra ngành của khóa K29. Các mục dấu * là ngành dự kiến.",
    cohorts: ["29"],
    text: "Toàn bộ ngành và chuyên ngành tuyển sinh khóa K29 (năm 2023) được công bố trong bảng tại https://luyenthi.duytan.edu.vn/Site/TinTuc/ChiTietTinTuc.aspx?id=213. Bảng chia theo trường/viện, tách cột mã ngành và mã chuyên ngành, cuối bảng gồm các chương trình tiên tiến, du học tại chỗ và hợp tác Việt–Nhật (mục * là dự kiến tuyển sinh).",
    sourceTier: "official",
    topics: ["nganh", "chuyen nganh", "k29", "danh sach nganh", "2023"],
    phrases: ["nganh cua k29", "nganh khoa k29", "cac nganh k29"],
  },
  {
    id: "curated:misc-dtu-policies-and-stats",
    title: "Thông tin công khai DTU: Nội quy học đường, CVHT 2018, Giảng viên 2025–2026 và Times Higher Education",
    url: urls.conductNotice,
    page: 1,
    pageEnd: 9,
    section: "Nội quy lớp học, Cố vấn học tập 2018 và số liệu giảng viên",
    scope: "Tổng hợp văn bản công bố riêng từng chủ đề với mốc thời gian xác định.",
    text: "(1) Nội quy lớp học tháng 06/2026 (https://khaothi.duytan.edu.vn/uploads/fc8e3cac-04a8-4a52-8e8e-99f60b2590ef_20260601.veviecthuchientrattukycuonghocduongtaicaccosodaotaocuadaihocduytan.pdf): xuất trình thẻ sinh viên khi đến lớp, trang phục đúng văn hóa học đường, giữ vệ sinh, tiết kiệm điện nước, bảo vệ tài sản, không hút thuốc trong khuôn viên và không gian lận thi cử. (2) Quy định công tác cố vấn học tập năm 2018 (trang 5, https://files01.duytan.edu.vn/svruploads/bantochuc-duytan/CVHT.pdf): văn bản lịch sử 2018 quy định CVHT tư vấn chương trình, chuẩn đầu ra, đăng ký học phần và nghiên cứu khoa học. (3) Báo cáo thường niên DTU năm 2026 ngày 29/06/2026 (trang 9, https://duytan.edu.vn/LoadPdf/StreamPdfFromUrl?url=639304186762135275-bc-31-bao-cao-thuong-nien-2026.pdf) ghi 1.013 giảng viên toàn thời gian cơ hữu; tin khai giảng năm học 2025–2026 tháng 09/2025 (https://duytan.edu.vn/news/dai-hoc-cao-dang/dai-hoc-duy-tan-khai-giang-nam-hoc-2025-2026-chao-don-tan-sinh-vien-khoa-k31-83t) ghi 1.142 giảng viên. (4) Hồ sơ Times Higher Education (https://www.timeshighereducation.com/world-university-rankings/duy-tan-university, reference): Đại học Duy Tân là trường đại học tư thục tại Đà Nẵng, thành lập năm 1994.",
    sourceTier: "official",
    topics: ["noi quy", "lop hoc", "co van hoc tap", "cvht", "bao nhieu giang vien", "times higher education", "nam thanh lap", "1994", "gioi thieu dtu"],
    phrases: ["noi quy", "co van hoc tap", "bao nhieu giang vien", "times higher education", "nam thanh lap"],
  },
];

function buildCapstoneGroupSource(group: string): CuratedSource | null {
  const slot = capstoneDefenseRows[group as keyof typeof capstoneDefenseRows];
  if (!slot) return null;
  const hours: Record<string, string> = { Sáng: "07h30–11h00", Chiều: "13h30–17h00", Tối: "18h00–21h00" };
  return {
    id: `curated:capstone-group-${group}`,
    title: `PDF Lịch bảo vệ Capstone chuẩn CMU – tháng 12/2026 (Nhóm ${group})`,
    url: urls.capstoneDefPdf,
    page: slot.page,
    pageEnd: slot.page,
    section: `Hội đồng ${slot.panel} · Nhóm ${group}`,
    scope: "Khoa Đào tạo Quốc tế DTU, chương trình chuẩn CMU, đợt bảo vệ tháng 12/2026.",
    issuedOn: "2026-12-05",
    effectiveFrom: "2026-12-05",
    effectiveUntil: "2026-12-23",
    months: ["2026-12"],
    text: `Nhóm ${group}: bảo vệ buổi ${slot.session} (${hours[slot.session] ?? ""}) ngày ${slot.day}, Hội đồng ${slot.panel}, phòng ${slot.room}, tại Tòa G cơ sở 120 Hoàng Minh Thảo. Khoa yêu cầu có mặt trước giờ bảo vệ ít nhất 30 phút.`,
    sourceTier: "official",
    topics: ["capstone", "bao ve", normalize(group)],
    phrases: [normalize(group)],
  };
}

function sourceAllowedAt(source: CuratedSource, question: string, today: string) {
  if (!usableForQuestion({ issued_on: source.issuedOn, effective_from: source.effectiveFrom, effective_until: source.effectiveUntil }, question)) {
    return false;
  }
  const hasExplicitYear = /\b20\d{2}\b/.test(question);
  if (!hasExplicitYear) {
    if (source.issuedOn && today < source.issuedOn) return false;
    if (source.effectiveFrom && today < source.effectiveFrom) return false;
    if (source.effectiveUntil && today > source.effectiveUntil) return false;
  }
  if (!matchesEducationLevel(question, source.title) || !matchesCapstone(question, source.title, source.text)) {
    return false;
  }
  const qNorm = normalize(question);
  const terms = [...qNorm.matchAll(/\b(?:hoc\s*(?:ky|ki)|hk)\s*([12]|ii|i)\b/g)]
    .map((match) => match[1] === "2" || match[1] === "ii" ? 2 : 1);
  if (source.semester && terms.length && !terms.includes(source.semester)) return false;
  const sep = /\b(?:thang 0?9|t0?9|09\/2026|9\/2026|05\/09\/2026)\b/.test(qNorm);
  const nov = /\b(?:thang 11|t11|11\/2026|12\/11\/2026)\b/.test(qNorm);
  const dec = /\b(?:thang 12|t12|12\/2026)\b/.test(qNorm);
  if (source.months?.length && (sep || nov || dec)) {
    const requested = [...(sep ? ["2026-09"] : []), ...(nov ? ["2026-11"] : []), ...(dec ? ["2026-12"] : [])];
    if (!source.months.some(m => requested.includes(m))) return false;
  }
  return true;
}

export function retrieveCuratedSources(
  question: string,
  history: Turn[] = [],
  today = universityDate(),
): Evidence[] {
  const expanded = expandAcademicShorthand(question);
  const qNorm = normalize(expanded);
  const qKey = qNorm.replace(/[^a-z0-9]+/g, " ").trim();
  if (!qKey) return [];

  const qCohorts = questionCohorts(expanded);
  const histUserText = normalize(history.filter(t => t.role === "user").slice(-6).map(t => t.content).join(" "));
  const allGroups = [...new Set([...normalize(question + " " + histUserText).matchAll(/\b(c[12](?:se|ne))[.\s-]*(\d{2,3})\b/g)]
    .map(m => `${m[1].toUpperCase()}.${m[2]}`))];

  const pool: CuratedSource[] = [
    ...CURATED_SOURCES,
    ...allGroups.flatMap(g => {
      const item = buildCapstoneGroupSource(g);
      return item ? [item] : [];
    }),
  ];

  const comparingRegulations = /\b(?:so sanh|doi chieu|khac nhau)\b/.test(qKey)
    && (/\b(?:quy che|hai quy che|hoc luc)\b/.test(qKey) || /\b(?:xep loai|hoc luc|gpa)\b/.test(histUserText));
  const scored: { source: CuratedSource; score: number }[] = [];
  for (const source of pool) {
    if (!sourceAllowedAt(source, expanded, today)) continue;
    if (source.cohorts?.length && qCohorts.length && !source.cohorts.some(c => qCohorts.includes(c))) {
      // If question explicitly targets another cohort like 2026, skip K29-only directory notices.
      continue;
    }
    let hits = 0;
    let phraseHit = false;
    for (const phrase of source.phrases) {
      const pNorm = normalize(phrase).replace(/[^a-z0-9]+/g, " ").trim();
      if (pNorm.length >= 3 && qKey.includes(pNorm)) {
        hits += 4;
        phraseHit = true;
      }
    }
    if (source.requirePhrase && !phraseHit) continue;
    for (const topic of source.topics) {
      const tNorm = normalize(topic).replace(/[^a-z0-9]+/g, " ").trim();
      if (tNorm.length >= 2 && new RegExp(`(?:^| )${tNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$| )`).test(qKey)) {
        hits += tNorm.includes(" ") ? 3 : 1.5;
      }
    }
    if (comparingRegulations && (source.id === "curated:qd300-standing" || source.id === "curated:tt56-standing")) {
      hits = Math.max(hits, 6);
    }
    if (hits >= 4) {
      scored.push({ source, score: Number(Math.min(0.085, 0.038 + hits * 0.004).toFixed(4)) });
    }
  }

  // When question targets K29 and includes regulations, also supply the official K29 (2023) intake
  // confirmation so matchesIntakeScope can prove K29 = 2023 and filter 2026-only rules cleanly.
  if (qCohorts.includes("29") && scored.length) {
    const k29Source = CURATED_SOURCES.find(s => s.id === "curated:k29-intake");
    if (k29Source && !scored.some(item => item.source.id === k29Source.id)) {
      scored.push({ source: k29Source, score: 0.041 });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const top = preferRecentWithinScope(scored.slice(0, 6).map(item => ({
    id: "",
    chunkId: item.source.id,
    documentId: "web",
    revisionId: "curated",
    title: item.source.title,
    version: 1,
    page: item.source.page,
    pageEnd: item.source.pageEnd,
    section: item.source.section,
    text: item.source.text,
    scope: item.source.scope,
    url: item.source.url,
    sourceTier: item.source.sourceTier,
    score: item.score,
    ...(item.source.issuedOn ? { issuedOn: item.source.issuedOn } : {}),
    ...(item.source.effectiveFrom ? { effectiveFrom: item.source.effectiveFrom } : {}),
    ...(item.source.effectiveUntil ? { effectiveUntil: item.source.effectiveUntil } : {}),
    ...(item.source.scopeKey ? { scopeKey: item.source.scopeKey } : {}),
  })));
  return top.map((item, i) => ({ ...item, id: `C${i + 1}` }));
}
