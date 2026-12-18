import type { Answer } from "./answer";
import { universityDate } from "./date";
import { expandAcademicShorthand } from "./academic-shorthand";
import { faqQuestionKey } from "./faq-answer";
import { findAcademicForm } from "../../FE/lib/academic-forms";
import { gradeRegulation, reviewedAcademicSources } from "./reviewed-academic-sources";
import { decemberGraduationLocales } from "./reviewed-locales";
import { chatOverview, previousAnswerIntent, type Turn } from "./dialogue";
import { examReviewTerms, trainingDirectoryAnswer } from "./exam-review-terms";
import { gradeReviewEmailDraft } from "./email-context";
import { normalize } from "./parser";
import { timeChatStage } from "./chat-timing";
import capstoneDefenseRows from "./capstone-defense-cmu-2026-12.json";
import courseSources from "./reviewed-course-sources.json";

function courseReference(source: Pick<typeof courseSources.software1, "url" | "title" | "section" | "quote" | "scope">): [string, string, string, string, string] {
  return [source.url, source.title, source.section, source.quote, source.scope];
}

const academicFormsBase = "https://files01.duytan.edu.vn/svruploads/is-duytan/";
const tuitionNoticeUrl = academicFormsBase + "639202195162387320-tbnophocphihki20262027.pdf";
const graduationUrl = "https://files01.duytan.edu.vn/svruploads/set-duytan/639235058923923299-khtn122026.pdf";
const graduationOfficeUrl = "https://pdaotao.duytan.edu.vn/uploads/Mark/KE%20HOACH%20TOT%20NGHIEP%20THANG%2012-2026_1.pdf";
const physicalEducationForm = "https://files01.duytan.edu.vn/svruploads/gdtcqp-duytan/639033748103443609-gdtc-hoan-thi-va-thi-ghep.pdf";
const capstoneDefenseNotice = "https://is.duytan.edu.vn/study-corner/thong-bao---lich-chinh-thuc-hoi-dong-bao-ve-do-an-capstone-1-2-thang-12202664t7v";
const capstoneDefensePdf = academicFormsBase + "639320603601296068-dshoidongcapstone1-2finalstudentfinal.pdf";
const registrationNotice = "https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf";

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

const defenseIntent = /\b(?:lich|bao ve|bao cao|hoi dong|phong nao|ca nao|buoi nao)\b/;
const capstoneTopic = /\bcapstone\b|\bcap\s*[12]\b|\bcap$/;
const defenseGroup = /\b(c[12](?:se|ne))[.\s-]*(\d{2,3})\b/g;
const shortDefenseGroup = /^(?:(?:nhom|ma nhom|con) )*c[12](?:se|ne) ?\d{2,3}$/;
const shortDefenseDetail = /^(?:con )?(?:cap(?:stone)?\s*[12]|o dau|phong nao|may gio|khi nao)$/;
const defenseHours: Readonly<Record<string, string>> = {
  Sáng: "07h30–11h00",
  Chiều: "13h30–17h00",
  Tối: "18h00–21h00",
};

export function reviewedCapstoneDefense(question: string, previousQuestion?: string | Turn[], today = universityDate()): Answer | null {
  const key = faqQuestionKey(question);
  const groups = [...new Set([...normalize(question).matchAll(defenseGroup)]
    .map((match) => `${match[1].toUpperCase()}.${match[2]}`))];
  const shortGroup = groups.length === 1 && shortDefenseGroup.test(key);
  const contextDetail = shortDefenseDetail.test(key);
  let prior = typeof previousQuestion === "string" ? faqQuestionKey(previousQuestion) : "";
  let priorGroup: string | undefined;
  if ((shortGroup || contextDetail) && Array.isArray(previousQuestion)) {
    for (const turn of [...previousQuestion].reverse()) {
      if (turn.role !== "user") continue;
      const previous = faqQuestionKey(turn.content);
      if (defenseIntent.test(previous) && capstoneTopic.test(previous)) {
        prior = previous;
        break;
      }
      const earlierGroup = [...normalize(turn.content).matchAll(defenseGroup)][0];
      if (earlierGroup && shortDefenseGroup.test(previous))
        priorGroup ??= `${earlierGroup[1].toUpperCase()}.${earlierGroup[2]}`;
      else if (!shortDefenseDetail.test(previous) && !previousAnswerIntent(turn.content)) break;
    }
  }
  const usePrior = (shortGroup || contextDetail) && defenseIntent.test(prior) && capstoneTopic.test(prior);
  const asksDefense = defenseIntent.test(key) && (capstoneTopic.test(key) || groups.length > 0);
  if (!asksDefense && !usePrior) return null;
  if (groups.length > 1 || /\b(?:soan|viet|dich|tom tat|nop (?:bai|tai lieu)|trang phuc|le phi|doi lich|hoan|chuyen ca)\b/.test(key)) return null;
  const reference = usePrior ? prior : key;
  const term = /\b(?:thang|dot) (?:thang )?(\d{1,2})(?: (20\d{2}))?\b/.exec(reference);
  if (today < "2026-12-05" || /\b20(?!26)\d{2}\b/.test(reference) || (term && term[1] !== "12")) return null;
  if (today > "2026-12-20" && !/\b12 2026\b/.test(reference)) return null;

  const levels = [...new Set([...key.matchAll(/\bcap(?:stone)?\s*([12])\b/g)].map((match) => match[1]))];
  const asksBoth = levels.length > 1 || /\bcap(?:stone)?\s*1 (?:va |and )?2\b/.test(key);
  const group = groups[0] ?? (usePrior && !levels.length ? priorGroup : undefined);
  const priorLevel = usePrior ? /\bcap(?:stone)?\s*([12])\b/.exec(prior)?.[1] : undefined;
  const level = group?.[1] ?? (asksBoth ? undefined : levels[0] ?? priorLevel);
  if (group && !asksBoth && levels[0] && levels[0] !== level) return null;
  const slot = group ? capstoneDefenseRows[group as keyof typeof capstoneDefenseRows] : undefined;
  if (group && !slot) return null;
  const firstPage = slot?.page ?? (level === "1" ? 4 : 1);
  const lastPage = slot?.page ?? (level === "2" ? 3 : 12);
  const scope = "Khoa Đào tạo Quốc tế DTU, chương trình chuẩn CMU, đợt bảo vệ tháng 12/2026.";
  const venue = "Tòa G, cơ sở 120 Hoàng Minh Thảo";
  const times = "Ca sáng 07h30–11h00, ca chiều 13h30–17h00, ca tối 18h00–21h00";
  const capstoneOne = "Công nghệ phần mềm và Hệ thống thông tin quản lý có lịch từ 14 đến 20/12/2026. An ninh mạng có các ca tối ngày 14 và 15/12/2026.";
  const capstoneTwo = "Công nghệ phần mềm và Hệ thống thông tin quản lý có lịch ngày 13 và 14/12/2026. Hai nhóm An ninh mạng có lịch tối 13/12/2026.";
  const overview = level === "1" ? capstoneOne : level === "2" ? capstoneTwo
    : `\n\n• **Capstone 1** · ${capstoneOne}\n• **Capstone 2** · ${capstoneTwo}`;
  const title = `Lịch bảo vệ Capstone ${level ?? "1 và 2"} chuẩn CMU`;
  const locationOnly = usePrior && /^(?:con )?(?:o dau|phong nao)$/.test(key);
  const timeOnly = usePrior && /^(?:con )?(?:may gio|khi nao)$/.test(key);
  const text = locationOnly
    ? slot
      ? `Nhóm **${group}** bảo vệ tại **phòng ${slot.room}**, Hội đồng ${slot.panel} [1], ${venue} [2].`
      : `Đợt bảo vệ Capstone tháng 12/2026 tổ chức tại **${venue}** [2]. Bạn có thể gửi mã nhóm để mình tra số phòng trong PDF [1].`
    : slot
      ? timeOnly
        ? `Nhóm **${group}** bảo vệ **buổi ${slot.session.toLowerCase()} ngày ${slot.day}** [1]. Khung giờ chung của buổi là ${defenseHours[slot.session]}. Khoa yêu cầu có mặt trước giờ bảo vệ ít nhất 30 phút [2].`
        : `Nhóm ${group} bảo vệ Capstone ${level} buổi ${slot.session.toLowerCase()} ngày ${slot.day}, Hội đồng ${slot.panel}, phòng ${slot.room} [1]. Địa điểm: ${venue}. Khung giờ chung của buổi ${slot.session.toLowerCase()} là ${defenseHours[slot.session]}. Khoa yêu cầu có mặt trước giờ bảo vệ ít nhất 30 phút [2].`
      : `**${title} đợt tháng 12/2026**. ${overview} [1]\n\nĐịa điểm: ${venue}. ${times} [2]. Bạn có thể gửi mã nhóm để mình tra ngày, ca và phòng cụ thể.`;
  const answer = fromOfficialSource(capstoneDefensePdf, `PDF ${title} – tháng 12/2026`,
    "Bảng lịch theo hội đồng và mã nhóm", slot ? `${group} · ${slot.day} · ${slot.room}` : title,
    scope, text, firstPage);
  answer.citations[0].pageEnd = lastPage;
  const notice = fromOfficialSource(capstoneDefenseNotice, "Thông báo lịch chính thức Hội đồng bảo vệ Capstone 1&2 – tháng 12/2026",
    "Mục 2, 3 và 6 · Địa điểm, khung giờ và chuẩn bị", "Tòa G – Cơ sở 120 Hoàng Minh Thảo (Hòa Khánh Nam).", scope, "");
  answer.citations.push({ ...notice.citations[0], id: "2" });
  return answer;
}

function hasOutstandingCourse(key: string) {
  if (/\b(?:khong (?:con )?|het )(?:no|rot) (?:mon|hoc phan)\b/.test(key)) return false;
  return /\b(?:(?:rot|truot|no) (?:(?:\d+|mot|hai|ba|bon|nam|may|vai|nhieu|mot so) )?(?:mon|hoc phan)|(?:mon|hoc phan) (?:no|khong dat|chua dat)|(?:chua|khong) (?:qua|dat) (?:mon|hoc phan))\b/.test(key);
}

function isRetakeQuestion(key: string) {
  const retake = hasOutstandingCourse(key) || /\bdiem f\b/.test(key) && /\b(?:hoc lai|dang ky|lam sao|lam gi)\b/.test(key);
  return retake && !/\b(?:hoc phi|le phi|bao nhieu|thang|hoc ky [1-3]|20\d{2}|tot nghiep|bao luu|phuc khao|tinh diem|quy doi|thoi hoc|canh bao)\b/.test(key);
}

function retakeRule(content: string) {
  return fromOfficialSource(gradeRegulation, "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    "Điều 12 khoản 7 · Đăng ký lại học phần chưa đạt", "Học lại môn bắt buộc bị F hoặc học phần tự chọn tương đương trong cùng nhóm.",
    "Áp dụng cho khóa và chương trình thuộc phạm vi Quyết định 3197.", content, 11);
}

// Apply published completion rules to a student's stated situation without predicting a decision.
export function reviewedGraduationProgress(question: string, history: Turn[]): Answer | null {
  const key = faqQuestionKey(question);
  const foreignLanguage = /\b(?:toeic|ielts|toefl|chuan (?:dau ra )?(?:ngoai ngu|tieng anh))\b/;
  const graduation = /\b(?:tot nghiep|nhan bang)\b/;
  const graduateCase = (text: string) => graduation.test(text) && (hasOutstandingCourse(text) || foreignLanguage.test(text))
    && !/\b(?:bao ve|thuc tap|khoa luan|do an|lich thi|thi tot nghiep)\b/.test(text);
  const courseBreakdown = /\b(?:mon|hoc phan) (?:bat buoc|tu chon)\b/;
  const electiveChange = /\b(?:doi|thay the|chuyen|hoc mon khac)\b/;
  const detail = /\bk\s*\d{2}\b/.test(key) || courseBreakdown.test(key);
  const prior = [...history].reverse().filter(turn => turn.role === "user").map(turn => faqQuestionKey(turn.content));
  const relevant: string[] = [];
  if (!graduateCase(key)) {
    if (!detail || /\b(?:hoc phi|lich thi|dang ky|phuc khao|bao luu)\b/.test(key)) return null;
    for (const previous of prior) {
      relevant.push(previous);
      if (graduateCase(previous)) break;
      if ((!courseBreakdown.test(previous) && !/\bk\s*\d{2}\b/.test(previous)) ||
          /\b(?:hoc phi|lich thi|dang ky|phuc khao|bao luu|soan|viet)\b/.test(previous)) return null;
    }
    if (!relevant.some(graduateCase)) return null;
  }
  const context = [key, ...relevant].join(" ");
  const noOutstanding = /\b(?:khong (?:con )?|het )no (?:mon|hoc phan)\b/;
  const courseState = [key, ...relevant].find(text => hasOutstandingCourse(text) || noOutstanding.test(text));
  const remaining = courseState !== undefined && hasOutstandingCourse(courseState);
  const languageState = [key, ...relevant].find(text => foreignLanguage.test(text));
  const missingLanguage = languageState && /\b(?:chua|thieu|khong co|khong dat)\b/.test(languageState);
  const cohort = /\bk\s*(\d{2})\b/.exec(context)?.[1];
  const programme = /\b(cmu|psu|pnu|vjj)\b/.exec(context)?.[1]?.toUpperCase();
  const both = /\b(?:mon|hoc phan) bat buoc\b/.test(context) && /\b(?:mon|hoc phan) tu chon\b/.test(context);
  const electiveOnly = /\b(?:mon|hoc phan) tu chon\b/.test(key) && electiveChange.test(key);
  const rules = "Với khóa áp dụng Quy định 3197, DTU xét công nhận tốt nghiệp khi sinh viên tích lũy đủ học phần và tín chỉ, đồng thời đáp ứng chuẩn đầu ra của ngành [1].";
  const course = electiveOnly
    ? "Bạn có thể học một môn tự chọn tương đương trong cùng nhóm nếu chương trình cho phép. Việc đăng ký môn mới chưa tự động bù tín chỉ. Bạn cần hoàn thành môn thay thế và được ghi nhận trong chương trình [1][2]."
    : both
    ? "Với các môn bạn đang nợ, môn bắt buộc bị F phải học lại đúng môn. Môn tự chọn bị F có thể học lại hoặc đổi sang môn tương đương cùng nhóm [2]."
    : "Nếu các môn đang nợ làm bạn thiếu học phần hoặc tín chỉ theo chương trình, phần điều kiện này vẫn chưa hoàn thành [1]. Với môn bị F, cách xử lý phụ thuộc vào việc môn đó là bắt buộc hay tự chọn [2].";
  const english = !electiveOnly && languageState
    ? missingLanguage && /\btoeic\b/.test(languageState)
      ? "Bạn có thể đối chiếu hình thức chứng minh chuẩn ngoại ngữ khác ngoài TOEIC theo quy định của đúng ngành và khóa [1]."
      : "Tình trạng đạt chuẩn ngoại ngữ cần được đối chiếu theo quy định của đúng ngành và khóa [1]."
    : "";
  const appliesTo = [cohort && "K" + cohort, programme].filter(Boolean).join(" ");
  const deadline = electiveOnly ? "" : appliesTo
    ? "Với " + appliesTo + ", để biết có kịp đợt xét hay không, cần đối chiếu ngày chốt điểm và chuẩn đầu ra của chuyên ngành với kế hoạch của đúng đợt."
    : "Để kiểm tra có kịp đợt xét bạn hỏi hay không, bạn cho mình tên ngành và khóa nhé.";
  const answer = fromOfficialSource(gradeRegulation, "Quy định 3197 về đào tạo theo tín chỉ – DTU",
    "Điều 31 khoản 1 · Điều kiện công nhận tốt nghiệp", "Tích lũy đủ học phần, số tín chỉ theo yêu cầu của CTĐT;",
    "Áp dụng cho khóa và chương trình thuộc phạm vi Quy định 3197.", [rules, remaining && course, english, deadline].filter(Boolean).join("\n\n"), 27);
  if (remaining) answer.citations.push({ ...retakeRule("").citations[0], id: "2" });
  return { ...answer, status: "insufficient", reason: "graduation_progress_rules",
    diagnostic: { kind: "partial", missing: "Chương trình đào tạo của chuyên ngành và kế hoạch của đợt xét." } };
}

function retakeFacet(key: string) {
  if (/^(?:vay |con |neu |a nham )?(?:la )?(?:mon |hoc phan )?(?:tu chon|bat buoc)(?: thi (?:sao|lam sao)| thi the nao| thi hoc lai a)?(?: a| nha| nhe| do)?$/.test(key))
    return key.includes("tu chon") ? "elective" : "required";
  if (/^(?:vay |con )?(?:dk|dang ky)(?: (?:hoc lai|tra no|mon do))? (?:o dau|nhu the nao|sao|ntn)$/.test(key))
    return "register";
  return null;
}

export function reviewedRetake(question: string, history: Turn[] = [], today = universityDate()): Answer | null {
  const key = faqQuestionKey(question);
  const direct = isRetakeQuestion(key);
  const style = previousAnswerIntent(question);
  const facet = retakeFacet(key);
  if (!direct && !facet && !style) return null;
  let priorFacet: ReturnType<typeof retakeFacet> = null;
  if (!direct) {
    let anchored = false;
    for (const turn of [...history].reverse()) {
      if (turn.role !== "user" || previousAnswerIntent(turn.content) || chatOverview(turn.content)) continue;
      const previous = faqQuestionKey(turn.content);
      if (isRetakeQuestion(previous)) {
        anchored = true;
        break;
      }
      const detail = retakeFacet(previous);
      if (!detail) break;
      priorFacet ??= detail;
    }
    if (!anchored) return null;
  }

  const type = key.includes("tu chon") !== key.includes("bat buoc")
    ? key.includes("tu chon") ? "elective" : "required"
    : null;
  const kind = facet ?? priorFacet ?? (direct ? type : null);
  const common = "Hướng dẫn này áp dụng cho các khóa thuộc phạm vi **Điều 12 khoản 7 Quy định 3197** của DTU [1]";
  const required = "Với **môn bắt buộc**, bạn đăng ký học lại đúng môn ở một kỳ sau khi trường mở lớp [1].";
  const elective = "Với **môn tự chọn**, bạn có thể học lại môn đó hoặc chọn môn tương đương **trong cùng nhóm tự chọn** theo chương trình của bạn [1].";
  const steps = "Xem mã môn và nhóm học phần trong chương trình đào tạo, rồi vào **myDTU** tra lớp trong đợt đăng ký của khóa mình";
  const addNotice = today >= "2026-07-13" && today <= "2026-12-27";
  const practical = `${steps}${addNotice ? " [2]" : ""}. Nếu chưa thấy lớp phù hợp, hỏi Khoa hoặc Ban Đào tạo trước khi chọn môn thay thế.`;
  const excerpt = style === "example"
    ? kind === "elective"
      ? "Ví dụ minh họa. Bạn rớt môn tự chọn A. Nếu chương trình của bạn xếp môn B là môn tương đương trong cùng nhóm, bạn có thể kiểm tra lớp B để đăng ký thay thế, hoặc đăng ký lại A [1]."
      : "Ví dụ minh họa. Nếu môn A là bắt buộc và bạn bị điểm F, khi DTU mở lớp A ở kỳ sau, bạn đăng ký lại A. Nếu A là môn tự chọn, hãy kiểm tra xem chương trình có môn tương đương cùng nhóm để đăng ký thay hay không [1]."
    : kind === "elective" ? `${elective}\n\n${common}. ${practical}`
    : kind === "required" ? `${required}\n\n${common}. ${practical}`
    : kind === "register" ? `Bạn tra và đăng ký lớp học lại trên **myDTU** trong đợt theo khóa${addNotice ? " [2]" : ""}. ${practical}\n\n${common}. ${required} ${elective}`
    : style === "explanation"
      ? `Trước tiên, xem môn rớt thuộc nhóm nào trong chương trình của bạn. Với khóa áp dụng Quy định 3197, môn bắt buộc phải học lại đúng môn, còn môn tự chọn có thể dùng môn tương đương trong cùng nhóm [1].\n\n${practical}`
      : `Việc đầu tiên là kiểm tra môn bị điểm F là **bắt buộc hay tự chọn**. ${common}.\n\n• ${required}\n• ${elective}\n\n${practical}`;
  const answer = retakeRule(excerpt);
  if (direct && !kind && /\b(?:toi|em|minh|tui) (?:vua |da )?(?:rot|truot|no)\b/.test(key) && !/\b(?:bat buoc|tu chon)\b/.test(key)) {
    answer.content += "\n\nMôn bạn vừa rớt là môn bắt buộc hay tự chọn?";
  }
  if (style === "example") answer.content += " Áp dụng khi khóa của bạn thuộc phạm vi Quy định 3197.";
  if (answer.content.includes("[2]")) {
    const notice = fromOfficialSource(registrationNotice, "Thông báo đăng ký học phần HK I 2026–2027 – DTU",
      "Mục 2–4 và 7 · Học phần chưa đạt và đăng ký theo khóa", "Đăng ký học lại theo thời gian quy định tùy theo khóa.",
      "Học kỳ I năm học 2026–2027.", "", 1);
    answer.citations.push({ ...notice.citations[0], id: "2", pageEnd: 3 });
  }
  return answer;
}

export function reviewedGradeEmail(question: string, history: Turn[]): Answer | null {
  const draft = gradeReviewEmailDraft(question, history);
  if (!draft) return null;
  return {
    ...trainingDirectoryAnswer(draft, fromOfficialSource),
    status: "conversation", reason: "grade_review_email_draft", localizedContent: { vi: draft },
  };
}

function examReviewDetail(question: string) {
  const text = question.trim().replace(/[?.!]+$/u, "");
  const course = /^(?:môn|mon|học phần|hoc phan)\s+([\p{L}\p{M}\p{N} _-]{1,60}),\s*(.+)$/iu.exec(text);
  const key = faqQuestionKey(course?.[2] ?? text);
  if (/^nop (?:don )?o dau(?: va can ghi gi)?$/.test(key)) return { kind: "submit", course: course?.[1].trim() } as const;
  if (/^(?:co )?can ghi ma (?:hp|hoc phan)(?: (?:k|khong|ko))?$/.test(key)) return { kind: "code", course: course?.[1].trim() } as const;
  return null;
}

export function reviewedExamFollowUp(question: string, history: Turn[], today = universityDate()): Answer | null {
  const terms = examReviewTerms(question, history, today, fromOfficialSource);
  if (terms) return terms;
  const detail = examReviewDetail(question);
  if (!detail) return null;
  let priorCourse: string | undefined;
  for (const turn of history.slice().reverse()) {
    if (turn.role !== "user") continue;
    const prior = examReviewDetail(turn.content);
    if (prior) {
      priorCourse ??= prior.course;
      continue;
    }
    if (findAcademicForm(faqQuestionKey(turn.content))?.id !== "exam-review") return null;
    const answer = reviewedDtuAnswer(turn.content);
    if (answer?.status !== "answered") return null;
    const course = detail.course || priorCourse;
    const topic = course ? `Với môn ${course}, bạn` : "Bạn";
    const content = detail.kind === "code"
      ? `${topic} cần ghi **mã học phần** trên mẫu đề nghị xem xét lại bài thi kết thúc học phần. Hãy đối chiếu mã trên myDTU hoặc lịch thi trước khi điền. [1]`
      : `${topic} nộp **Đơn đề nghị xem xét lại bài thi kết thúc học phần** tại **Trung tâm Khảo thí DTU**. Điền thông tin sinh viên, tên và mã học phần, thông tin buổi thi, điểm thi và lý do muốn xem xét lại. [1]`;
    return { ...answer, content };
  }
  return null;
}

export function creditScopeAnswer(question: string, today = universityDate()): Answer | null {
  if (!/^(?:can )?bao nhieu tin chi$/.test(faqQuestionKey(question))) return null;
  const content = "Bạn muốn tra số tín chỉ **đăng ký trong một học kỳ**, **cần để tốt nghiệp** hay **của một môn cụ thể**? Nếu hỏi tốt nghiệp, cho mình tên ngành và khóa để tra đúng chương trình.";
  if (today < "2026-07-13") {
    return { status: "clarification", content, citations: [], retrieval: [], reason: "credit_scope_required", webStatus: "not_needed" };
  }
  const answer = fromOfficialSource(registrationNotice,
    "Thông báo đăng ký học phần học kỳ I năm học 2026–2027 – DTU",
    "Mục 5 · Quy định đăng ký", "Số tín chỉ đăng ký tối đa",
    "Giới hạn đăng ký học kỳ I năm học 2026–2027. Không tính 1 tín chỉ Giáo dục thể chất.",
    "**Nếu hỏi đăng ký học phần**, ví dụ học kỳ I năm học 2026–2027 có trần **19 tín chỉ** cho chương trình thường và **20 tín chỉ** cho chương trình Tiên tiến và Quốc tế. Cả hai mức đều chưa tính 1 tín chỉ Giáo dục thể chất [1].\n\n**Nếu hỏi tốt nghiệp**, tra tổng số tín chỉ trong chương trình của ngành và khóa. **Nếu hỏi một môn**, tra số tín chỉ trong đề cương hoặc khung chương trình.\n\nBạn muốn tra trường hợp nào? Nếu hỏi tốt nghiệp, cho mình tên ngành và khóa.", 2);
  return { ...answer, status: "clarification", reason: "credit_scope_required" };
}

type ReviewedStyle = boolean | "example" | "summary" | "simple";

const decemberNoticeTitle = "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026";
const decemberNoticeScope = "Đợt tháng 12/2026, trình độ đại học chính quy.";
const thesisTopic = /\b(?:kltn|datn|khoa luan|do an tot nghiep)\b/;
const decemberNotice = /^(?:(?:van |con )?(?:theo|trong) )?thong bao (?:so )?1411\b|^(?:van |con )?theo 1411\b/;
const decemberExamTopic = /\bthi (?:(?:cac )?hoc phan (?:thi )?)?(?:tot nghiep|tn)\b/;
const examScheduleQuestion = /\b(?:lich (?:thi|hoc)|bat dau hoc|ngay nao|ngay may|may (?:gio|h)|gio nao|luc nao|khi nao|bao gio|o dau|ca (?:nao|thi)|dia diem)\b/;
const graduationTeaching = /\b(?:lich hoc|giang day|bat dau hoc|thoi diem hoc|hoc (?:cac )?hoc phan)\b/;

// Các mốc đã đối chiếu với bản kế hoạch và phụ lục có chữ ký của DTU.
const decemberExamPlan = { day: "12/12/2026", start: "13h00" };
const decemberTeachingPlan = { firstDay: "2026-10-26", lastDay: "2026-12-05" };
// Kế hoạch Trường Du lịch, phụ lục lịch tốt nghiệp trang 17.
// https://files01.duytan.edu.vn/svruploads/dtu-hti-duytan/upload/files/639281910723930094-ke-hoach-thuc-tap-tot-nghiep-t12.2026-da-ky.pdf#page=17
const decemberTourismPlan = { firstDay: "2026-10-26", lastDay: "2026-12-05" };
const decemberExamSchedule = {
  url: "https://files01.duytan.edu.vn/svruploads/banctsv-duytan/639310474964172153-thong-bao-to-chuc-thi-cac-hoc-phan-thi-tot-nghiep-va-khao-sat-ngoai-ngu-tin-hoc-dot-thang-12.2026.pdf",
  day: "12/12/2026",
  times: ["13h00", "15h00"],
  campus: "120 Hoàng Minh Thảo",
};

export async function reviewedGraduationExamSchedule(question: string, previousQuestion?: string, today = universityDate()): Promise<Answer | null> {
  const key = faqQuestionKey(question);
  if (!examScheduleQuestion.test(key)) return null;
  const prior = faqQuestionKey(previousQuestion ?? "");
  const examFollowUp = /^(?:con |vay )?(?:thi o dau|ca thi (?:luc )?may (?:gio|h)|gio thi la may (?:gio|h))(?: (?:a|vay|nhe))?$/.test(key);
  const teachingFollowUp = /^(?:con |vay )?(?:xem )?lich hoc(?: cu the)?(?: xem)? o dau(?: (?:a|vay|nhe))?$/.test(key)
    && graduationTeaching.test(prior);
  const lookup = decemberExamTopic.test(key) ? key : (examFollowUp || teachingFollowUp) && decemberExamTopic.test(prior) ? prior : "";
  const teaching = graduationTeaching.test(key);
  if (!lookup || /\b(?:soan|viet|tom tat|dich|bao ve|capstone|hoan thi|thi lai|thi bu|kthp|khao sat|ma mon|phong thi|nganh|khoa|thac si|tien si|thpt|cham thi|phuc khao)\b/.test(key))
    return null;

  const sources = await timeChatStage("search", "reviewed_graduation_exam_notices", async () => {
    if (today < (teaching ? "2026-08-26" : "2026-11-23") || /\b20(?!26)\d{2}\b|\bthang (?!12\b)\d{1,2}\b|\b(?:thong bao|quyet dinh|quy dinh) (?:so )?(?!(?:1411|1933)\b)\d{2,5}\b/.test(lookup))
      return null;
    if (teaching && !decemberNotice.test(lookup) && /\bthong bao (?:so )?1933\b/.test(lookup)) return null;
    const explicit = decemberNotice.test(lookup) || /\b(?:12 2026|thong bao (?:so )?1933)\b/.test(lookup);
    if (!explicit && today > "2026-12-12") return null;
    return teaching
      ? { kind: "teaching" as const, plan: decemberTeachingPlan, confirmation: decemberTourismPlan }
      : { kind: "exam" as const, plan: decemberExamPlan, schedule: decemberExamSchedule };
  });
  if (!sources) return null;

  if (sources.kind === "teaching") {
    const { plan, confirmation } = sources;
    const aligned = await timeChatStage("verify", "graduation_teaching_window_crosscheck", async () =>
      plan.firstDay < plan.lastDay && plan.firstDay === confirmation.firstDay && plan.lastDay === confirmation.lastDay);
    if (!aligned) return null;
    const first = plan.firstDay.split("-").reverse().join("/");
    const last = plan.lastDay.split("-").reverse().join("/");
    const reply = teachingFollowUp
      ? `Bạn xem lịch học cụ thể trên MyDTU. Khung giảng dạy các học phần thi tốt nghiệp đợt tháng 12/2026 là ${first} đến ${last} [1].`
      : `Theo mục 1.1.c của Thông báo 1411, các học phần thi tốt nghiệp đợt tháng 12/2026 bắt đầu học ngày ${first}, giảng dạy đến ${last}. Xem lịch từng học phần trên MyDTU [1].`;
    const answer = fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 1.1.c · Thời gian giảng dạy học phần thi tốt nghiệp",
      `Thời gian tổ chức giảng dạy các học phần Thi tốt nghiệp từ ngày ${first} đến ngày ${last} theo lịch học trên hệ thống mydtu.`,
      decemberNoticeScope, reply, 2);
    return { ...answer, reason: "reviewed_graduation_teaching_schedule" };
  }

  const { plan, schedule } = sources;
  const aligned = await timeChatStage("verify", "graduation_exam_notice_crosscheck", async () =>
    plan.day === schedule.day && schedule.times.includes(plan.start));
  if (!aligned) return null;

  const answer = fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 1.1.c · Thi tốt nghiệp",
    `Thời gian tổ chức thi các học phần Thi tốt nghiệp: ${plan.start} ngày ${plan.day}.`, decemberNoticeScope,
    `Theo Thông báo 1411, mốc ghi trong kế hoạch là **${plan.start} ngày ${plan.day}** [1]. Lịch chi tiết ban hành sau đó, kèm Thông báo 1933, ghi **hai ca ${schedule.times.join(" và ")} ngày ${schedule.day}** tại **${schedule.campus}**. Bạn tra theo chuyên ngành và học phần trong bảng để chọn đúng ca của mình [2].`, 2);
  const detailed = fromOfficialSource(schedule.url, "Thông báo 1933/TB-ĐHDT-ĐT ngày 23/11/2026 – Lịch thi tốt nghiệp",
    "Phụ lục · Lịch thi các học phần thi tốt nghiệp", "LỊCH THI CÁC HỌC PHẦN THI TỐT NGHIỆP ĐỢT THÁNG 12/2026", decemberNoticeScope, "", 3);
  answer.citations.push({ ...detailed.citations[0], id: "2", pageEnd: 4 });
  return { ...answer, reason: "reviewed_graduation_exam_schedule" };
}

// Apply a single stated shortfall against the graduation criteria in the
// already cited notice. This does not look up a student's official result.
export function reviewedGraduationCriterion(question: string, priorNotice: string): Answer | null {
  const key = faqQuestionKey(question);
  if (!decemberNotice.test(faqQuestionKey(priorNotice)) ||
    /\b(?:dot|thang|20\d{2}|so sanh|thu tuc|ho so|lam sao|the nao|de lam gi|khi nao|bao gio|o dau|cach|phuc khao|bao ve|bat buoc|thay the|mien)\b/.test(key)) return null;
  const conduct = /\bren luyen (?:toan khoa )?(?:duoi|thap hon|chua dat) (?:muc )?trung binh\b/.test(key);
  const defenseCertificate = /\b(?:thieu|chua co|khong co) (?:chung chi )?(?:gdqp(?: an)?|giao duc quoc phong(?: an ninh)?)\b/.test(key);
  if (conduct === defenseCertificate || !/\b(?:thi sao|cong nhan tot nghiep|xet tot nghiep)\b/.test(key)) return null;
  const rule = conduct ? "điểm đánh giá rèn luyện toàn khóa phải từ Trung bình trở lên"
    : "sinh viên phải có chứng chỉ Giáo dục quốc phòng – an ninh";
  const quote = conduct ? "Có điểm đánh giá rèn luyện toàn khóa đạt từ Trung bình trở lên"
    : "Có Chứng chỉ giáo dục quốc phòng – an ninh";
  return fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 4 · Xét công nhận tốt nghiệp và cấp bằng",
    quote, decemberNoticeScope, `Nếu tình trạng bạn nêu vẫn còn tại thời điểm xét tốt nghiệp đợt **12/2026**, bạn **chưa đáp ứng điều kiện này**. Thông báo 1411 quy định ${rule} [1].`, 6);
}

export function reviewedThesisCase(question: string, previousQuestion?: string, today = universityDate()): Answer | null {
  if (today < "2026-08-26") return null;
  const key = faqQuestionKey(question);
  const prior = previousQuestion ? faqQuestionKey(previousQuestion) : "";
  const explicit = decemberNotice.test(key);
  const asksAboutGpa = /\b(?:chuyen nganh|nganh)(?: (?:cua )?(?:em|minh|toi))? cho chon\b/.test(key) && thesisTopic.test(key) && /\bthi\b/.test(key)
    && (/\b(?:dat|du|qua) moc gpa\b/.test(key) ||
      /\b(?:gpa|diem tich luy) [0-4](?: [0-9]{1,3})?(?: va khong no (?:mon|hoc phan))? thi sao$/.test(key));
  const followsDecemberNotice = decemberNotice.test(prior) && thesisTopic.test(prior)
    && (asksAboutGpa || /^(?:con|vay)(?: neu)?\b/.test(key)) && !/\b(?:thong bao|quyet dinh|quy dinh|dot|thang|20\d{2})\b/.test(key);
  if ((!explicit && !followsDecemberNotice) || /\b(?:cao dang|thac si|tien si|capstone|moi nhat|thay the)\b/.test(key)) return null;
  if (/\b20(?!26)\d{2}\b|\bthang (?!12\b)\d{1,2}\b|\b(?:thong bao|quyet dinh|quy dinh) (?:so )?(?!1411\b)\d{2,5}\b/.test(key))
    return null;

  if (thesisTopic.test(key) && /\bbao ve\b/.test(key)
      && /\b(?:khung thoi gian|bat dau va ket thuc|tu ngay nao den ngay nao)\b/.test(key)) {
    return fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 1.1.b · Kế hoạch KLTN/ĐATN",
      "Bảo vệ ĐATN từ 20/12/2026 đến 23/12/2026.", decemberNoticeScope,
      "Theo Thông báo 1411, mục KLTN/ĐATN ghi khung **bảo vệ ĐATN từ 20/12/2026 đến 23/12/2026** [1]. Thông báo không ghi riêng ngày bảo vệ KLTN trong mục này. Bạn đối chiếu lịch của Khoa để biết ngày bảo vệ cụ thể của mình.", 2);
  }

  const text = normalize(question);
  const gpaText = /\b(?:gpa|diem tich luy)\s*(?:la\s+|[=:]\s*)?([0-4](?:[,.]\d{1,3})?)(?!\d|[,.]\d)/.exec(text)?.[1];
  if (gpaText && asksAboutGpa && !/\b(?:so sanh|hay la|neu doi|tuong duong)\b/.test(key)) {
    const gpa = Number(gpaText.replace(",", "."));
    if (gpa > 4) return null;
    const value = gpa.toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    const result = gpa < 3.2 ? "**chưa đạt mốc GPA 3,20/4,00**" : "**đạt mốc GPA 3,20/4,00**";
    return fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 2 · Hình thức và số tín chỉ tốt nghiệp",
      "điểm trung bình chung tích lũy quá trình học tập đạt từ 3.2 trở lên (theo thang điểm 4)", decemberNoticeScope,
      `Với GPA **${value}/4,00**, bạn ${result} để chọn khóa luận hoặc đồ án trong diện chuyên ngành cho chọn giữa thi và KLTN/ĐATN. Đợt tháng 12/2026 còn yêu cầu không nợ học phần. Khoa có thể áp dụng ngưỡng cao hơn nếu được duyệt [1].`, 3);
  }

  if (!/\bxet vot\b/.test(key) || (!thesisTopic.test(key) && !followsDecemberNotice)) return null;
  const failingPrerequisite = /\b(?:(khong|k|ko) )?(?:co (?:diem )?|bi (?:diem )?)f (?:o |trong )?(?:mon|hoc phan) tien quyet\b/.exec(key);
  const total = Number(/\b(?:hoc |tong (?:cong )?(?:la )?)(\d{1,3}) tin chi\b/.exec(key)?.[1]);
  const incomplete = Number(/\bcon (\d{1,3}) tin chi(?: chua hoan thanh)?\b/.exec(key)?.[1]);
  if (!failingPrerequisite || failingPrerequisite[1] || /\b(?:chua chac|khong ro|chua biet|co the)\b/.test(key)) return null;
  const ratio = Number.isInteger(incomplete) && total > 0 && incomplete <= total
    ? `Còn ${incomplete}/${total} tín chỉ, tương đương ${(incomplete * 100 / total).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}% (mức tối đa là 5%). `
    : "";
  return fromOfficialSource(graduationUrl, decemberNoticeTitle, "Mục 1.2.2.b · Điều kiện xét vớt",
    "Không bị điểm F ở các học phần tiên quyết", decemberNoticeScope,
    `${ratio}Bạn **không đạt điều kiện xét vớt KLTN/ĐATN** vì có **điểm F ở học phần tiên quyết**. Thông báo 1411 yêu cầu đồng thời còn tối đa 5% tín chỉ chưa hoàn thành và không có điểm F ở học phần tiên quyết [1].`, 3);
}

function thesisEligibility(key: string, today: string, style: ReviewedStyle): Answer | null {
  const unscoped = key.replace(/\b(?:dot )?(?:thang )?12 2026\b/g, "");
  if (today < "2026-08-26" || today > "2027-01-08" ||
      !/\b(?:kltn|datn|khoa luan tot nghiep|do an tot nghiep)\b/.test(unscoped) ||
      !/\b(?:dieu kien|can gi)\b/.test(unscoped) ||
      /\b(?:bao ve|cong nhan|capstone|thang|20\d{2}|cao dang|thac si|tien si)\b/.test(unscoped)) return null;

  const content = style === "example"
    ? "**Ví dụ minh họa cho đợt tháng 12/2026.** Giả sử chuyên ngành cho chọn thi tốt nghiệp hoặc làm khóa luận/đồ án và sinh viên đã đáp ứng các điều kiện chung khác. [1]\n\n"
      + "- **GPA 3,10**, đã hoàn thành các môn: vượt mốc chung **2,00** nhưng chưa đạt **3,20** để chọn khóa luận/đồ án.\n"
      + "- **GPA 3,25**, đã hoàn thành các môn: đạt mốc **3,20**. Vẫn cần đối chiếu tiêu chí của Khoa nếu có mức cao hơn được duyệt.\n"
      + "- **Ví dụ xét vớt:** còn 6 tín chỉ trong tổng 120 tín chỉ thì vừa đúng **5%**. Nếu có điểm F ở môn tiên quyết, sinh viên vẫn không đạt điều kiện xét vớt. [1]"
    : style === "summary"
      ? "Tóm tắt điều kiện KLTN/ĐATN đợt **12/2026** [1]\n\n"
        + "- **Diện thường:** GPA từ **2,00**, hoàn thành học phần và đủ điều kiện chung.\n"
        + "- **Ngành cho chọn KLTN/ĐATN:** GPA từ **3,20**, không nợ học phần.\n"
        + "- **Xét vớt:** còn tối đa **5%** tín chỉ và không F môn tiên quyết. Học phí, kỷ luật và trách nhiệm hình sự vẫn được xét."
      : style === "simple"
        ? "Dễ hiểu nhất là kiểm tra chuyên ngành của mình trước. Với đợt **12/2026**, **2,00** là ngưỡng GPA chung để được xét tham gia diện thường. Nếu **chuyên ngành cho chọn** thi hoặc làm khóa luận/đồ án, bạn cần **3,20** và không nợ học phần mới đạt tiêu chí để chọn khóa luận/đồ án. [1]\n\n"
          + "**Ví dụ minh họa:** GPA **3,10** đã qua mốc **2,00**, nhưng vẫn dưới **3,20**. Còn nếu chưa hoàn thành một số môn, hỏi Khoa về diện xét vớt. Diện này yêu cầu phần tín chỉ chưa hoàn thành tối đa **5%**, không F môn tiên quyết và còn xét điều kiện chung. [1]"
      : style
        ? "Đợt **12/2026**, bạn kiểm tra theo thứ tự sau. [1]\n\n"
          + "1. **Bạn có đủ điều kiện chung để được xét tham gia không?** Diện thường cần GPA từ **2,00**, hoàn thành các học phần, không nợ học phí, không đang bị đình chỉ học tập và không bị truy cứu trách nhiệm hình sự.\n"
          + "2. **Chuyên ngành của bạn có cho chọn giữa thi và làm khóa luận/đồ án không?** Nếu có và bạn muốn chọn khóa luận/đồ án, kiểm tra thêm GPA từ **3,20** và không nợ học phần. Mức của Khoa có thể cao hơn nếu được duyệt. Hãy xem chương trình chuyên ngành để biết mình thuộc diện nào.\n"
          + "3. **Bạn còn môn chưa hoàn thành?** Khi xét vớt, cộng tín chỉ của các môn bị F hoặc chưa học rồi chia cho tổng tín chỉ chương trình. Tỷ lệ phải không quá **5%** và không được F môn tiên quyết. Điều kiện về học phí, kỷ luật và truy cứu trách nhiệm hình sự vẫn áp dụng. [1]"
        : "Theo kế hoạch đại học chính quy đợt tháng 12/2026, diện xét tham gia thông thường cần hoàn thành tất cả học phần, GPA tích lũy từ **2,00/4,00**, không nợ học phí, không đang bị đình chỉ học tập và không bị truy cứu trách nhiệm hình sự. [1]\n\n"
          + "Nếu chuyên ngành cho chọn giữa thi tốt nghiệp và làm khóa luận/đồ án, người chọn khóa luận hoặc đồ án cần GPA từ **3,20/4,00** và không nợ học phần. Khoa có thể đề xuất ngưỡng cao hơn để trường phê duyệt. [1]\n\n"
          + "Diện xét vớt cần đáp ứng điều kiện về học phí, kỷ luật, trách nhiệm hình sự, còn tối đa **5%** tín chỉ chưa hoàn thành và không có điểm F ở học phần tiên quyết. Đối chiếu hình thức tốt nghiệp và danh sách môn tiên quyết của chuyên ngành. [1]";
  const answer = fromOfficialSource(graduationUrl, decemberNoticeTitle,
    "Mục 1.2.2 và 2 · Điều kiện thực hiện ĐATN/KLTN", "điểm trung bình chung tích lũy quá trình học tập đạt từ 3.2 trở lên",
    "Đợt tháng 12/2026, trình độ đại học chính quy. Điều kiện cụ thể tùy hình thức tốt nghiệp của chuyên ngành.", content, 2);
  answer.citations[0].pageEnd = 3;
  return { ...answer, reason: style === "example" ? "reviewed_dtu_example" : style === "summary" ? "conversation_summary" :
    style ? "reviewed_dtu_explanation" : answer.reason };
}

export function reviewedDtuAnswer(question: string, today = universityDate(), style: ReviewedStyle = false): Answer | null {
  const key = faqQuestionKey(expandAcademicShorthand(question))
    .replace(/^(?:cho minh hoi|cho em hoi|minh muon hoi|em muon hoi|xin hoi) /, "")
    .replace(/(?: (?:voi|a|nhe|nhi|vay|ak))+$/, "");
  if (typeof style === "string") return thesisEligibility(key, today, style);
  const explain = style === true;
  const retake = reviewedRetake(question, [], today);
  if (retake) return retake;
  const sourceAnswer = reviewedAcademicSources(question, key, today, fromOfficialSource);
  if (sourceAnswer) return sourceAnswer;
  if (today >= "2026-07-13" && /\b(?:hki|hk i|hoc ky i|hoc ky 1)\b/.test(key)
      && /\b2026 2027\b/.test(key) && /\bdang ky toi da bao nhieu tin chi\b/.test(key)) {
    return fromOfficialSource(registrationNotice, "Thông báo đăng ký học phần học kỳ I năm học 2026–2027 – DTU",
      "Mục 5 · Quy định đăng ký", "Số tín chỉ đăng ký tối đa",
      "Học kỳ I năm học 2026–2027.",
      "Trong học kỳ I năm học 2026–2027, DTU quy định tối đa **19 tín chỉ** cho chương trình thường và **20 tín chỉ** cho chương trình Tiên tiến và Quốc tế. Cả hai mức đều chưa tính 1 tín chỉ Giáo dục thể chất [1].", 2);
  }
  if (/^(?:(?:ai la|cho biet) )?(?:giam doc|truong) (?:chuong trinh )?psu(?: (?:la ai|dtu|tai dtu))*$/.test(key)) {
    return fromOfficialSource(
      "https://is.duytan.edu.vn/international-school/2-luu-thi-thu-huong",
      "Hồ sơ Lưu Thị Thu Hương – Khoa Đào tạo Quốc tế DTU",
      "Chức vụ", "Trưởng chương trình Quản lý Kinh tế",
      "Chương trình Quản lý Kinh tế thuộc Khoa Đào tạo Quốc tế.",
      "Nếu bạn hỏi chương trình Quản lý Kinh tế Việt–Mỹ (PSU) tại Khoa Đào tạo Quốc tế DTU, trang của Khoa công bố cô Lưu Thị Thu Hương là **Trưởng chương trình Quản lý Kinh tế** [1]. Đây là chức danh ghi trên hồ sơ công khai.",
    );
  }
  if (/^(?:(?:danh sach|thong tin) )?(?:cac )?giang vien (?:cua )?khoa (?:dao tao )?quoc te(?: (?:dtu|gom (?:nhung )?ai|la nhung ai))*$/.test(key)) {
    return fromOfficialSource(
      "https://is.duytan.edu.vn/international-school",
      "Đội ngũ Khoa Đào tạo Quốc tế – Đại học Duy Tân", "Danh bạ đội ngũ",
      "Bảng liệt kê này có thể không gồm đầy đủ danh sách nhân viên và giảng viên của đơn vị",
      "Danh sách công khai của Khoa Đào tạo Quốc tế.",
      "Bạn có thể mở danh bạ đội ngũ Khoa Đào tạo Quốc tế để xem danh sách và hồ sơ từng giảng viên [1]. Trang có liệt kê Nguyễn Đức Mận, Trần Văn Đức, Lưu Thị Thu Hương và Hong Soon Goo. Danh sách công khai có thể chưa bao gồm toàn bộ giảng viên.",
    );
  }
  const form = findAcademicForm(key);
  if (form) {
    const page = form.id === "course" && !/\brut\b/.test(key) ? 5 : form.page;
    return fromOfficialSource(form.url, form.sourceTitle, form.title, form.quote, form.scope,
      `${form.instructions} [1]\n\n${form.scope}`, page);
  }
  if (/^(?:(?:mau|lam) )?don (?:xin |de nghi )?bao luu(?: ket qua hoc tap)?(?: (?:o dau|tai o dau))?$/.test(key)) {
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
      ...courseReference(courseSources.software1),
      "Trong chương trình Kỹ thuật Phần mềm chuẩn CMU tại DTU, Capstone 1 là đồ án nhóm 3 tín chỉ. Nhóm xây dựng một sản phẩm phần mềm hoặc hệ thống và báo cáo tiến độ qua các buổi trình bày và bài nộp.\n\nBốn phần cần chuẩn bị theo mô tả học phần\n1. Đề xuất đề tài và ý tưởng.\n2. Viết đặc tả yêu cầu phần mềm hoặc hệ thống.\n3. Thiết kế và xây dựng mô hình.\n4. Triển khai, trình bày sản phẩm hoặc dịch vụ của nhóm.",
    );
  }
  if (/^(?:(?:do an )?(?:tot nghiep )?capstone 2(?: la gi| gom gi| ntn| can gi| co bao nhieu tin chi| bao nhieu tin chi)?|dieu kien (?:hoc |lam )?(?:do an )?capstone 2|cmu se 451(?: la gi)?)$/.test(key)) {
    const answer = fromOfficialSource(
      ...courseReference(courseSources.software2),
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
  if ((/^(?:(?:hoc phan |do an )?capstone 2 (?:nganh |chuong trinh )?(?:he thong thong tin quan ly|htttql|mis)|cmu is 451)(?: la gi| co noi dung gi| can gi| bao nhieu tin chi)?$/.test(key)
    || (/\bcmu\s+is\s+451\b/.test(key) && !/\b(?:lich bao ve|hoi dong|phong|nhom)\b/.test(key)))) {
    return fromOfficialSource(
      ...courseReference(courseSources.informationSystems2),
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
  const thesis = thesisEligibility(key, today, explain);
  if (thesis) return thesis;
  if (today >= "2026-08-26" && today <= "2027-01-08" && /^(?:what are the )?(?:graduation requirements|requirements for graduation)(?: at dtu)?$/.test(key)) {
    return fromOfficialSource(graduationUrl, "DTU Graduation Plan · December 2026",
      "Section 4 · Graduation recognition", "Điểm trung bình chung tích lũy toàn khóa học đạt từ 2.00 trở lên.",
      "Undergraduate graduation round of December 2026.",
      "For DTU's **December 2026 undergraduate graduation round**, students must complete their programme modules, reach a cumulative GPA of at least **2.00/4.00**, and have a conduct rating of Average or higher. They must meet the physical education, national defence education, English and IT requirements and the rules on academic suspension and criminal proceedings. The applicable final graduation assessment and the thesis or project committee score must each reach at least **5.5**, where applicable. Complete the required student records, outstanding tuition and applicable defence fees [1]. Check the plan for your own graduation round.", 6);
  }
  if (today >= "2026-08-26" && today <= "2027-01-08"
      && /\bno hoc phi\b/.test(key) && /\b(?:xet tot nghiep|cong nhan tot nghiep|lam khoa luan|lam do an|bao ve)\b/.test(key)
      && !/\b(?:capstone|thang (?:[1-9]|10|11)|20(?!26)\d{2})\b/.test(key)) {
    return fromOfficialSource(
      graduationOfficeUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026",
      "Mục 5 · Một số lưu ý quan trọng", "Sinh viên phải nộp đầy đủ học phí còn nợ (nếu có)",
      "Đợt tốt nghiệp đại học tháng 12/2026.",
      "Đợt tháng 12/2026 yêu cầu sinh viên không nợ học phí khi xét tham gia khóa luận hoặc đồ án. Trước khi dự bảo vệ và xét công nhận tốt nghiệp, sinh viên phải thanh toán đủ học phí còn nợ, lệ phí bảo vệ nếu thuộc diện áp dụng và bổ sung hồ sơ theo yêu cầu [1]. Nếu bạn hỏi đợt khác, hãy đối chiếu kế hoạch của đợt đó.",
      7,
    );
  }
  if (today >= "2026-08-26" && today <= "2027-01-08"
      && /\bho so (?:xet |de nghi cong nhan )?tot nghiep\b/.test(key) && /\bthang 12\b/.test(key)
      && !/\b20(?!26)\d{2}\b/.test(key)) {
    return fromOfficialSource(
      graduationOfficeUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026",
      "Mục 5 · Hồ sơ xét công nhận tốt nghiệp",
      "Đối với sinh viên diện đề nghị công nhận tốt nghiệp phải nộp Đơn đề nghị công nhận tốt nghiệp",
      "Đợt tháng 12/2026, trình độ đại học chính quy.",
      "Nếu thuộc diện **đề nghị công nhận tốt nghiệp đợt tháng 12/2026**, nộp **Đơn đề nghị công nhận tốt nghiệp** tại Phòng Tổng hợp trường đào tạo trước **15/12/2026** [1]. Chứng chỉ dùng để xét chuẩn Ngoại ngữ, Tin học nếu có áp dụng hạn nộp riêng là 20/11/2026. Ban Đào tạo đối chiếu chứng chỉ GDQP–AN và Giáo dục thể chất với Trung tâm GDTC&QP theo thông báo. Bạn cũng cần bổ sung hồ sơ sinh viên theo yêu cầu của Phòng Công tác Sinh viên và hoàn thành các khoản còn nợ hoặc lệ phí áp dụng [1].",
      7,
    );
  }
  const generalGraduation = /^(?:sinh vien )?(?:can (?:thoa man )?nhung dieu kien gi de duoc xet (?:cong nhan )?tot nghiep|dieu kien (?:de (?:duoc )?)?(?:xet (?:va )?)?(?:cong nhan )?tot nghiep(?: (?:la gi|gom (?:nhung )?gi|can gi|can nhung gi|the nao|ntn))?|(?:xet )?tot nghiep can (?:nhung )?(?:gi|dieu kien gi))(?: (?:tai |o )?(?:dtu|dai hoc duy tan))?$/.test(key);
  const scopedGraduation = /^(?:dieu kien (?:de duoc )?tot nghiep) (?:cua k29|nam hoc 2026 2027)$/.test(key);
  const decemberGraduation = key === "dieu kien xet cong nhan tot nghiep dot thang 12 2026";
  if ((!generalGraduation && !scopedGraduation && !decemberGraduation) || today < "2026-08-26" || today > "2027-01-08") return null;
  const answer = fromOfficialSource(
    graduationUrl, "Thông báo 1411/TB-DHDT – Kế hoạch tốt nghiệp tháng 12/2026 (PDF)",
    "Mục 4–5 · Xét công nhận tốt nghiệp và hồ sơ, lệ phí",
    "Điểm trung bình chung tích lũy toàn khóa học đạt từ 2.00 trở lên.",
    "Thông báo 1411/TB-DHDT ngày 26/08/2026, đợt tháng 12/2026.",
    "Theo Thông báo 1411/TB-DHDT cho đợt xét tốt nghiệp tháng 12/2026, sinh viên cần đáp ứng các điều kiện sau [1].\n\n1. Hoàn thành các học phần trong chương trình đào tạo.\n2. Điểm trung bình tích lũy toàn khóa từ 2,00/4,00 và điểm rèn luyện toàn khóa từ mức Trung bình trở lên.\n3. Có chứng chỉ Giáo dục quốc phòng – an ninh và hoàn thành các học phần Giáo dục thể chất.\n4. Đạt chuẩn đầu ra Ngoại ngữ và Tin học.\n5. Đáp ứng điều kiện về truy cứu trách nhiệm hình sự và kỷ luật đình chỉ học tập tại thời điểm xét.\n6. Nộp đủ học phí còn nợ, lệ phí bảo vệ đồ án hoặc khóa luận nếu thuộc diện áp dụng, và bổ sung hồ sơ theo yêu cầu.\n7. Đạt từ 5,5 điểm ở các nội dung tốt nghiệp cuối khóa áp dụng cho mình và đạt điểm trung bình của hội đồng chấm đồ án hoặc khóa luận từ 5,5 nếu làm đồ án hoặc khóa luận.\n\nNếu bạn xét ở đợt khác, đối chiếu thông báo của đợt đó.",
    6,
  );
  answer.citations[0].pageEnd = 7;
  if (scopedGraduation) {
    answer.content += key.endsWith("k29")
      ? "\n\nĐây là tiêu chí cho sinh viên K29 thuộc diện xét đợt này. Số tín chỉ và các chuẩn chi tiết cần đối chiếu chương trình ngành của bạn."
      : "\n\nNăm học 2026–2027 có thể có nhiều đợt xét. Các mốc trên áp dụng riêng cho đợt tháng 12/2026.";
  } else {
    answer.localizedContent = decemberGraduationLocales(explain);
  }
  if (!explain) return answer;
  return {
    ...answer, reason: "reviewed_dtu_explanation",
    content: "Hiểu đơn giản, khi xét tốt nghiệp đợt tháng 12/2026, bạn có thể tự kiểm tra theo ba nhóm [1].\n\n• Kết quả học: hoàn thành các học phần, GPA tích lũy từ 2,00/4,00 và rèn luyện từ Trung bình. Các nội dung tốt nghiệp áp dụng cho bạn phải đạt từ 5,5 điểm. Nếu làm đồ án hoặc khóa luận, điểm trung bình của hội đồng cũng phải từ 5,5.\n• Chuẩn bắt buộc: có chứng chỉ Giáo dục quốc phòng – an ninh, hoàn thành Giáo dục thể chất và đạt chuẩn đầu ra Ngoại ngữ, Tin học.\n• Điều kiện khi xét: bổ sung hồ sơ, hoàn thành các khoản phải nộp, và đáp ứng yêu cầu về kỷ luật đình chỉ học tập hoặc truy cứu trách nhiệm hình sự.\n\nNếu xét đợt khác, hãy xem thông báo của đợt đó.",
  };
}
