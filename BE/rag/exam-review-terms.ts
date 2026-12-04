import { normalize } from "./parser";
import type { Answer } from "./answer";
import type { Turn } from "./dialogue";

type Exam = "course" | "vstep" | "graduation" | "language" | "it";
type Field = "deadline" | "fee" | "submit" | "result";
type Round = { month: string; day?: string };
type Request = { exam?: Exam; fields: Field[]; round?: Round; explicit?: boolean };
type Cite = (url: string, title: string, section: string, quote: string, scope: string, content: string, page?: number) => Answer;

const root = "https://files01.duytan.edu.vn/svruploads/";
const creditRegulation = root + "set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf";
const vstepSeptember = root + "ltc-duytan-vn/639244794594651780-thong-bao-phuc-khao-vstep-dot-thi-thang-9.2026.pdf";
const vstepNovember = "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-dang-ky-phuc-khao-bai-thi-vstep-ngay-12112026ge943";
const vstepForm = "https://ltc.duytan.edu.vn/bieu-mau-c4v/mau-don-xin-phuc-khao-bai-thi6h8tu";
const graduationSeptember = root + "kcntt-duytan/639254021031138881-thong-bao-ve-viec-tiep-nhan-don-phuc-khao-bai-thi-khao-sat-ngoai-ngu-tin-hoc-va-cac-hoc-phan-thi-tot-nghiep.pdf";
const graduationDecember = root + "set-duytan/639235058923923299-khtn122026.pdf";
const degreeFeeSchedule = root + "banctsv-duytan/639031974186059635-qui-dinh-ve-viec-ban-hanh-muc-thu-le-phi-he-dai-hoc-nam-2026.pdf";
const graduationNotices = "https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN";

const duration = /\b(?:bao lau|may ngay|bn ngay|bao nhieu ngay|khi nao|bao gio|luc nao)\b/;
const resultQuestion = /\b(?:(?:co|biet|tra|cong bo) (?:kq|ket qua|diem)|(?:kq|ket qua|diem) (?:khi nao|bao gio|luc nao|o dau|bao lau|bn ngay)|(?:xem|tra cuu) (?:kq|ket qua|diem))\b/;
const submitQuestion = /\b(?:(?:nop|gui) don|nop (?:don )?(?:o dau|ntn|nhu the nao|the nao)|thu tuc|quy trinh|cach nop|mau don)\b/;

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
  const result = resultQuestion.test(key);
  const deadline = /\bhan (?:nop|chot)\b/.test(key) || (!result && (/\bhan\b/.test(key) || duration.test(key)));
  const fee = /\b(?:le phi|phi|mat bao nhieu tien|bao nhieu tien|ton tien|co mat phi)\b/.test(key);
  const submit = (submitQuestion.test(key) || (asksReview && /\b(?:cach|lam sao de) (?:pk|phuc khao)\b/.test(key))) &&
    (!deadline || /\b(?:o dau|thu tuc|quy trinh|cach nop|mau don)\b/.test(key));
  const fields: Field[] = [];
  if (deadline) fields.push("deadline");
  if (fee) fields.push("fee");
  if (submit) fields.push("submit");
  if (result) fields.push("result");
  const round = appealRound(text);
  if (!asksReview) {
    const follow = key.replace(/^(?:con|vay) /, "").replace(/ (?:a|vay|the)$/, "");
    if (/^(?:han(?: nop| chot)?(?: (?:la|den))?(?: bn ngay| bao nhieu ngay| may ngay| khi nao| bao gio)?|(?:le )?phi(?: (?:bn|bao nhieu|may|la bao nhieu))?|bao nhieu tien|mat bao nhieu tien|co mat phi (?:k|ko|khong)|(?:co )?can ghi ma (?:hp|hoc phan)(?: k| ko| khong)?)$/.test(follow) ||
        /^(?:(?:mon|hoc phan) [a-z0-9 ]+ )?nop (?:don )?o dau(?: va can ghi gi)?$/.test(follow) ||
        /^(?:cach nop|thu tuc|quy trinh|mau don|nop (?:don )?(?:ntn|nhu the nao|the nao))$/.test(follow) ||
        /^(?:(?:sau )?(?:bao lau|bn ngay|may ngay|bao nhieu ngay|khi nao|bao gio|luc nao)(?: thi| moi)? (?:co|biet|tra|cong bo) (?:kq|ket qua|diem)|(?:kq|ket qua|diem) (?:khi nao|bao gio|luc nao|o dau|bao lau|bn ngay)(?: cong bo)?|(?:xem|tra cuu) (?:kq|ket qua|diem)(?: o dau)?)$/.test(follow)) return { fields };
    if (round && /^(?:dot )?(?:thi )?(?:thang |t ?)?[0-9]+(?: [0-9]+){1,2}(?: thi sao| nop (?:don )?o dau| (?:kq|ket qua) khi nao)?$/.test(follow)) return { round, fields };
    return null;
  }
  if (/\b(?:tuyen sinh|diem qua trinh|diem thanh phan|soan|viet|vstep va)\b/.test(key)) return null;
  const explicitExam = /\bvstep\b/.test(key) ? "vstep" :
    /\bkhao sat (?:ngoai ngu|anh van|tieng anh|tieng trung|tieng han)\b/.test(key) ? "language" :
    /\bkhao sat tin hoc\b/.test(key) ? "it" :
    /\b(?:thi (?:tot nghiep|tn)|(?:dot )?tot nghiep)\b/.test(key) ? "graduation" :
    /\b(?:kthp|ket thuc hoc phan|bai thi hoc phan|diem (?:thi )?(?:cuoi ky|hoc phan))\b/.test(key) ? "course" : undefined;
  if (!fields.length && /\b(?:ket qua|diem|kq) (?:pk|phuc khao)\b/.test(key)) fields.push("result");
  const exam = explicitExam || (!round && !fields.length && /\b(?:diem|bai thi)\b/.test(key) ? "course" : undefined);
  return { exam, fields, round, explicit: true };
}

function collectTerms(question: string, history: Turn[]) {
  const request = termsRequest(question);
  if (!request || (!request.fields.length && !request.round)) return null;
  const resolved = { ...request };
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== "user") continue;
    const prior = termsRequest(turn.content);
    if (!prior || (resolved.exam && prior.exam && prior.exam !== resolved.exam)) break;
    resolved.exam ??= prior.exam;
    if (!resolved.fields.length && prior.fields.length) resolved.fields = prior.fields;
    resolved.round ??= prior.round;
  }
  if (request.round && !request.fields.length && !resolved.fields.some(field => field === "submit" || field === "result")) {
    resolved.fields = ["deadline", "fee"];
  }
  return resolved.fields.length && (resolved.exam || request.explicit) ? resolved : null;
}

export function examReviewTerms(question: string, history: Turn[], today: string, cite: Cite): Answer | null {
  const request = collectTerms(question, history);
  if (!request) return null;
  const { exam, fields, round } = request;
  const deadline = fields.includes("deadline");
  const fee = fields.includes("fee");
  const submit = fields.includes("submit");
  const result = fields.includes("result");
  if (!exam) {
    return {
      status: "clarification", reason: "exam_review_scope_required", webStatus: "not_needed",
      content: "Bạn hỏi bài thi kết thúc học phần, VSTEP hay kỳ thi/khảo sát tốt nghiệp? Nếu là VSTEP hoặc tốt nghiệp, cho mình ngày thi hoặc đợt để tra đúng thông báo.",
      citations: [], retrieval: [],
    };
  }
  if (exam === "course" && today >= "2024-11-06" && (!round || round.month >= "2024-11")) {
    // Keep the existing form answer, including its support for a named course.
    if (submit && fields.length === 1) return null;
    const answer = cite(creditRegulation, "Quyết định 300/QĐ-ĐHDT về đào tạo tín chỉ chính quy", "Điều 26 khoản 2 · Khiếu nại và sửa điểm",
      "Trong vòng 7 ngày kể từ ngày công bố điểm tổng kết học phần",
      "Quyết định 300 ngày 06/11/2024, áp dụng trong phạm vi quy định đào tạo đại học chính quy theo tín chỉ.",
      [
        "Đối với **bài thi kết thúc học phần**, Quyết định 300 quy định thủ tục **xin xem lại bài thi**.",
        deadline || submit ? "Nộp đơn tại **Trung tâm Khảo thí** trong vòng **7 ngày kể từ ngày công bố điểm tổng kết học phần** để trung tâm bố trí giảng viên kiểm tra lại. [1]" : "",
        fee ? "Điều 26 **không nêu mức lệ phí** xem lại bài thi học phần. Bạn có thể hỏi trực tiếp Trung tâm Khảo thí về khoản thu áp dụng cho học phần của mình. [1]" : "",
        result ? "Điều 26 **không nêu thời gian trả kết quả** xem lại bài thi. Hạn 7 ngày là thời hạn nộp đơn kể từ khi công bố điểm tổng kết. Bạn có thể hỏi Trung tâm Khảo thí khi nộp đơn để biết khi nào có phản hồi. [1]" : "",
      ].filter(Boolean).join("\n\n"), 30);
    answer.citations[0].pageEnd = 31;
    return { ...answer, status: fee || result ? "partial" : "answered" };
  }
  if (!round) return null;
  if (exam === "vstep") {
    const september = round.month === "2026-09" && round.day === "05";
    const november = round.month === "2026-11" && round.day === "12";
    if ((!september && !november) || today < (september ? "2026-09-08" : "2026-11-16")) return null;
    const date = september ? "05/09/2026" : "12/11/2026";
    const end = september ? "2026-09-13" : "2026-11-19";
    const window = september ? "07h00 ngày 09/09/2026 đến 17h00 ngày 13/09/2026" : "13h00 ngày 16/11/2026 đến 17h00 ngày 19/11/2026";
    const answer = cite(september ? vstepSeptember : vstepNovember, `Thông báo phúc khảo VSTEP đợt thi ${date} – DTU`,
      "Thời gian, địa điểm và lệ phí phúc khảo", submit ? "Phòng 501, Tầng 5, Đại học Duy Tân, cơ sở 254 Nguyễn Văn Linh" : fee ? "Lệ phí phúc khảo: 400.000 VND/kỹ năng" : window,
      `Chỉ áp dụng cho kỳ thi VSTEP tại DTU ngày ${date}.`,
      [
        `**VSTEP đợt thi ${date} tại DTU**.`,
        submit ? `Điền [mẫu đơn phúc khảo VSTEP của LTC](${vstepForm}), ghi kỹ năng cần phúc khảo và nộp tại **phòng 501, tầng 5, cơ sở 254 Nguyễn Văn Linh, Đà Nẵng**. Thông báo cho phép đóng lệ phí bằng tiền mặt hoặc chuyển khoản. [1]` : "",
        deadline || submit ? `Nhận đơn từ **${window}**. [1]` : "",
        fee ? "Lệ phí phúc khảo là **400.000 đồng/kỹ năng**. [1]" : "",
        result ? "Thông báo của đúng đợt **không nêu ngày trả kết quả phúc khảo**. Bạn có thể tra điểm ở [trang tra cứu VSTEP của DTU](https://ltc.duytan.edu.vn/tra-cuu-42t2u) hoặc hỏi LTC qua email trungtamkhaothi@dtu.edu.vn về tình trạng đơn. [1]" : "",
        today > end && (!result || deadline || submit) ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
    return { ...answer, status: result ? "partial" : "answered" };
  }
  const septemberDays = exam === "graduation" ? ["12"] : exam === "it" ? ["05"] : ["05", "06"];
  if (round.month === "2026-09" && (!round.day || septemberDays.includes(round.day)) && today >= "2026-09-18") {
    const hasPostedResults = result && today >= "2026-10-02";
    const resultId = exam === "graduation" ? 11791 : exam === "it" ? 11796 : 11794;
    const resultUrl = `https://pdaotao.duytan.edu.vn/EXAM_PASS_Detail/?ID=${resultId}&lang=VN`;
    const quote = result ? "Kết quả phúc khảo sẽ được thông báo trên Website Ban Đào tạo sau ngày 25/09/2026" :
      submit || fee ? "Sinh viên nhận mẫu đơn, điền thông tin, nộp đơn và đóng lệ phí phúc khảo" :
      "Thời hạn nhận đơn phúc khảo từ ngày 19/09/2026 đến 16h00 ngày 23/09/2026";
    const answer = cite(graduationSeptember, "Thông báo 1560/TB-ĐHDT-HĐTN về phúc khảo đợt tháng 9/2026",
      "Mục 1–3 · Điều kiện, nộp đơn và công bố kết quả", quote,
      "Chỉ áp dụng cho khảo sát Tin học ngày 05/09, Ngoại ngữ ngày 05–06/09 và thi học phần tốt nghiệp ngày 12/09/2026.",
      [
        "Theo Thông báo 1560 về **đợt tháng 09/2026**:",
        submit ? "1. Kiểm tra bạn đã hoàn thành học phí, lệ phí thi, có dự thi và không bị đình chỉ thi.\n2. Nhận mẫu đơn, điền thông tin, nộp đơn và đóng lệ phí theo hướng dẫn của Ban Kế hoạch – Tài chính tại **137 Nguyễn Văn Linh, Đà Nẵng**. [1]" : "",
        deadline || submit ? "Nhận đơn từ ngày **19/09/2026 đến 16h00 ngày 23/09/2026**. [1]" : "",
        fee ? "Thông báo 1560 không nêu số tiền và hướng dẫn đóng tại **137 Nguyễn Văn Linh, Đà Nẵng**. [1]\n\nBảng lệ phí hệ đại học năm 2026 của DTU niêm yết **150.000 đồng** cho mục phúc khảo, không ghi cách tính khi phúc khảo nhiều bài. [2]" : "",
        result ? `PDF hẹn công bố kết quả **sau ngày 25/09/2026** tại [mục Tốt nghiệp của Ban Đào tạo](${graduationNotices}). [1]` : "",
        hasPostedResults ? `Ban Đào tạo đăng mục kết quả tương ứng ngày **02/10/2026**, tức **9 ngày theo lịch** sau ngày chốt đơn 23/09 của đợt này. [${fee ? 3 : 2}]` : "",
        today > "2026-09-23" && !result ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
    if (fee) {
      const source = cite(degreeFeeSchedule, "Quyết định 6295/QĐ-ĐHDT về lệ phí hệ đại học năm 2026",
        "Lệ phí phúc khảo", "Lệ phí phúc khảo: 150.000 VND", "Biểu phí hệ đại học năm 2026 của DTU.", "", 2);
      answer.citations.push({ ...source.citations[0], id: "2" });
    }
    if (hasPostedResults) {
      const source = cite(resultUrl, "Ban Đào tạo DTU · Điểm phúc khảo đăng ngày 02/10/2026",
        "Tốt nghiệp · Ngày đăng", "02/10/2026", "Một mục kết quả công bố cho đúng loại bài thi hoặc khảo sát trong đợt tháng 9/2026.", "");
      answer.citations.push({ ...source.citations[0], id: fee ? "3" : "2" });
    }
    return { ...answer, status: fee ? "partial" : "answered" };
  }
  // Sau lịch thi/chấm, để tra cứu thông báo tiếp nhận mới công bố theo đúng đợt.
  const decemberLookupFrom = exam === "graduation" ? "2026-12-17" : "2026-12-07";
  if (round.month === "2026-12" && !round.day && today >= "2026-08-26" && today < decemberLookupFrom) {
    const items = [
      deadline ? "hạn nộp đơn" : "",
      fee ? "mức lệ phí" : "",
      submit ? "nơi và cách nộp đơn" : "",
      result ? "ngày trả kết quả" : "",
    ].filter(Boolean).join(", ");
    const answer = cite(graduationDecember, "Thông báo 1411/TB-ĐHDT · Kế hoạch tốt nghiệp tháng 12/2026",
      "Kế hoạch tổ chức thi, khảo sát và xét tốt nghiệp", "Kế hoạch tốt nghiệp trình độ đại học tháng 12 năm 2026",
      "Kế hoạch đợt tốt nghiệp tháng 12/2026 của Đại học Duy Tân.",
      `Kế hoạch tốt nghiệp đợt **12/2026** chưa nêu ${items} phúc khảo. [1]\n\nBạn có thể theo dõi mục [Tốt nghiệp của Ban Đào tạo](${graduationNotices}) để xem thông báo của đúng đợt.`);
    answer.citations[0].pageEnd = 7;
    return { ...answer, status: "partial" };
  }
  return null;
}
