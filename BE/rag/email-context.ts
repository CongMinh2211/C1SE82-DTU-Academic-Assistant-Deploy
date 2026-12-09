// Mục đích file: Giữ các thông tin người dùng đã cung cấp khi soạn email, tránh tự điền dữ liệu chưa biết.
import { normalize } from "./parser";
import { questionCohorts, questionMajorCodes } from "./retrieve";
import type { Turn } from "./dialogue";
import { disputeContact, disputeDocuments, gradeMismatch, trainingEmail } from "./exam-review-terms";
import { extractActiveContext } from "./conversation-memory";
type EmailCase = {
  cohort?: string;
  major?: string;
  courseType?: string;
  situation?: string;
  programmeCode?: string;
  academicYear?: string;
  tuitionLateDays?: number;
};
export function knownEmailCase(question: string, history: Turn[]): EmailCase {
  const qNorm = normalize(question);
  // Nếu yêu cầu mẫu ẩn danh hoặc để trống, không mang dữ kiện cá nhân vào thư.
  if (
    /an danh|anonym|redact|mau trong|de trong tat ca|tu dien tat ca|khong dien thong tin/.test(
      qNorm,
    )
  )
    return {};
  // Chỉ lấy lượt hỏi trước khi yêu cầu hiện tại nhắc tới nội dung trước đó hoặc soạn tin từ tình huống đang trao đổi.
  const refersBack =
    /vua roi|truoc do|cau hoi truoc|noi dung tren|previous|above|earlier|that case/.test(
      qNorm,
    );
  const previous = history.findLast((t) => t.role === "user")?.content;
  const unrelatedNewDraft =
    /\b(?:xin (?:phep )?(?:vang|nghi)|gia han nop bai|lap ke hoach|ke hoach)\b/.test(qNorm) ||
    (previous ? /\b(?:lap ke hoach|on thi|study plan|revision)\b/.test(normalize(previous)) : false);
  const contextualMessage =
    !unrelatedNewDraft &&
    history.length > 0 &&
    /\b(?:soan|viet|draft|write)\b[\s\S]*\b(?:e-?mail|gmail|mail|thu|tin nhan|loi nhan|zalo|sms)\b/.test(qNorm);
  const inputs = refersBack && previous
    ? [previous, question]
    : contextualMessage
      ? [...history.filter((t) => t.role === "user").slice(-6).map((t) => t.content), question]
      : [question];
  const detail: EmailCase = {};
  // Trích khóa, mã ngành và năm học từ dữ liệu đã cung cấp; giá trị mơ hồ không tự chọn.
  for (const input of inputs) {
    const cohorts = questionCohorts(input);
    if (cohorts.length)
      detail.cohort = cohorts.length === 1 ? `K${cohorts[0]}` : undefined;
    const normalized = normalize(input),
      codes = questionMajorCodes(input);
    if (
      /\b(?:ma|code)\s*(?:chuyen nganh|chuong trinh)?\s*\d{3}/.test(
        normalized,
      ) &&
      codes.length
    )
      detail.programmeCode =
        codes.length === 1 ? codes[0].toUpperCase() : undefined;
    const year = input.match(/20\d{2}\s*[-–/]\s*20\d{2}/)?.[0];
    if (year) detail.academicYear = year.replace(/\s/g, "");
    if (/hoc phi|tuition/.test(normalized)) {
      const days =
        normalized.match(
          /(?:tre|cham|late|overdue)[^\d]{0,12}(\d{1,3})\s*(?:ngay|days?)/,
        )?.[1] || normalized.match(/(\d{1,3})\s*days?\s*(?:late|overdue)/)?.[1];
      if (days) detail.tuitionLateDays = Number(days);
    }
  }
  if (!unrelatedNewDraft && (contextualMessage || refersBack) && detail.tuitionLateDays === undefined) {
    const active = extractActiveContext(history, question);
    if (active.cohort && !detail.cohort) detail.cohort = active.cohort;
    if (active.major) detail.major = active.major;
    if (active.courseType) detail.courseType = active.courseType;
    if (active.situation && active.situation !== "học phí") detail.situation = active.situation;
  }
  return detail;
}
export function fillKnownEmailContext(
  reply: string,
  question: string,
  history: Turn[],
) {
  if (
    !/\b(?:soan|viet|draft|write)\b[\s\S]*\b(?:e-?mail|gmail|mail|thu|tin nhan|loi nhan|zalo|sms)\b/.test(
      normalize(question),
    )
  )
    return reply;
  const detail = knownEmailCase(question, history);
  let result = reply.replace(/\[([^\]\n]{1,80})\]/g, (whole, label: string) => {
    const key = normalize(label).trim();
    if (/^(?:khoa|cohort)(?: hoc| cua ban)?$/.test(key) && detail.cohort)
      return detail.cohort;
    if (/^(?:nam hoc|academic year)$/.test(key) && detail.academicYear)
      return detail.academicYear;
    if (
      /^(?:so ngay(?: tre)?|number of days)$/.test(key) &&
      detail.tuitionLateDays !== undefined
    )
      return String(detail.tuitionLateDays);
    if (
      /ma (?:chuyen )?nganh|ma chuong trinh|programme code/.test(key) &&
      detail.programmeCode
    )
      return detail.programmeCode;
    return whole;
  });
  const english = /^Dear\b/im.test(result),
    missing: string[] = [];
  if (detail.cohort && !result.includes(detail.cohort))
    missing.push(`${english ? "cohort" : "khóa"} ${detail.cohort}`);
  if (detail.programmeCode && !result.includes(detail.programmeCode))
    missing.push(
      `${english ? "programme code" : "mã chương trình"} ${detail.programmeCode}`,
    );
  if (
    detail.academicYear &&
    !normalize(result)
      .replace(/[–\s-]/g, "")
      .includes(detail.academicYear.replace(/[–\s-]/g, ""))
  )
    missing.push(
      `${english ? "academic year" : "năm học"} ${detail.academicYear}`,
    );
  if (
    detail.tuitionLateDays !== undefined &&
    !new RegExp(`\\b${detail.tuitionLateDays}\\b`).test(result)
  )
    missing.push(
      `${english ? "tuition payment delayed by" : "đóng học phí trễ"} ${detail.tuitionLateDays} ${english ? "days" : "ngày"}`,
    );
  if (missing.length) {
    const context = `${english ? "Case details provided" : "Thông tin trường hợp đã cung cấp"}: ${missing.join(", ")}.`;
    const greeting = /^((?:Kính gửi|Dear|To)[^\n]*)(\r?\n)/im;
    result = greeting.test(result)
      ? result.replace(greeting, `$1\n\n${context}\n`)
      : `${result}\n\n${context}`;
  }
  return result;
}

export function capstoneRegistrationDraft(question: string) {
  const match = question.trim().normalize("NFC").replace(/[.!?]+$/, "")
    .match(/^(?:soạn|soan|viết|viet)(?:\s+giúp\s+(?:mình|em|tôi))?\s+(?:email|mail|thư|thu)\s+(?:gửi\s+|gui\s+)?(thầy|thay|cô|co)(?:\s+([\p{L}]+(?:\s+[\p{L}]+){0,4}))?\s+xin\s+(?:đăng ký|dang ky|học|hoc|làm|lam)\s+(?:học\s+|hoc\s+|đồ án\s+|do an\s+)?(?:capstone|cap)\s*([12])$/iu);
  if (!match) return null;
  const course = `Capstone ${match[3]}`;
  const rawName = match[2];
  const name = rawName ? rawName[0].toUpperCase() + rawName.slice(1) : "[Tên giảng viên]";
  const title = normalize(match[1]) === "thay" ? "thầy" : "cô";
  return [
    `Tiêu đề: Xin hướng dẫn đăng ký học phần ${course}`,
    `Kính gửi ${title} ${name},`,
    `Em là [Họ và tên], mã sinh viên [Mã sinh viên], lớp [Lớp]. Em mong được đăng ký học phần ${course} vào [Học kỳ].`,
    `Em mong ${title} hướng dẫn em kiểm tra điều kiện, lịch đăng ký và cách nộp hồ sơ nếu cần ạ.`,
    `Em cảm ơn ${title}.\nTrân trọng,\n[Họ và tên]`,
  ].join("\n\n");
}

export function assignmentExtensionDraft(question: string) {
  const q = normalize(question).replace(/[!?.,]+/g, " ").replace(/\s+/g, " ").trim();
  if (!/^(?:soan|viet)(?: giup)?(?: minh| em| toi)? (?:mot )?email(?: ngan)? xin (?:giang vien |thay co )?gia han nop bai(?: tap)?$/.test(q)) return null;
  return [
    "Tiêu đề: Xin gia hạn nộp bài [Tên bài tập]",
    "Kính gửi [Tên giảng viên],",
    "Em là [Họ và tên], sinh viên lớp [Lớp học phần]. Em viết thư xin phép được gia hạn nộp bài [Tên bài tập] vì [Lý do].",
    "Nếu thầy cô đồng ý, em xin nộp bài trước [Ngày và giờ đề xuất]. Em cảm ơn thầy cô đã xem xét.",
    "Trân trọng,\n[Họ và tên]",
  ].join("\n\n");
}

// Mẫu thư chỉ hỏi quy trình và để người dùng điền thông tin cá nhân.
export function registrationInquiryDraft(question: string) {
  const q = normalize(question).replace(/[!?.,]+/g, " ").replace(/\s+/g, " ").trim();
  const request = q.match(/^(?:soan|viet)(?: giup)?(?: minh| em| toi)? (?:mot )?email(?: ngan)? hoi ban dao tao (?:ve )?(?:cach |thu tuc )?dang ky hoc phan(?: (hoc lai|hoc ghep))?(?: de trong ten ma sinh vien va thong tin lop)?$/);
  if (!request) return null;
  const mode = request[1] === "hoc lai" ? " học lại" : request[1] === "hoc ghep" ? " học ghép" : "";
  const topic = "đăng ký học phần" + mode;
  return [
    "Tiêu đề: Xin hướng dẫn " + topic,
    "Kính gửi Ban Đào tạo,",
    "Em là [Họ và tên], mã sinh viên [Mã sinh viên], lớp [Lớp]. Em muốn hỏi về cách " + topic + " cho học phần [Tên hoặc mã học phần].",
    "Em mong Ban Đào tạo hướng dẫn kênh đăng ký, thời hạn và giấy tờ cần chuẩn bị nếu có.",
    "Em cảm ơn quý Ban.\nTrân trọng,\n[Họ và tên]",
  ].join("\n\n");
}

const draftPrefix = /^(?:soạn|soan|viết|viet)(?:\s+(?:giúp|giup)(?:\s+(?:mình|minh|em|tôi|toi))?)?(?:\s+(?:một|mot))?\s+(?:e-?mail|gmail|mail|thư|thu)(?:\s+(?:ngắn|ngan))?(?=\s|$)/iu;
const requestPurpose = /^(?:(?:để|de)\s+)?(?:xin|hỏi|hoi|nhờ|nho|hẹn|hen|báo|bao|mời|moi|góp|gop|trao đổi|trao doi|cảm ơn|cam on|xác nhận|xac nhan)(?:\s|$)/iu;

type GradeEmail = {
  course?: string;
  displayed?: string;
  confirmed?: string;
  sentOn?: string;
  reference?: string;
  reminder?: boolean;
  invalidSentOn?: boolean;
};
const gradeValue = String.raw`(?:10(?:[.,]0{1,2})?|[0-9](?:[.,]\d{1,2})?|[a-df][+-]?)`;
const fieldConnector = String.raw`(?:\s+(?:sua(?: lai)?(?: thanh)?|doi thanh|thanh|sang|la|bang))?(?:\s*[:=]\s*|\s+)`;
const gradeEmailFields = ([
  ["course", "ma (?:mon(?: hoc)?|hp|hoc phan)", String.raw`[a-z]{2,8}(?:[ -][a-z]{2,8}){0,2}[ -]?\d{2,4}[a-z]?`],
  ["displayed", "(?:(?:diem )?my ?dtu(?: van)?(?: hien(?: thi)?)?|(?:diem )?(?:cu|hien tai)|diem (?:dang hien(?: thi)?|tren my ?dtu))", gradeValue],
  ["confirmed", "(?:(?:diem )?(?:moi|sau (?:pk|phuc khao|xem lai))|diem (?:da )?xac nhan|(?:(?:diem|kq|ket qua) )?(?:pk|phuc khao)|(?:kq|ket qua) xem lai)", gradeValue],
  ["sentOn", "(?:(?:ngay|ng) (?:da )?gui(?: (?:don|mail|email))?|(?:da )?gui (?:ngay|hom))", String.raw`\d{1,2}[/.-]\d{1,2}(?:[/.-]20\d{2})?`],
  ["reference", "(?:(?:so|ma) (?:don|tiep nhan)|sd)", String.raw`(?=[a-z0-9./-]*\d)[a-z0-9]+(?:[./-][a-z0-9]+)*`],
] as const).map(([field, label, value]) => ({
  field,
  pattern: new RegExp(`(?<![a-z0-9])${label}${fieldConnector}(${value})(?=$|[\\s;!?]|[.,](?!\\d))`, "g"),
}));

function gradeEmailDetails(question: string, fieldsOnly: boolean): GradeEmail | null {
  let rest = normalize(question).trim().replace(/^(?:(?:bs|bo sung|them(?: vao mail)?|sua(?: lai)?|doi|dinh chinh)\s+)+/, "");
  const details: GradeEmail = {};
  for (const { field, pattern } of gradeEmailFields) {
    rest = rest.replace(pattern, (_match, value: string) => {
      if (field === "sentOn") {
        const [day, month, year = 2000] = value.split(/[/.-]/).map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        details.invalidSentOn = date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day;
        if (details.invalidSentOn) return " ";
      }
      details[field] = value.toUpperCase();
      return " ";
    });
  }
  if (fieldsOnly && (!Object.keys(details).length || !/^[\s,;.?!]*$/.test(rest))) return null;
  return details;
}

function gradeReviewDraftRequest(question: string, prior: string[], previous: GradeEmail | null): GradeEmail | null {
  const text = question.trim().normalize("NFC");
  if (!draftPrefix.test(text)) return null;
  const key = normalize(text);
  const implicitReminder = previous && /^(?:nhac(?: lai)?|hoi lai)(?: (?:mail cu|truong hop tren|vu nay))?[?.! ]*$/.test(normalize(text.replace(draftPrefix, "").trim()));
  if ((!/\b(?:ban dao tao|bdt)\b/.test(key) && !implicitReminder) || /\bvstep\b/.test(key)) return null;
  const reviewedGrade = (text: string) => /\b(?:kq|ket qua|diem|my ?dtu)\b/.test(text) &&
    (gradeMismatch.test(text) || (/\b(?:pk|phuc khao|xem lai)\b/.test(text) && /\b(?:cap nhat|sua|doi chieu) diem\b/.test(text)));
  const aboutGrade = reviewedGrade(key);
  const reminder = /\b(?:nhac(?: lai)?|hoi lai|follow[ -]?up)\b/.test(key) ||
    /\b(?:da gui|gui roi)\b.*\bchua (?:duoc )?(?:phan hoi|rep|tra loi)\b/.test(key);
  const details = gradeEmailDetails(question, false) ?? {};
  if (reminder && !aboutGrade && /\b(?:hoc phi|bao luu|dang ky|ghi danh|chuyen nganh|lich thi|capstone)\b/.test(key)) return null;
  if (reminder && previous) {
    const changedCourse = details.course && previous.course &&
      details.course.replace(/[- ]/g, "") !== previous.course.replace(/[- ]/g, "");
    return { ...(changedCourse ? {} : previous), ...details, reminder: true };
  }
  if (aboutGrade) return { ...details, reminder };
  if (!reminder && !/\b(?:truong hop tren|noi dung tren|vu nay|vua roi|doan tren|viec tren)\b/.test(key) &&
      !/^(?:soan|viet) (?:e-?mail|gmail|mail|thu) (?:(?:gui|cho) )?(?:ban dao tao|bdt)[?.! ]*$/.test(key)) return null;
  for (let i = prior.length - 1; i >= 0; i--) {
    const text = normalize(prior[i]).replace(/[?.!]+$/u, "").trim();
    if (/\bvstep\b/.test(text) || draftPrefix.test(prior[i].trim())) break;
    if (reviewedGrade(text)) return { ...gradeEmailDetails(prior[i], false), ...details, reminder };
    if (!disputeContact.test(text) && !disputeDocuments.test(text)) break;
  }
  return null;
}

export function gradeReviewEmailDraft(question: string, history: Turn[]): string | null {
  if (!draftPrefix.test(question.trim().normalize("NFC")) && !gradeEmailDetails(question, true)) return null;
  const users = [...history.flatMap(turn => turn.role === "user" ? [turn.content] : []), question];
  let details: GradeEmail | null = null;
  for (let i = 0; i < users.length; i++) {
    const text = users[i];
    const draft = gradeReviewDraftRequest(text, users.slice(0, i), details);
    if (draft) details = draft;
    else if (details) {
      const edit = gradeEmailDetails(text, true);
      if (edit) Object.assign(details, edit);
      else details = null;
    }
  }
  if (!details) return null;
  const { course = "[Mã học phần]", displayed = "[Điểm hiện trên myDTU]", confirmed = "[Điểm đã xác nhận]",
    sentOn = "[Ngày gửi trước]", reference = "[Số đơn, nếu có]", reminder, invalidSentOn } = details;
  const subject = reminder ? "Nhắc phản hồi về việc đối chiếu điểm" : "Đề nghị đối chiếu điểm";
  const fields = [
    `- Mã học phần: ${course}`,
    `- Điểm đang hiển thị trên myDTU: ${displayed}`,
    `- Điểm được xác nhận sau khi xem lại: ${confirmed}`,
    ...(reminder ? [`- Số đơn: ${reference}`] : []),
  ].join("\n");
  return [
    `Người nhận: ${trainingEmail}`,
    `Tiêu đề: ${subject} học phần ${course} trên myDTU`,
    "Kính gửi Ban Đào tạo,",
    reminder
      ? `Em là [Họ và tên], MSSV [Mã sinh viên], lớp [Lớp]. Em đã gửi đề nghị đối chiếu điểm trên myDTU vào ngày ${sentOn} và hiện chưa nhận được phản hồi. Em xin phép nhắc lại thông tin để Quý Ban tiện tra cứu.`
      : "Em là [Họ và tên], MSSV [Mã sinh viên], lớp [Lớp]. Em đã nhận được thông báo kết quả xem lại điểm của học phần. Điểm được xác nhận khác với điểm đang hiển thị trên myDTU.",
    fields,
    reminder
      ? "Kính mong Quý Ban cho em biết đề nghị đã được tiếp nhận và đang ở bước xử lý nào. Nếu cần thêm giấy tờ, em xin bổ sung theo hướng dẫn."
      : "Em kính đề nghị Quý Ban kiểm tra giúp em. Nếu cần nộp đơn hoặc bổ sung minh chứng, mong Quý Ban hướng dẫn em cách nộp.",
    "Em cảm ơn Quý Ban.\nTrân trọng,\n[Họ và tên]",
    reminder
      ? "Nếu còn email đã gửi, bạn có thể dùng chức năng Trả lời để Ban Đào tạo dễ theo dõi nội dung cũ. Địa chỉ người nhận theo danh bạ DTU. [1]"
      : "Khi gửi, bạn có thể đính kèm thông báo kết quả và ảnh chụp dòng điểm trên myDTU. Địa chỉ người nhận theo danh bạ DTU. [1]",
    ...(reminder && invalidSentOn ? ["Ngày gửi vừa nhập chưa hợp lệ. Bạn có thể nhập lại theo dạng ngày/tháng/năm."] : []),
  ].join("\n\n");
}

function lecturerDraftRequest(question: string) {
  const text = question.normalize("NFC").trim().replace(/[?.!]+$/u, "").trim();
  if (!draftPrefix.test(text)) return null;
  const tail = text.replace(draftPrefix, "").trim();
  const delivery = /^(?:(?:gửi|gui|cho)\s+)?(thầy|thay|cô|co)\s+(.+)$/iu.exec(tail);
  if (!delivery) return null;
  const [, title, addressed] = delivery;
  const words = addressed.trim().split(/\s+/);
  const start = words.findIndex((_, i) => i > 0 &&
    (requestPurpose.test(words.slice(i).join(" ")) || /^(?:về|ve)$/iu.test(words[i])));
  const rawName = start < 0
    ? words.join(" ").replace(/\s+(?:sao|như thế nào|nhu the nao|ạ|nhé|nhe|với|voi)$/iu, "")
    : words.slice(0, start).join(" ");
  if (!/^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+){0,4}$/u.test(rawName)) return null;
  const name = rawName.replace(/(^| )\p{L}/gu, letter => letter.toLocaleUpperCase("vi"));
  return {
    salutation: `${normalize(title) === "thay" ? "thầy" : "cô"} ${name}`,
    purpose: start < 0 ? "" : words.slice(start).join(" "),
  };
}

type StudyDraft = {
  salutation?: string;
  course?: string;
  session?: string;
  assignment?: string;
  deadline?: string;
  reason?: string;
};
type StudyDraftKind = "absence" | "extension";

function studyDraftDetails(parts: string[]): StudyDraft | null {
  const details: StudyDraft = {};
  for (const part of parts) {
    const text = part.trim().replace(/[.!?]+$/u, "");
    const recipient = lecturerDraftRequest(`soạn email ${text}`);
    if (recipient && !recipient.purpose && /^(?:gửi|gui|cho)\s/iu.test(text)) {
      details.salutation = recipient.salutation;
      continue;
    }
    const match = /^(môn(?: học)?|mon(?: hoc)?|học phần|hoc phan|tiết|tiet|buổi|buoi|bài|bai|hạn mới|han moi|xin đến|xin den|vì|vi|lý do|ly do)[\s:]+(.+)$/iu.exec(text);
    if (!match) return null;
    const field = normalize(match[1]), value = match[2].trim();
    if (/^(?:mon|hoc phan)/.test(field)) details.course = value;
    if (/^(?:tiet|buoi)$/.test(field)) details.session = `${field === "tiet" ? "tiết" : "buổi"} ${value.replace(/\bngay\b/gi, "ngày")}`;
    if (field === "bai") details.assignment = value
      .replace(/^bao cao\b/i, "báo cáo")
      .replace(/\bcap\s*([12])\b/gi, "Capstone $1");
    if (/^(?:han moi|xin den)$/.test(field)) details.deadline = value.replace(/\bngay\b/gi, "ngày");
    if (/^(?:vi|ly do)$/.test(field)) details.reason = value
      .replace(/^viec (?:gd|gia dinh)$/i, "việc gia đình")
      .replace(/^may tinh bi hong$/i, "máy tính bị hỏng");
  }
  return details;
}

function studyDraftRequest(question: string) {
  const [heading, ...parts] = question.trim().normalize("NFC").split(/[,;\n]+/u);
  if (!draftPrefix.test(heading)) return null;
  const recipient = lecturerDraftRequest(heading);
  const purpose = normalize(recipient?.purpose || heading.replace(draftPrefix, ""))
    .replace(/[.!?]+$/u, "").trim();
  const kind: StudyDraftKind | null =
    /^(?:xin (?:phep )?)?nghi hoc(?: (?:1|mot) buoi)?$/.test(purpose) ? "absence" :
    /^(?:xin )?(?:giang vien |thay co )?(?:gh|gia han) nop bai(?: tap)?$/.test(purpose) ? "extension" : null;
  const details = studyDraftDetails(parts);
  return kind && details ? { kind, details: { salutation: recipient?.salutation, ...details } } : null;
}

function renderStudyDraft(kind: StudyDraftKind, details: StudyDraft) {
  const { salutation = "[Tên giảng viên]", course = "[Lớp hoặc học phần]" } = details;
  const title = salutation.startsWith("[") ? "thầy/cô" : salutation.split(" ", 1)[0];
  const reason = details.reason || "[Lý do]";
  const assignment = details.assignment || "[Tên bài tập]";
  const subject = kind === "absence" ? "Xin phép nghỉ học một buổi" : `Xin gia hạn nộp bài ${assignment}`;
  const body = kind === "absence"
    ? `Em xin phép nghỉ học ${details.session || "[Buổi học và ngày]"} môn ${course} vì ${reason}. Em sẽ chủ động xem lại nội dung buổi học và hoàn thành phần bài tập được giao.`
    : `Em viết thư xin gia hạn nộp ${details.assignment || `bài ${assignment}`} vì ${reason}. Nếu ${title} đồng ý, em xin nộp trước ${details.deadline || "[Ngày và giờ đề xuất]"}.`;
  return [
    `Tiêu đề: ${subject}`,
    `Kính gửi ${salutation},`,
    `Em là [Họ và tên], sinh viên lớp [Lớp]${kind === "extension" && details.course ? `, học môn ${course}` : ""}.`,
    body,
    `Em cảm ơn ${title}.\nTrân trọng,\n[Họ và tên]`,
  ].join("\n\n");
}

function studyDraftWithContext(question: string, history: Turn[]) {
  const direct = studyDraftRequest(question);
  if (direct) return renderStudyDraft(direct.kind, direct.details);

  const users = history.filter(turn => turn.role === "user");
  const anchor = users.findLastIndex(turn => draftPrefix.test(turn.content.trim().normalize("NFC")));
  if (anchor < 0) return null;
  const seed = studyDraftRequest(users[anchor].content);
  if (!seed) return null;
  const details = { ...seed.details };
  for (const text of [...users.slice(anchor + 1).map(turn => turn.content), question]) {
    const update = studyDraftDetails(text.trim().normalize("NFC").split(/[,;\n]+/u));
    if (!update) return null;
    Object.assign(details, update);
  }
  return renderStudyDraft(seed.kind, details);
}

export function academicEmailDraft(question: string, history: Turn[]) {
  const study = studyDraftWithContext(question, history);
  if (study) return study;
  const request = question.trim().normalize("NFC");
  const normalizedDraft = request.replace(draftPrefix, "soạn email");
  const existing = registrationInquiryDraft(normalizedDraft) ??
    assignmentExtensionDraft(normalizedDraft) ??
    capstoneRegistrationDraft(normalizedDraft);
  if (existing) return existing;

  let recipient = lecturerDraftRequest(request);
  const suppliedPurpose = request.replace(/^(?:mục đích|muc dich|nội dung|noi dung)\s+(?:là|la)\s+/iu, "");
  const looksLikeQuestion = /[?？]$|\b(?:bao nhieu|khi nao|o dau|the nao)\b/.test(normalize(suppliedPurpose));
  if (!recipient && requestPurpose.test(suppliedPurpose) &&
      (suppliedPurpose !== request || (!looksLikeQuestion && !/^xin (?:hỏi|hoi|chào|chao)(?:\s|$)/iu.test(request)))) {
    const previous = history.findLast(turn => turn.role === "user");
    const pending = previous && lecturerDraftRequest(previous.content);
    if (pending && !pending.purpose) recipient = { ...pending, purpose: suppliedPurpose };
  }
  if (!recipient) return null;

  const { salutation, purpose } = recipient;
  const recipientTitle = salutation.split(" ", 1)[0];
  const subject = purpose.replace(/^(?:để|de|về|ve)\s+/iu, "").replace(/[?.!]+$/u, "");
  const capstone = capstoneRegistrationDraft(`soạn email gửi ${salutation} ${subject}`);
  if (capstone) return capstone;
  if (/^xin gia han nop bai(?: tap)?$/.test(normalize(subject))) {
    const extension = assignmentExtensionDraft("soạn email xin gia hạn nộp bài");
    return extension?.replace("Kính gửi [Tên giảng viên]", `Kính gửi ${salutation}`)
      .replaceAll("thầy cô", recipientTitle) ?? null;
  }
  return [
    `Tiêu đề: ${subject ? subject[0].toLocaleUpperCase("vi") + subject.slice(1) : "[Chủ đề cần trao đổi]"}`,
    `Kính gửi ${salutation},`,
    "Em là [Họ và tên], sinh viên lớp [Lớp hoặc học phần].",
    subject
      ? `Em viết email để ${requestPurpose.test(subject) ? subject[0].toLocaleLowerCase("vi") + subject.slice(1) : "trao đổi về " + subject}. Em mong ${recipientTitle} xem xét và hướng dẫn thêm ạ.`
      : `Em viết email để trao đổi với ${recipientTitle} về [nội dung cụ thể]. Em mong ${recipientTitle} có thể hướng dẫn em về [điều em muốn hỏi hoặc đề nghị] ạ.`,
    `Em cảm ơn ${recipientTitle}.\nTrân trọng,\n[Họ và tên]`,
    ...(!subject ? ["Bạn có thể nhắn mục đích gửi thư để mình điền tiếp phần nội dung."] : []),
  ].join("\n\n");
}

export function editingDraft(question: string, history: Turn[]) {
  const previous = history.findLast(turn => turn.role === "assistant");
  if (!previous || previous.status !== "conversation" || previous.citations?.length ||
      !/^\s*(?:\*{0,2})?(?:Tiêu đề|Chủ đề|Subject|Kính gửi|Dear)(?=[:\s*]|$)/im.test(previous.content)) return false;
  const q = normalize(question);
  if (/\b(?:doi chu de|chuyen chu de|sang chu de|chu de khac|hoi chuyen khac|hoi viec khac|change topic|new topic)\b/.test(q)) return false;
  if (/\b(?:mydtu|my dtu|dang ky (?:mon|hoc phan)|lich thi|hoc phi|tot nghiep|canh bao hoc vu|lam sao|nhu the nao|o dau|bao nhieu)\b/.test(q) &&
      !/\b(?:e-?mail|mail|thu|tin nhan|zalo|ban nhap|doan van|email tren|thu tren)\b/.test(q)) return false;
  return /(?:^|[,.;])\s*(?:em |minh )?(?:sua|doi(?!\s+chu\s+de)|viet lai|rut gon|bo|them|ngan hon|ngan lai|gon lai|make it|change|shorten|remove|add)\b/.test(q);
}

// This template uses placeholders only. It can still be shown during a provider outage.
export function offlineWritingTemplate(question: string, history: Turn[] = []) {
  const key = normalize(question);
  if (!/\b(?:viet|soan|draft|write)\b[\s\S]*\b(?:e-?mail|gmail|thu|mail)\b/.test(key)) return;
  const english = /\b(?:draft|write)\b/.test(key);
  const pastTopic = /\b(?:vua nhac|vua roi|mon do|viec do|truoc do|previous|that course)\b/.test(key)
    ? history.findLast(turn => turn.role === "user" && turn.content.length <= 180 && !/https?:\/\/|[\r\n]/.test(turn.content))?.content.trim() : undefined;
  const openingOnly = /\b(?:mo dau|loi chao|opening|salutation)\b/.test(key);
  const opening = english
    ? "Dear [recipient],\n\nMy name is [name], and I am a student in [class or programme]. I am writing to ask about [topic]."
    : "Kính gửi [Tên thầy/cô hoặc đơn vị],\n\nEm là [họ tên], sinh viên lớp [tên lớp]. Em viết thư này mong được hướng dẫn về [nội dung cần hỏi].";
  if (pastTopic && !openingOnly && !english)
    return "Tiêu đề: Xin hướng dẫn về học phần\n\nKính gửi thầy/cô,\n\nEm muốn nhờ thầy/cô hướng dẫn về tình huống học phần này: “" +
      pastTopic + "”\n\nThầy/cô có thể cho em biết em nên thực hiện bước tiếp theo thế nào không ạ?\n\nEm cảm ơn thầy/cô.\nTrân trọng,\n[Họ tên]";
  if (openingOnly) return (english ? "You could open with\n\n" : "Bạn có thể mở đầu thư như sau\n\n") + opening;
  // Preserve the student's own request verbatim; the fallback has not understood it well enough to rewrite it.
  const supplied = question.trim().replace(/[\r\n]+/g, " ").slice(0, 500);
  return english ? `I couldn't complete the draft. Your request: “${supplied}”\n\nEmail template to complete\n\nSubject: [subject]\n\n` + opening +
    "\n\n[Briefly describe the situation and the specific help you need.]\n\nThank you for your time.\n[Name]" :
    `Mình chưa soạn được thư hoàn chỉnh. Yêu cầu bạn đã cung cấp: “${supplied}”\n\nMẫu thư cần điền thêm\n\nTiêu đề: [Nội dung]\n\n` + opening +
    "\n\n[Trình bày ngắn tình huống và câu hỏi cụ thể.]\n\nEm cảm ơn thầy/cô đã dành thời gian hỗ trợ.\nTrân trọng,\n[Họ tên]";
}

// In a provider outage, a compact draft can be reformatted without inventing or rewriting its details.
export function shortenMessageDraft(question: string, history: Turn[]) {
  const requested = normalize(question);
  const short = /\b(?:ngan lai|gon lai|rut gon|ngan hon|shorten|shorter|gon nhe|gon thoi)\b/.test(requested);
  if (!short || !/\b(?:zalo|(?:tin|loi) nhan|sms|chat message)\b/.test(requested)) return;
  const last = history.findLast(turn => turn.role === "assistant");
  if (!last || last.status !== "conversation" || last.citations?.length ||
      /^(?:Mình chưa soạn được thư hoàn chỉnh|I couldn't complete the draft)/i.test(last.content.trim()) ||
      !/^(?:\*{0,2})?(?:Tiêu đề|Subject|Kính gửi|Dear)\b/im.test(last.content)) return;
  const lines = last.content.split("\n").filter(line => !/^(?:\*{0,2})?(?:(?:Tiêu đề|Subject)(?:\*{0,2}):|(?:Trân trọng|Kind regards|Best regards|Sincerely)[,.]?\s*$|\[(?:Họ tên|Name)\]\s*$|Mẫu thư để bạn điền thông tin$|Suggested email template$)/i.test(line.trim()));
  const message = lines.join("\n").trim().replace(/\n{3,}/g, "\n\n");
  if (!message || message.split(/\s+/).length > 90) return;
  return message.replace(/^Kính gửi\s+([^,\n]+),?/i, "Em chào $1 ạ.");
}
