import type { Answer } from "./answer";
import { universityDate } from "./date";
import { faqQuestionKey } from "./faq-answer";

const graduationUrl = "https://files01.duytan.edu.vn/svruploads/set-duytan/639235058923923299-khtn122026.pdf";
const capstoneUrl = "https://is.duytan.edu.vn/chuong-trinh-cmu/software-engineering/mo-ta-mon-hoc4dtup/mo-ta-mon-hoc-b09";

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

export function reviewedDtuAnswer(question: string, today = universityDate()): Answer | null {
  const key = faqQuestionKey(question);
  if (/^(?:do an )?capstone 1(?: la gi)?$/.test(key)) {
    return fromOfficialSource(
      capstoneUrl, "Mô tả môn học Kỹ thuật Phần mềm chuẩn CMU – Khoa Đào tạo Quốc tế DTU",
      "Mục 45 · Đồ án Capstone 1", "Các nhóm báo cáo về tiến độ dự án của họ bằng cách thuyết trình và gửi các bài tập liên quan đến dự án.",
      "Mô tả học phần Kỹ thuật Phần mềm chuẩn CMU. Lịch thực hiện theo từng đợt.",
      "Trong chương trình Kỹ thuật Phần mềm chuẩn CMU tại DTU, Capstone 1 là đồ án nhóm 3 tín chỉ. Nhóm xây dựng một sản phẩm phần mềm hoặc hệ thống và báo cáo tiến độ qua các buổi trình bày và bài nộp.\n\nBốn phần cần chuẩn bị theo mô tả học phần\n1. Đề xuất đề tài và ý tưởng.\n2. Viết đặc tả yêu cầu phần mềm hoặc hệ thống.\n3. Thiết kế và xây dựng mô hình.\n4. Triển khai, trình bày sản phẩm hoặc dịch vụ của nhóm.",
    );
  }
  const generalGraduation = /^(?:sinh vien )?(?:can (?:thoa man )?nhung dieu kien gi de duoc xet (?:cong nhan )?tot nghiep|dieu kien (?:de duoc )?(?:xet (?:va )?)?(?:cong nhan )?tot nghiep(?: la gi)?)(?: (?:dtu|dai hoc duy tan))?$/.test(key);
  if (!generalGraduation || today < "2026-08-26" || today > "2027-01-08") return null;
  return fromOfficialSource(
    graduationUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026 (PDF)",
    "Mục 4 · Xét công nhận tốt nghiệp và cấp bằng",
    "Điểm trung bình chung tích lũy toàn khóa học đạt từ 2.00 trở lên.",
    "Thông báo 1411/TB-DHDT ngày 26/08/2026, đợt tháng 12/2026.",
    "Theo Thông báo 1411/TB-DHDT cho đợt xét tốt nghiệp tháng 12/2026, sinh viên cần đáp ứng các điều kiện sau [1].\n\n1. Hoàn thành các học phần trong chương trình đào tạo.\n2. Điểm trung bình tích lũy toàn khóa từ 2,00/4,00 và điểm rèn luyện toàn khóa từ mức Trung bình trở lên.\n3. Có chứng chỉ Giáo dục quốc phòng – an ninh và hoàn thành các học phần Giáo dục thể chất.\n4. Đạt chuẩn đầu ra Ngoại ngữ và Tin học.\n5. Đáp ứng điều kiện về truy cứu trách nhiệm hình sự và kỷ luật đình chỉ học tập tại thời điểm xét.\n6. Nộp đủ học phí còn nợ, lệ phí bảo vệ đồ án hoặc khóa luận nếu thuộc diện áp dụng, và bổ sung hồ sơ theo yêu cầu.\n7. Đạt từ 5,5 điểm ở các nội dung tốt nghiệp cuối khóa áp dụng cho mình và đạt điểm trung bình của hội đồng chấm đồ án hoặc khóa luận từ 5,5 nếu làm đồ án hoặc khóa luận.\n\nNếu bạn xét ở đợt khác, đối chiếu thông báo của đợt đó.",
    6,
  );
}

