import { normalize } from "./parser";
import type { Answer } from "./answer";
import type { Turn } from "./dialogue";

type Exam = "course" | "vstep" | "graduation" | "language" | "it";
type Field = "deadline" | "fee" | "both";
type Round = { month: string; day?: string };
type Request = { exam?: Exam; field?: Field; round?: Round; explicit?: boolean };
type Cite = (url: string, title: string, section: string, quote: string, scope: string, content: string, page?: number) => Answer;

const root = "https://files01.duytan.edu.vn/svruploads/";
const creditRegulation = root + "set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf";
const vstepSeptember = root + "ltc-duytan-vn/639244794594651780-thong-bao-phuc-khao-vstep-dot-thi-thang-9.2026.pdf";
const vstepNovember = "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-dang-ky-phuc-khao-bai-thi-vstep-ngay-12112026ge943";
const graduationSeptember = root + "kcntt-duytan/639254021031138881-thong-bao-ve-viec-tiep-nhan-don-phuc-khao-bai-thi-khao-sat-ngoai-ngu-tin-hoc-va-cac-hoc-phan-thi-tot-nghiep.pdf";
const graduationDecember = root + "set-duytan/639235058923923299-khtn122026.pdf";

function appealRound(text: string): Round | undefined {
  const day = /\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](20\d\d)\b/.exec(text);
  if (day) return { month: `${day[3]}-${day[2].padStart(2, "0")}`, day: day[1].padStart(2, "0") };
  const month = /\b(?:thang\s*|t\s*)?(0?[1-9]|1[0-2])[./-](20\d\d)\b/.exec(text);
  return month ? { month: `${month[2]}-${month[1].padStart(2, "0")}` } : undefined;
}

function termsRequest(question: string): Request | null {
  const text = normalize(question).trim();
  const key = text.replace(/[^a-z0-9]+/g, " ").trim();
  const asksReview = /\b(?:pk|phuc khao|xem (?:xet )?lai bai thi)\b/.test(key);
  const deadline = /\b(?:han(?: nop| chot)?|bao lau|may ngay|bn ngay|bao nhieu ngay|khi nao|bao gio)\b/.test(key);
  const fee = /\b(?:le phi|phi|mat bao nhieu tien|bao nhieu tien|ton tien|co mat phi)\b/.test(key);
  const field = deadline && fee ? "both" : deadline ? "deadline" : fee ? "fee" : undefined;
  const round = appealRound(text);
  if (!asksReview) {
    if (/^(?:(?:con|vay) )?(?:han(?: nop| chot)?(?: (?:la|den))?(?: bn ngay| bao nhieu ngay| may ngay| khi nao| bao gio)?|(?:le )?phi(?: (?:bn|bao nhieu|may|la bao nhieu))?|bao nhieu tien|mat bao nhieu tien|co mat phi (?:k|ko|khong)|nop (?:don )?o dau(?: va can ghi gi)?|(?:co )?can ghi ma (?:hp|hoc phan)(?: k| ko| khong)?)$/.test(key) ||
        /^(?:(?:mon|hoc phan) [a-z0-9 ]+ )?nop (?:don )?o dau va can ghi gi$/.test(key)) return { field };
    if (round && /^(?:(?:con|vay) )?(?:dot )?(?:thi )?(?:thang |t ?)?[0-9]+(?: [0-9]+){1,2}(?: thi sao)?$/.test(key)) return { round, field: "both" };
    return null;
  }
  const explicitExam = /\bvstep\b/.test(key) ? "vstep" :
    /\bkhao sat (?:ngoai ngu|anh van|tieng anh|tieng trung|tieng han)\b/.test(key) ? "language" :
    /\bkhao sat tin hoc\b/.test(key) ? "it" :
    /\b(?:thi (?:tot nghiep|tn)|(?:dot )?tot nghiep)\b/.test(key) ? "graduation" :
    /\b(?:kthp|ket thuc hoc phan|bai thi hoc phan|diem (?:thi )?(?:cuoi ky|hoc phan))\b/.test(key) ? "course" : undefined;
  if (/\b(?:tuyen sinh|diem qua trinh|diem thanh phan|ket qua phuc khao|diem phuc khao|soan|viet|vstep va)\b/.test(key)) return null;
  const exam = explicitExam || (!round && !field && /\b(?:diem thi|bai thi)\b/.test(key) ? "course" : undefined);
  return { exam, field, round, explicit: true };
}

function collectTerms(question: string, history: Turn[]) {
  const request = termsRequest(question);
  if (!request || (!request.field && !request.round)) return null;
  const resolved = { ...request };
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== "user") continue;
    const prior = termsRequest(turn.content);
    if (!prior || (resolved.exam && prior.exam && prior.exam !== resolved.exam)) break;
    resolved.exam ??= prior.exam;
    resolved.field ??= prior.field;
    resolved.round ??= prior.round;
  }
  return resolved.field && (resolved.exam || request.explicit) ? resolved : null;
}

export function examReviewTerms(question: string, history: Turn[], today: string, cite: Cite): Answer | null {
  const request = collectTerms(question, history);
  if (!request) return null;
  const { exam, field, round } = request;
  const deadline = field === "deadline" || field === "both";
  const fee = field === "fee" || field === "both";
  if (!exam) {
    return {
      status: "clarification", reason: "exam_review_scope_required", webStatus: "not_needed",
      content: "Bạn hỏi bài thi kết thúc học phần, VSTEP hay kỳ thi/khảo sát tốt nghiệp? Nếu là VSTEP hoặc tốt nghiệp, cho mình ngày thi hoặc đợt để tra đúng thông báo.",
      citations: [], retrieval: [],
    };
  }
  if (exam === "course" && today >= "2024-11-06" && (!round || round.month >= "2024-11")) {
    const answer = cite(creditRegulation, "Quyết định 300/QĐ-ĐHDT về đào tạo tín chỉ chính quy", "Điều 26 khoản 2 · Khiếu nại và sửa điểm",
      "Trong vòng 7 ngày kể từ ngày công bố điểm tổng kết học phần",
      "Quyết định 300 ngày 06/11/2024, áp dụng trong phạm vi quy định đào tạo đại học chính quy theo tín chỉ.",
      [
        "Đối với **bài thi kết thúc học phần**, Quyết định 300 quy định thủ tục **xin xem lại bài thi**.",
        deadline ? "Nộp đơn tại **Trung tâm Khảo thí** trong vòng **7 ngày kể từ ngày công bố điểm tổng kết học phần**. [1]" : "",
        fee ? "Điều 26 **không nêu mức lệ phí** xem lại bài thi học phần. Bạn có thể hỏi trực tiếp Trung tâm Khảo thí về khoản thu áp dụng cho học phần của mình. [1]" : "",
      ].filter(Boolean).join("\n\n"), 30);
    answer.citations[0].pageEnd = 31;
    return { ...answer, status: fee ? "partial" : "answered" };
  }
  if (!round) return null;
  if (exam === "vstep") {
    const september = round.month === "2026-09" && round.day === "05";
    const november = round.month === "2026-11" && round.day === "12";
    if ((!september && !november) || today < (september ? "2026-09-08" : "2026-11-16")) return null;
    const date = september ? "05/09/2026" : "12/11/2026";
    const end = september ? "2026-09-13" : "2026-11-19";
    const window = september ? "07h00 ngày 09/09/2026 đến 17h00 ngày 13/09/2026" : "13h00 ngày 16/11/2026 đến 17h00 ngày 19/11/2026";
    return cite(september ? vstepSeptember : vstepNovember, `Thông báo phúc khảo VSTEP đợt thi ${date} – DTU`,
      "Thời gian và lệ phí phúc khảo", fee ? "Lệ phí phúc khảo: 400.000 VND/kỹ năng" : window,
      `Chỉ áp dụng cho kỳ thi VSTEP tại DTU ngày ${date}.`,
      [
        `**VSTEP đợt thi ${date} tại DTU**.`,
        deadline ? `Nhận đơn từ **${window}**. [1]` : "",
        fee ? "Lệ phí phúc khảo là **400.000 đồng/kỹ năng**. [1]" : "",
        today > end ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
  }
  const septemberDays = exam === "graduation" ? ["12"] : exam === "it" ? ["05"] : ["05", "06"];
  if (round.month === "2026-09" && (!round.day || septemberDays.includes(round.day)) && today >= "2026-09-18") {
    const answer = cite(graduationSeptember, "Thông báo 1560/TB-ĐHDT-HĐTN về phúc khảo đợt tháng 9/2026",
      "Mục 2–3 · Thời hạn nhận đơn và hướng dẫn đóng lệ phí", "Thời hạn nhận đơn phúc khảo từ ngày 19/09/2026 đến 16h00 ngày 23/09/2026",
      "Chỉ áp dụng cho khảo sát Tin học ngày 05/09, Ngoại ngữ ngày 05–06/09 và thi học phần tốt nghiệp ngày 12/09/2026.",
      [
        "Theo Thông báo 1560 về **đợt tháng 09/2026**:",
        deadline ? "Nhận đơn từ ngày **19/09/2026 đến 16h00 ngày 23/09/2026**. [1]" : "",
        fee ? "Thông báo **không nêu số tiền**. Văn bản hướng dẫn đóng lệ phí theo Ban Kế hoạch Tài chính tại **137 Nguyễn Văn Linh, Đà Nẵng**. [1]" : "",
        today > "2026-09-23" ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
    return { ...answer, status: fee ? "partial" : "answered" };
  }
  // Sau lịch thi/chấm, để tra cứu thông báo tiếp nhận mới công bố theo đúng đợt.
  const decemberLookupFrom = exam === "graduation" ? "2026-12-17" : "2026-12-07";
  if (round.month === "2026-12" && !round.day && today >= "2026-08-26" && today < decemberLookupFrom) {
    const item = deadline && fee ? "hạn nộp đơn và mức lệ phí" : deadline ? "hạn nộp đơn" : "mức lệ phí";
    const answer = cite(graduationDecember, "Thông báo 1411/TB-ĐHDT · Kế hoạch tốt nghiệp tháng 12/2026",
      "Kế hoạch tổ chức thi, khảo sát và xét tốt nghiệp", "Kế hoạch tốt nghiệp trình độ đại học tháng 12 năm 2026",
      "Kế hoạch đợt tốt nghiệp tháng 12/2026 của Đại học Duy Tân.",
      `Kế hoạch tốt nghiệp đợt **12/2026** chưa nêu ${item} phúc khảo. [1]\n\nBạn có thể theo dõi mục [Tốt nghiệp của Ban Đào tạo](https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN) để xem thông báo tiếp nhận đơn của đúng đợt.`);
    answer.citations[0].pageEnd = 7;
    return { ...answer, status: "partial" };
  }
  return null;
}
