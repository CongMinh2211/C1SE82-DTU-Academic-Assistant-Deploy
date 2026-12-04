import { normalize } from "./parser";
import type { Answer } from "./answer";
import type { Turn } from "./dialogue";

type Exam = "course" | "vstep" | "graduation" | "language" | "it";
type Field = "deadline" | "fee" | "submit" | "result" | "lookup" | "update" | "dispute" | "contact" | "documents";
type Round = { month: string; day?: string };
type Request = { exam?: Exam; fields: Field[]; round?: Round; explicit?: boolean };
type Cite = (url: string, title: string, section: string, quote: string, scope: string, content: string, page?: number) => Answer;

const root = "https://files01.duytan.edu.vn/svruploads/";
const creditRegulation = root + "set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf";
const courseReviewGuide = "https://khaothi.duytan.edu.vn/uploads/f29f4e79-1338-4a8b-8140-a578b02f5311_huongdanghidonxinxemxetlaiketquathiketthuchocphanwebsite.pdf";
const mydtuGradeGuide = root + "ktiengtrung-duytan/upload/file/11-12-2023-8-51-56-95.pdf";
const vstepSeptember = root + "ltc-duytan-vn/639244794594651780-thong-bao-phuc-khao-vstep-dot-thi-thang-9.2026.pdf";
const vstepNovember = "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-dang-ky-phuc-khao-bai-thi-vstep-ngay-12112026ge943";
const vstepForm = "https://ltc.duytan.edu.vn/bieu-mau-c4v/mau-don-xin-phuc-khao-bai-thi6h8tu";
const vstepLookup = "https://ltc.duytan.edu.vn/vi/tra-cuu-42t2u";
const vstepSeptemberCertificate = "https://ltc.duytan.edu.vn/tin-tuc-2r5g3/thong-bao-nhan-chung-chi-vstep-dot-thi-ngay-05092026mr1tj";
const graduationSeptember = root + "kcntt-duytan/639254021031138881-thong-bao-ve-viec-tiep-nhan-don-phuc-khao-bai-thi-khao-sat-ngoai-ngu-tin-hoc-va-cac-hoc-phan-thi-tot-nghiep.pdf";
const graduationDecember = root + "set-duytan/639235058923923299-khtn122026.pdf";
const graduationDecemberExam = "https://khaothi.duytan.edu.vn/uploads/a5b4b174-2287-46f2-8131-79e5fdcd92df_vetochucthicachocphanthitotnghiepvakhaosatngoaingutinhocdotthang122026.pdf";
const degreeFeeSchedule = root + "banctsv-duytan/639031974186059635-qui-dinh-ve-viec-ban-hanh-muc-thu-le-phi-he-dai-hoc-nam-2026.pdf";
const graduationNotices = "https://pdaotao.duytan.edu.vn/EXAM_PASS/?lang=VN";
const graduationSeptemberResults = "https://xhnv.duytan.edu.vn/thong-bao-on4/ket-qua-phuc-khao-tot-nghiep-khao-sat-ngoai-ngu-tin-hoc-thang-092026em2rw";
const trainingDirectory = "https://duytan.edu.vn/ContactUs";
export const trainingEmail = "bandaotao@duytan.edu.vn";
const ltcEmail = "trungtamkhaothi@dtu.edu.vn";

const duration = /\b(?:bao lau|may ngay|bn ngay|bao nhieu ngay|khi nao|bao gio|luc nao)\b/;
const resultQuestion = /\b(?:(?:co|biet|tra|cong bo) (?:kq|ket qua|diem)|(?:kq|ket qua|diem) (?:khi nao|bao gio|luc nao|bao lau|bn ngay))\b/;
const submitQuestion = /\b(?:(?:nop|gui) don|nop (?:don )?(?:o dau|ntn|nhu the nao|the nao)|thu tuc|quy trinh|cach nop|mau don)\b/;
const lookupQuestion = /\b(?:(?:tra(?: cuu)?|xem|kiem tra|check|coi) (?:kq|ket qua|diem)|(?:kq|ket qua|diem)(?: (?:pk|phuc khao))? (?:o dau|xem o dau|tra o dau|tra ntn))\b/;
const lookupFollowUp = /^(?:cach )?(?:(?:xem|tra(?: cuu)?|kiem tra|check|coi) (?:kq|ket qua|diem)(?: o dau| ntn| nhu the nao)?|(?:kq|ket qua|diem) (?:o dau|xem o dau|tra o dau|tra ntn))$/;
const mydtuFollowUp = /^(?:(?:diem|kq|ket qua|diem moi) )?(?:co )?(?:(?:duoc )?(?:tu )?(?:cap nhat |dong bo |len |hien (?:thi )?))?(?:tren |vao |len )?my ?dtu(?: (?:ko|k|khong|chua|khi nao))?$/;
export const gradeMismatch = /\b(?:diem cu|diem (?:bi )?lech|lech diem|(?:van|con) (?:hien(?: thi)?|giu|thay) (?:diem )?cu|(?:chua|khong) (?:duoc )?(?:cap nhat|doi|len|hien) (?:diem|kq|ket qua)|(?:diem|kq|ket qua) (?:van )?(?:chua|khong) (?:duoc )?(?:cap nhat|doi|len|hien))\b/;
export const disputeContact = /^(?:(?:lien he|lh|hoi|gui (?:don|mail|email) cho) (?:ai|o dau|ben nao)|(?:mail|email|sdt|so dien thoai) (?:nao|gi|la gi|(?:cua )?ben nao)|(?:co the )?gui (?:don )?(?:qua|bang) (?:mail|email)(?: duoc)?(?: k| ko| khong)?|gui (?:mail|email) hay nop don)$/;
export const disputeDocuments = /^(?:(?:can |phai |nen )?(?:gui|nop|kem|dinh kem|chuan bi) (?:giay to |ho so |minh chung )?(?:gi|j|nao|nhung gi)(?: (?:cho|ve) (?:khoa|ltc|ban dao tao))?|(?:can )?(?:giay to|minh chung|ho so)(?: can gui)? (?:gi|j|nao)|(?:co )?can (?:anh chup|cccd|bang diem|don) (?:k|ko|khong))$/;
const resultsPage = (id: number) => "https://pdaotao.duytan.edu.vn/EXAM_PASS_Detail/?ID=" + id + "&lang=VN";

function addReference(answer: Answer, source: Answer) {
  answer.citations.push({ ...source.citations[0], id: String(answer.citations.length + 1) });
}

export function trainingDirectoryAnswer(content: string, cite: Cite) {
  return cite(trainingDirectory, "Danh bạ chính thức Đại học Duy Tân · Ban Đào tạo",
    "Liên hệ Ban Đào tạo", trainingEmail, "Địa chỉ liên hệ công khai của Ban Đào tạo DTU.", content);
}

function addTrainingDirectory(answer: Answer, cite: Cite) {
  addReference(answer, trainingDirectoryAnswer("", cite));
  return answer;
}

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
  const follow = key.replace(/^(?:con|vay) /, "").replace(/ (?:a|vay|the)$/, "");
  if (/\b(?:tuyen sinh|diem qua trinh|diem thanh phan|diem ren luyen|soan|viet|vstep va)\b/.test(key)) return null;
  const explicitExam = /\bvstep\b/.test(key) ? "vstep" :
    /\bkhao sat (?:ngoai ngu|anh van|tieng anh|tieng trung|tieng han|tieng nhat)\b/.test(key) ? "language" :
    /\bkhao sat tin hoc\b/.test(key) ? "it" :
    /\b(?:thi (?:tot nghiep|tn)|(?:dot )?tot nghiep)\b/.test(key) ? "graduation" :
    /\b(?:kthp|ket thuc hoc phan|bai thi hoc phan|diem (?:thi )?(?:cuoi ky|hoc phan))\b/.test(key) ? "course" : undefined;
  const round = appealRound(text);
  if (gradeMismatch.test(key)) {
    return { exam: explicitExam, fields: ["dispute"], round, explicit: asksReview || !!explicitExam || /\bmy ?dtu\b/.test(key) };
  }
  if (disputeDocuments.test(follow)) return { fields: ["documents"] };
  if (disputeContact.test(follow)) return { fields: ["contact"] };
  const lookup = lookupQuestion.test(key) && (!duration.test(key) || /\b(?:o dau|cach|ntn|nhu the nao)\b/.test(key));
  const update = mydtuFollowUp.test(follow) || (/\bmy ?dtu\b/.test(key) && /\b(?:cap nhat|dong bo|co tren|hien thi|(?:len|vao) my ?dtu)\b/.test(key));
  const result = resultQuestion.test(key) && (duration.test(key) || (!lookup && !update));
  const deadline = /\bhan (?:nop|chot)\b/.test(key) || (!result && !lookup && !update && (/\bhan\b/.test(key) || duration.test(key)));
  const fee = /\b(?:le phi|phi|mat bao nhieu tien|bao nhieu tien|ton tien|co mat phi)\b/.test(key);
  const submit = (submitQuestion.test(key) || (asksReview && /\b(?:cach|lam sao de) (?:pk|phuc khao)\b/.test(key))) &&
    (!deadline || /\b(?:o dau|thu tuc|quy trinh|cach nop|mau don)\b/.test(key));
  const fields: Field[] = [];
  if (deadline) fields.push("deadline");
  if (fee) fields.push("fee");
  if (submit) fields.push("submit");
  if (result) fields.push("result");
  if (lookup) fields.push("lookup");
  if (update) fields.push("update");
  if (!asksReview) {
    if (lookupFollowUp.test(follow) || mydtuFollowUp.test(follow) ||
        /^(?:my ?dtu) (?:co )?(?:tu )?(?:cap nhat|dong bo)(?: diem| kq| ket qua)?(?: ko| k| khong| chua)?$/.test(follow)) return { fields };
    if (/^(?:han(?: nop| chot)?(?: (?:la|den))?(?: bn ngay| bao nhieu ngay| may ngay| khi nao| bao gio)?|(?:le )?phi(?: (?:bn|bao nhieu|may|la bao nhieu))?|bao nhieu tien|mat bao nhieu tien|co mat phi (?:k|ko|khong)|(?:co )?can ghi ma (?:hp|hoc phan)(?: k| ko| khong)?)$/.test(follow) ||
        /^(?:(?:mon|hoc phan) [a-z0-9 ]+ )?nop (?:don )?o dau(?: va can ghi gi)?$/.test(follow) ||
        /^(?:cach nop|thu tuc|quy trinh|mau don|nop (?:don )?(?:ntn|nhu the nao|the nao))$/.test(follow) ||
        /^(?:(?:sau )?(?:bao lau|bn ngay|may ngay|bao nhieu ngay|khi nao|bao gio|luc nao)(?: thi| moi)? (?:co|biet|tra|cong bo) (?:kq|ket qua|diem)|(?:kq|ket qua|diem) (?:khi nao|bao gio|luc nao|o dau|bao lau|bn ngay)(?: cong bo)?|(?:xem|tra cuu) (?:kq|ket qua|diem)(?: o dau)?)$/.test(follow)) return { fields };
    if (round) {
      const dated = /^(?:dot )?(?:thi )?(?:thang |t ?)?[0-9]+(?: [0-9]+){1,2}(?: (.+))?$/.exec(follow);
      if (dated && (!dated[1] || /^(?:thi sao|nop (?:don )?o dau|(?:kq|ket qua) khi nao)$/.test(dated[1]) ||
          lookupFollowUp.test(dated[1]) || mydtuFollowUp.test(dated[1]))) return { round, fields };
    }
    return null;
  }
  if (!fields.length && /\b(?:ket qua|diem|kq) (?:pk|phuc khao)\b/.test(key)) fields.push("result");
  const exam = explicitExam || (!round && !fields.length && /\b(?:diem|bai thi)\b/.test(key) ? "course" : undefined);
  return { exam, fields, round, explicit: true };
}

function collectTerms(question: string, history: Turn[]) {
  const request = termsRequest(question);
  if (!request || (!request.fields.length && !request.round)) return null;
  const resolved = { ...request };
  const needsDispute = request.fields.includes("contact") || request.fields.includes("documents");
  let priorDispute = false;
  for (let i = history.length - 1; i >= 0; i--) {
    const turn = history[i];
    if (turn.role !== "user") continue;
    const prior = termsRequest(turn.content);
    if (!prior || (resolved.exam && prior.exam && prior.exam !== resolved.exam)) break;
    if (needsDispute && !priorDispute && prior.fields.includes("submit")) break;
    priorDispute ||= prior.fields.includes("dispute");
    resolved.exam ??= prior.exam;
    if (!resolved.fields.length && prior.fields.length) resolved.fields = prior.fields;
    resolved.round ??= prior.round;
  }
  if (needsDispute && !priorDispute) return null;
  if (request.round && !request.fields.length && !resolved.fields.some(field => field !== "deadline" && field !== "fee")) {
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
  const lookup = fields.includes("lookup");
  const update = fields.includes("update");
  const contactOnly = fields.includes("contact");
  const dispute = fields.includes("dispute") || contactOnly || fields.includes("documents");
  if (!exam) {
    return {
      status: "clarification", reason: "exam_review_scope_required", webStatus: "not_needed",
      content: "Bạn hỏi bài thi kết thúc học phần, VSTEP hay kỳ thi/khảo sát tốt nghiệp? Nếu là VSTEP hoặc tốt nghiệp, cho mình ngày thi hoặc đợt để tra đúng thông báo.",
      citations: [], retrieval: [],
    };
  }
  if (exam === "course" && today >= "2024-11-06" && (!round || round.month >= "2024-11")) {
    if (dispute) {
      const answer = cite(creditRegulation, "Quyết định 300/QĐ-ĐHDT · Khiếu nại và sửa điểm",
        "Điều 26 khoản 3 · Điểm công bố khác điểm trong tài khoản", "làm đơn gửi về Ban Đào tạo",
        "Đào tạo đại học chính quy theo tín chỉ. Áp dụng khi điểm đã công bố khác điểm nhập trên hệ thống.", [
          "Nếu kết quả xem lại bài thi xác nhận có điều chỉnh mà myDTU vẫn hiện điểm cũ, hãy **làm đơn gửi Ban Đào tạo** đề nghị kiểm tra theo Điều 26 khoản 3. [1]",
          `Bạn có thể liên hệ **${trainingEmail}** để hỏi kênh nộp đơn. [2]`,
          !contactOnly ? "Trong đơn, nên ghi **họ tên, MSSV, mã học phần, lớp, học kỳ và hai mức điểm cần đối chiếu**. Nên kèm **email phản hồi của Trung tâm Khảo thí** hoặc số đơn nếu có, và **ảnh chụp dòng điểm trên myDTU**. Khoản 3 yêu cầu làm đơn và chưa liệt kê tệp đính kèm bắt buộc. [1]" : "",
          !contactOnly ? "Nếu cần biên bản điều chỉnh do cộng điểm sai, giảng viên lập và Trung tâm Khảo thí xác nhận để chuyển Ban Đào tạo theo khoản 2. [1]" : "",
        ].filter(Boolean).join("\n\n"), contactOnly ? 31 : 30);
      answer.citations[0].pageEnd = 31;
      return addTrainingDirectory(answer, cite);
    }
    // Keep the existing form answer, including its support for a named course.
    if (submit && fields.length === 1) return null;
    const emailReply = (lookup || result) && today >= "2026-06-22" && (!round || round.month >= "2026-06");
    const showGradeMenu = lookup || update;
    const menuRef = emailReply ? 3 : 2;
    const answer = cite(creditRegulation, "Quyết định 300/QĐ-ĐHDT về đào tạo tín chỉ chính quy", "Điều 26 khoản 2 · Khiếu nại và sửa điểm",
      update ? "nộp về Ban Đào tạo để điều chỉnh và lưu trữ" : "Trong vòng 7 ngày kể từ ngày công bố điểm tổng kết học phần",
      "Quyết định 300 ngày 06/11/2024, áp dụng trong phạm vi quy định đào tạo đại học chính quy theo tín chỉ.",
      [
        "Đối với **bài thi kết thúc học phần**, Quyết định 300 quy định thủ tục **xin xem lại bài thi**.",
        deadline || submit ? "Nộp đơn tại **Trung tâm Khảo thí** trong vòng **7 ngày kể từ ngày công bố điểm tổng kết học phần** để trung tâm bố trí giảng viên kiểm tra lại. [1]" : "",
        fee ? "Điều 26 **không nêu mức lệ phí** xem lại bài thi học phần. Bạn có thể hỏi trực tiếp Trung tâm Khảo thí về khoản thu áp dụng cho học phần của mình. [1]" : "",
        result ? "Điều 26 **không nêu thời gian trả kết quả** xem lại bài thi. Hạn 7 ngày là thời hạn nộp đơn kể từ khi công bố điểm tổng kết. [1]" : "",
        emailReply ? "Trung tâm Khảo thí **phản hồi kết quả của đơn qua email bạn ghi ở cột 6 của Sổ tiếp nhận**. Kiểm tra hộp thư đến và thư rác. Nếu chưa nhận được, hỏi Trung tâm Khảo thí kèm số đơn. [2]" : "",
        update ? "Khi phát hiện cộng điểm sai, giảng viên lập biên bản, Trung tâm Khảo thí xác nhận rồi chuyển **Ban Đào tạo để điều chỉnh điểm**. Điều 26 không nêu ngày điểm điều chỉnh hiển thị trên myDTU. [1]" : "",
        showGradeMenu ? `Để đối chiếu điểm học phần, đăng nhập [myDTU](https://mydtu.duytan.edu.vn/) và vào **Học tập → Bảng điểm**. [${menuRef}]` : "",
        lookup && !emailReply ? "Bạn có thể hỏi Trung tâm Khảo thí về tình trạng đơn của học phần. [1]" : "",
      ].filter(Boolean).join("\n\n"), 30);
    answer.citations[0].pageEnd = 31;
    if (emailReply) addReference(answer, cite(courseReviewGuide, "Trung tâm Khảo thí DTU · Hướng dẫn đơn xem lại bài thi KTHP",
      "Bước 1 · Sổ tiếp nhận", "Kết quả của đơn sẽ được phản hồi qua email (cột 6)", "Hướng dẫn công bố ngày 22/06/2026.", ""));
    if (showGradeMenu) addReference(answer, cite(mydtuGradeGuide, "Sổ tay sinh viên DTU · Sử dụng myDTU",
      "Học tập · Bảng điểm", "Học tập → Bảng điểm", "Hướng dẫn xem điểm học phần trên myDTU.", "", 5));
    return { ...answer, status: fee || result || (lookup && !emailReply) ? "partial" : "answered" };
  }
  if (exam === "vstep") {
    const september = round?.month === "2026-09" && round.day === "05";
    const november = round?.month === "2026-11" && round.day === "12";
    if (dispute) {
      const certificateNotice = september && today >= "2026-10-24";
      const answer = cite(vstepLookup, "LTC DTU · Tra cứu kết quả VSTEP",
        "Kết quả thi và liên hệ Trung tâm LTC", ltcEmail,
        "Cổng DTU tra cứu điểm VSTEP bằng mã hồ sơ/số báo danh.", [
          certificateNotice ? "**VSTEP đợt 05/09/2026.**" : "**Đối với VSTEP tại DTU.**",
          `Nếu điểm trên cổng LTC vẫn khác kết quả phúc khảo, liên hệ **${ltcEmail}**. Nên ghi ngày thi, mã hồ sơ hoặc số báo danh, kỹ năng cần đối chiếu và kèm thông báo kết quả phúc khảo nếu có. [1]`,
          certificateNotice ? "Nếu bạn cần công nhận VSTEP để xét tốt nghiệp, hãy **nộp chứng chỉ về khoa**. Thông báo đúng đợt ghi LTC không chuyển điểm thi về Ban Đào tạo. Hỏi khoa cách nộp và có cần bản sao hay bản gốc, vì thông báo này chưa quy định loại bản nộp cho khoa. [2]" : "",
        ].filter(Boolean).join("\n\n"));
      if (certificateNotice) addReference(answer, cite(vstepSeptemberCertificate, "LTC DTU · Nhận chứng chỉ VSTEP ngày thi 05/09/2026",
        "Sinh viên DTU nộp chứng chỉ về khoa", "nộp chứng chỉ về khoa", "Thông báo đúng đợt VSTEP ngày 05/09/2026.", ""));
      return answer;
    }
    if ((!september && !november) || today < (september ? "2026-09-08" : "2026-11-16")) return null;
    const date = september ? "05/09/2026" : "12/11/2026";
    const end = september ? "2026-09-13" : "2026-11-19";
    const window = september ? "07h00 ngày 09/09/2026 đến 17h00 ngày 13/09/2026" : "13h00 ngày 16/11/2026 đến 17h00 ngày 19/11/2026";
    const certificateNotice = update && september && today >= "2026-10-24";
    const showLookup = lookup || (update && !certificateNotice);
    const answer = cite(september ? vstepSeptember : vstepNovember, `Thông báo phúc khảo VSTEP đợt thi ${date} – DTU`,
      "Thời gian, địa điểm và lệ phí phúc khảo", submit ? "Phòng 501, Tầng 5, Đại học Duy Tân, cơ sở 254 Nguyễn Văn Linh" : fee ? "Lệ phí phúc khảo: 400.000 VND/kỹ năng" : window,
      `Chỉ áp dụng cho kỳ thi VSTEP tại DTU ngày ${date}.`,
      [
        `**VSTEP đợt thi ${date} tại DTU**.`,
        submit ? `Điền [mẫu đơn phúc khảo VSTEP của LTC](${vstepForm}), ghi kỹ năng cần phúc khảo và nộp tại **phòng 501, tầng 5, cơ sở 254 Nguyễn Văn Linh, Đà Nẵng**. Thông báo cho phép đóng lệ phí bằng tiền mặt hoặc chuyển khoản. [1]` : "",
        deadline || submit ? `Nhận đơn từ **${window}**. [1]` : "",
        fee ? "Lệ phí phúc khảo là **400.000 đồng/kỹ năng**. [1]" : "",
        result ? `Thông báo của đúng đợt **không nêu ngày trả kết quả phúc khảo**. Bạn có thể tra điểm ở [trang tra cứu VSTEP của DTU](${vstepLookup}) hoặc hỏi LTC qua email trungtamkhaothi@dtu.edu.vn về tình trạng đơn. [1]` : "",
        showLookup ? `Vào [Tra cứu VSTEP của LTC](${vstepLookup}), chọn đúng kỳ thi, nhập **số báo danh hoặc mã hồ sơ** và **số CCCD hoặc hộ chiếu** trên trang đó để xem điểm đang hiển thị. Nếu cần xác nhận điểm đã phản ánh kết quả phúc khảo, hỏi LTC qua **trungtamkhaothi@dtu.edu.vn**. [2]` : "",
        certificateNotice ? `Thông báo nhận chứng chỉ của đúng đợt ghi **LTC không chuyển điểm thi về Ban Đào tạo**, nên bạn tra điểm VSTEP ở LTC thay vì chờ điểm tự hiện trên myDTU. Để được xét công nhận tốt nghiệp, sinh viên DTU **nộp chứng chỉ về khoa**. [${showLookup ? 3 : 2}]` : "",
        update && !certificateNotice ? "Thông báo của đợt này **không nêu việc cập nhật kết quả lên myDTU**. Bạn tra điểm ở hệ thống LTC của DTU. [1]" : "",
        today > end && (deadline || fee || submit) ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
    if (showLookup) addReference(answer, cite(vstepLookup, "LTC DTU · Tra cứu kết quả VSTEP",
      "Tra cứu kết quả thi", "Nhập mã hồ sơ/Số báo danh và số CCCD/Số hộ chiếu", "Cổng tra cứu điểm VSTEP tại DTU.", ""));
    if (certificateNotice) addReference(answer, cite(vstepSeptemberCertificate, "LTC DTU · Nhận chứng chỉ VSTEP ngày thi 05/09/2026",
      "Công nhận chứng chỉ của sinh viên DTU", "Sinh viên nộp chứng chỉ về khoa để xét công nhận tốt nghiệp.",
      "Thông báo của Trung tâm LTC dành riêng cho đợt thi VSTEP ngày 05/09/2026.", ""));
    return { ...answer, status: result || (update && !certificateNotice) ? "partial" : "answered" };
  }
  const examDays = exam === "graduation" ? ["12"] : exam === "it" ? ["05"] : ["05", "06"];
  if (round?.month === "2026-09" && (!round.day || examDays.includes(round.day)) && today >= "2026-09-18") {
    if (dispute) {
      return addTrainingDirectory(cite(graduationSeptember, "Thông báo 1560/TB-ĐHDT-HĐTN · Phúc khảo đợt 09/2026",
        "Mục 2 · Công bố kết quả", "Kết quả phúc khảo sẽ được thông báo trên Website Ban Đào tạo",
        "Thi học phần tốt nghiệp và khảo sát Ngoại ngữ, Tin học đợt tháng 09/2026.", [
          `Nếu kết quả phúc khảo đợt **09/2026** khác điểm trên myDTU, liên hệ **Ban Đào tạo** để đối chiếu. Kết quả của đợt được công bố trên website Ban Đào tạo. [1] Email liên hệ **${trainingEmail}**. [2]`,
          !contactOnly ? "Nên ghi họ tên, MSSV, ngày thi, mã học phần hoặc tên bài khảo sát và hai mức điểm đang lệch. Kèm **PDF hoặc đường dẫn kết quả phúc khảo đúng đợt** và **ảnh chụp dòng điểm trên myDTU** để Ban Đào tạo đối chiếu. Thông báo 1560 chưa liệt kê giấy tờ bắt buộc cho trường hợp điểm lệch sau công bố. [1]" : "",
        ].filter(Boolean).join("\n\n")), cite);
    }
    const hasPostedResults = (result || lookup || update) && today >= "2026-10-02";
    const resultId = exam === "graduation" ? 11791 : exam === "it" ? 11796 : round.day === "05" ? 11795 : 11794;
    const resultUrl = resultsPage(resultId);
    const resultRef = fee ? 3 : 2;
    const quote = result || lookup || update ? "Kết quả phúc khảo sẽ được thông báo trên Website Ban Đào tạo sau ngày 25/09/2026" :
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
        result || (lookup && !hasPostedResults) ? `PDF hẹn công bố kết quả **sau ngày 25/09/2026** tại [mục Tốt nghiệp của Ban Đào tạo](${graduationNotices}). [1]` : "",
        result && hasPostedResults ? `Ban Đào tạo đăng mục kết quả của đợt ngày **02/10/2026**, tức **9 ngày theo lịch** sau ngày chốt đơn 23/09. [${resultRef}]` : "",
        lookup && hasPostedResults ? `Ban Đào tạo đăng kết quả ngày **02/10/2026**. Vào [danh sách kết quả phúc khảo tháng 9/2026](${graduationSeptemberResults}), chọn đúng học phần/bài khảo sát rồi **mở tệp PDF** đính kèm. ${exam === "language" ? "Đối chiếu ngoại ngữ, ngày thi và số kỹ năng trên tiêu đề." : exam === "it" ? `[Mục kết quả khảo sát Tin học](${resultUrl}).` : `Ví dụ: [Nghiên cứu và Phát triển Dược phẩm](${resultUrl}) hoặc [Sử dụng Thuốc An toàn, Hợp lý](${resultsPage(11792)}).`} [${resultRef}]` : "",
        update ? `Thông báo 1560 xác nhận kênh công bố là [mục Tốt nghiệp của Ban Đào tạo](${graduationNotices}). Văn bản **không nêu việc tự cập nhật điểm lên myDTU**. Nếu điểm trong tài khoản khác kết quả công bố, hãy liên hệ Ban Đào tạo để đối chiếu. [1]` : "",
        update && !lookup && hasPostedResults ? `[Xem danh sách kết quả đúng đợt](${graduationSeptemberResults}). [${resultRef}]` : "",
        today > "2026-09-23" && (deadline || fee || submit) && !result && !lookup && !update ? "Thời hạn của đợt này đã kết thúc." : "",
      ].filter(Boolean).join("\n\n"));
    if (fee) {
      addReference(answer, cite(degreeFeeSchedule, "Quyết định 6295/QĐ-ĐHDT về lệ phí hệ đại học năm 2026",
        "Lệ phí phúc khảo", "Lệ phí phúc khảo: 150.000 VND", "Biểu phí hệ đại học năm 2026 của DTU.", "", 2));
    }
    if (hasPostedResults) {
      addReference(answer, cite(lookup && exam === "language" ? graduationSeptemberResults : resultUrl, "DTU · Điểm phúc khảo đợt tháng 9/2026",
        "Tốt nghiệp · Kết quả phúc khảo", "Điểm phúc khảo tháng 09/2026", "Danh sách hoặc mục kết quả của đợt tháng 9/2026.", ""));
    }
    return { ...answer, status: fee || update ? "partial" : "answered" };
  }
  // Sau lịch thi/chấm, để tra cứu thông báo tiếp nhận mới công bố theo đúng đợt.
  const decemberLookupFrom = exam === "graduation" ? "2026-12-17" : "2026-12-07";
  if (dispute) {
    if (exam === "course") return null;
    const december = round?.month === "2026-12" && (!round.day || examDays.includes(round.day)) &&
      today >= "2026-11-23" && today < decemberLookupFrom;
    const content = [
      december ? "Thông báo tổ chức thi đợt **12/2026** chưa nêu hồ sơ xử lý khi điểm phúc khảo khác myDTU. [1]" : "",
      `Nếu bạn đã có thông báo xác nhận điểm khác với điểm trên myDTU, hãy hỏi **Ban Đào tạo** qua **${trainingEmail}** để được đối chiếu. [${december ? 2 : 1}]`,
      !contactOnly ? "Nên chuẩn bị MSSV, ngày thi, tên bài thi, thông báo kết quả của đúng đợt và ảnh chụp dòng điểm đang hiển thị. Ban Đào tạo có thể hướng dẫn giấy tờ cần nộp cho từng đợt." : "",
    ].filter(Boolean).join("\n\n");
    if (december) {
      const answer = cite(graduationDecemberExam, "Thông báo 1933/TB-ĐHDT-ĐT · Tổ chức thi tốt nghiệp tháng 12/2026",
        "Tổ chức thi và khảo sát", "Tổ chức các học phần thi tốt nghiệp và khảo sát ngoại ngữ, tin học đợt tháng 12/2026",
        "Thông báo tổ chức thi tốt nghiệp tháng 12/2026.", content);
      answer.citations[0].pageEnd = 2;
      return { ...addTrainingDirectory(answer, cite), status: "partial" };
    }
    return trainingDirectoryAnswer(content, cite);
  }
  if (!round) return null;
  if (round.month === "2026-12" && (!round.day || examDays.includes(round.day)) && today >= "2026-08-26" && today < decemberLookupFrom) {
    const items = [
      deadline ? "hạn nộp đơn" : "",
      fee ? "mức lệ phí" : "",
      submit ? "nơi và cách nộp đơn" : "",
      result ? "ngày trả kết quả" : "",
      lookup ? "cách tra kết quả" : "",
      update ? "việc cập nhật điểm phúc khảo lên myDTU" : "",
    ].filter(Boolean).join(", ");
    const examNotice = (lookup || update) && today >= "2026-11-23";
    const answer = cite(examNotice ? graduationDecemberExam : graduationDecember,
      examNotice ? "Thông báo 1933/TB-ĐHDT-ĐT · Tổ chức thi tốt nghiệp tháng 12/2026" : "Thông báo 1411/TB-ĐHDT · Kế hoạch tốt nghiệp tháng 12/2026",
      "Tổ chức thi và khảo sát", examNotice ? "Tổ chức các học phần thi tốt nghiệp và khảo sát ngoại ngữ, tin học đợt tháng 12/2026" : "Kế hoạch tốt nghiệp trình độ đại học tháng 12 năm 2026",
      "Văn bản của đúng đợt tốt nghiệp tháng 12/2026 của Đại học Duy Tân.",
      `${examNotice ? "Thông báo tổ chức thi" : "Kế hoạch tốt nghiệp"} đợt **12/2026** chưa nêu ${items}${update ? "" : " phúc khảo"}. [1]\n\nBạn có thể theo dõi mục [Tốt nghiệp của Ban Đào tạo](${graduationNotices}) để xem thông báo của đúng đợt.`);
    answer.citations[0].pageEnd = examNotice ? 2 : 7;
    return { ...answer, status: "partial" };
  }
  return null;
}
