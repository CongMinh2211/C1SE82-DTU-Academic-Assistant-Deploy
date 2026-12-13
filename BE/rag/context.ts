// Mục đích file: Theo dõi chủ đề, khóa và thông tin được người dùng nêu trong các lượt hỏi tiếp theo.
import { normalize } from "./parser";
import {
  questionCohorts,
  questionMajorCodes,
  tuitionQuestion,
} from "./retrieve";
import { chatOverview, previousAnswerIntent, type Turn } from "./dialogue";

// Tìm các cách nói thường dùng khi sinh viên muốn hỏi tiếp thay vì bắt đầu chủ đề mới.
const followsUp = (q: string) =>
  /\b(?:con|vay|giu nguyen|doi sang|quay lai|what about|same|instead)\b/.test(
    normalize(q),
  );
const year = (q: string) => q.match(/20\d{2}\s*[-–/]\s*20\d{2}/)?.[0];
const normalizedYear = (q: string) => year(q)?.replace(/\s/g, "").replace(/[–/]/g, "-");

const tuitionPayment = /\b(?:nop|dong|chuyen khoan) hoc phi\b|\bpay tuition\b/;
const managementSystems = /\bhe thong thong tin quan ly\b/;
const allMajors = /\b(?:tat ca (?:cac )?nganh|tung (?:chuyen )?nganh|moi (?:chuyen )?nganh)\b/;

export function reviewedCohortFollowUp(question: string, history: Turn[]) {
  if (!/^(?:khoa )?k\s*29[?.! ]*$/.test(normalize(question).trim())) return null;
  const previous = history.findLast(turn => turn.role === "user");
  if (!previous) return null;
  const q = normalize(previous.content);
  if (tuitionPayment.test(q) && normalizedYear(q) === "2026-2027")
    return "cần nộp học phí cho năm học 2026-2027";
  if (/^dieu kien (?:de duoc )?tot nghiep(?: nam hoc 2026\s*[-–/]\s*2027)?[?.! ]*$/.test(q))
    return "điều kiện tốt nghiệp của K29";
  return null;
}

export function tuitionCatalogueContext(question: string, history: Turn[], today: string) {
  const q = normalize(question).trim().replace(/[?.!]+$/, "");
  const previous = history.findLast(turn => turn.role === "user")?.content || "";
  const prior = normalize(previous);
  const cohortDetail = /^(?:khoa )?k\s*\d{2}(?: (?:cmu|moi nhat)){0,2}$/.test(q);
  const majorDetail = /^(?:nganh )?he thong thong tin quan ly(?: (?:chuan )?cmu)?$/.test(q);
  if (!cohortDetail && !majorDetail && !tuitionQuestion(question)) return null;
  if ((cohortDetail || majorDetail) && (!tuitionQuestion(previous) || tuitionPayment.test(prior))) return null;
  if (tuitionPayment.test(q) || /\b(?:web|website|internet|giam|mien|phat|tinh tong|dang ky|hoc bong|tot nghiep|le phi|han nop|bao luu)\b/.test(q))
    return null;

  const activePeriod = today >= "2026-08-21" && today < "2027-08-01" ? "2026-2027" : "";
  const all = allMajors.test(q) || (cohortDetail && allMajors.test(prior));
  const period = normalizedYear(q) || (cohortDetail || majorDetail || all ? normalizedYear(prior) : undefined) || activePeriod;
  if (period !== "2026-2027") return null;
  const latestWithScope = q.includes("moi nhat");
  if (latestWithScope && !activePeriod) return null;
  const cohorts = questionCohorts(q);
  const carriedCohort = questionCohorts(prior);
  const cohort = cohorts.length === 1 ? cohorts[0] : (majorDetail || all) && carriedCohort.length === 1 ? carriedCohort[0] : undefined;
  if (cohorts.length > 1) return null;

  const prefix = "Học phí";
  const forYear = `năm học ${period}`;
  if (majorDetail || (managementSystems.test(q) && /^(?:muc )?hoc phi (?:cua )?k\s*\d{2} (?:nganh )?(?:(?:chuan )?cmu )?he thong thong tin quan ly(?: (?:chuan )?cmu)?(?: nam hoc 2026[-–/]2027)?(?: bao nhieu)?$/.test(q))) {
    return { exact: `${prefix} ${cohort ? `K${cohort}` : "K27, K28, K29, K30 và K31"} mã 410(CMU) ${forYear}` };
  }
  if (cohort === "29" && !all && /\bcmu\b/.test(q)
      && (cohortDetail || /^(?:muc )?hoc phi (?:cua )?k29 (?:chuong trinh |chuan )?cmu(?: moi nhat)?(?: nam hoc 2026[-–/]2027)?$/.test(q))) {
    return { exact: `${prefix} K29 mã 102(CMU), 116(CMU) và 410(CMU) ${forYear}` };
  }
  if (all || cohortDetail || /^(?:muc )?hoc phi (?:cua )?(?:khoa )?k\s*\d{2}(?: (?:nam hoc )?2026\s*[-–/]\s*2027)?$/.test(q)
      || /^(?:(?:toi |minh )?muon )?(?:tim hieu ve )?(?:muc )?hoc phi(?: (?:nam hoc )?2026\s*[-–/]\s*2027| nam hoc nay)?(?: (?:la )?bao nhieu)?$/.test(q)) {
    return { catalogue: { period, cohort, all } };
  }
  return null;
}

// Nhận diện chủ đề độc lập để ngăn chi tiết của câu hỏi cũ lọt sang câu hỏi mới.
function topics(text: string): string[] {
  const q = normalize(text);
  const patterns: [string, RegExp][] = [
    ["tuition", /\b(?:hoc phi|tuition|(?:gia|tien|phi) (?:mot |1 )?tin chi)\b/],
    ["capstone", /\bcapstone\b/],
    ["graduation", /\b(?:tot nghiep|graduation|graduate)\b/],
    ["exam", /\b(?:lich thi|danh sach thi|exam schedule|examination)\b/],
    ["registration", /\b(?:dang ky|dang ki|register|registration) (?:mon|hoc phan|tin chi|course|courses)\b/],
    ["rules", /\b(?:noi quy|regulations|rules)\b/],
    ["contact", /\b(?:email|so dien thoai|phone number|lien he)\b/],
    ["schedule", /\b(?:lich hoc|thoi khoa bieu|class schedule|timetable)\b/],
  ];
  return patterns.filter(([, pattern]) => pattern.test(q)).map(([name]) => name);
}

const studyAction = /\b(?:viet|soan|lap ke hoach|tom tat|dich|giai thich (?:doan|phan|van ban)|write|draft|summari[sz]e|translate|explain (?:this|the) (?:text|passage)|make a plan)\b/;

export function numberedNoticeLookup(question: string) {
  const text = normalize(question).trim();
  return !studyAction.test(text)
    && /^(?:(?:van |con )?(?:theo|trong) )?(?:(?:thong bao|quyet dinh|quy dinh) (?:so )?\d{2,5}|(?:van |con )?theo \d{2,5})\b/.test(text)
    && /\b(?:ghi|khi nao|ngay nao|bao nhieu|duoc|dieu kien|thu tuc|o dau|the nao|lam sao|chua|can gi)\b/.test(text);
}

export function standaloneAcademicLookup(question: string, history: Turn[]) {
  const text = normalize(question).trim();
  if (/^(?:do an )?capstone\s*[12](?:\s+la gi)?[?.! ]*$/.test(text)) return true;
  if (numberedNoticeLookup(question)) return true;
  if (history.length) return false;
  if (!topics(text).some((topic) => topic !== "contact") && !/\b(?:quy che dao tao|hoan thi|thi ghep)\b/.test(text))
    return false;
  if (studyAction.test(text))
    return false;
  return /\b(?:la gi|bao nhieu|the nao|lam sao|o dau|khi nao|gom nhung gi|can gi|can lam gi|dieu kien|thu tuc|co duoc|what|when|where|how|requirements?)\b/.test(text);
}

export function requestsOfficialSourceSearch(question: string) {
  return /\b(?:tim(?: kiem)?|tra cuu|doi chieu)\s+(?:(?:cho|giup)\s+(?:em|minh|toi)\s+)?(?:tai lieu|van ban|nguon|trang(?: web)?|website)\s+(?:chinh thuc|cua (?:dtu|dai hoc duy tan))\b/.test(normalize(question));
}

export function asksForWebEvidence(question: string) {
  return requestsOfficialSourceSearch(question) || /https?:\/\/|\b(?:web|website|internet|google|moi nhat|hien tai|hien nay|hom nay|nam nay|ky nay|cap nhat|khi nao|bao gio|han chot|latest|current|today|this semester|this year|when|deadline|xep hang|ranking)\b/.test(normalize(question));
}

export function explicitTopicShift(question: string, history: Turn[]) {
  // Chỉ kết luận đổi chủ đề khi câu mới và lượt cũ gần nhất đều nhận diện được một chủ đề.
  const latest = topics(question);
  if (latest.length !== 1) return false;
  const previous = [...history].reverse().find((turn) => turn.role === "user" && topics(turn.content).length === 1);
  return !!previous && topics(previous.content)[0] !== latest[0];
}

// Chỉ tiếp nhận ngành khi người dùng nêu rõ tên; không tự suy ra mã ngành từ tên.
function majorName(text: string): string | undefined {
  const cleaned = text.trim().replace(/[?.!,]+$/g, "");
  const introduced = cleaned.match(/(?:ngành|chuyên ngành|major(?: in)?|programme(?: in)?|program(?: in)?)\s+(.+?)(?=\s+(?:khóa|k\s*\d{2}|năm học|bao nhiêu|thì sao|how much|in 20\d{2})\b|$)/i)?.[1];
  if (introduced && !/^(?:mã|code|nào|gì|gi|bao nhiêu)$/i.test(introduced.trim())) return introduced.trim();
  const short = cleaned.replace(/^(?:còn|vậy còn|thế còn|vậy|còn về|what about|and)\s+/i, "").replace(/\s+(?:thì sao|bao nhiêu|thế nào|nữa|ạ|nhé|vậy|please)$/i, "").trim();
  if (/^(?:digital marketing|marketing|công nghệ thông tin|công nghệ phần mềm|an toàn thông tin|khoa học máy tính|kế toán|kiểm toán|quản trị kinh doanh|software engineering|computer science|cybersecurity)$/i.test(short)) return short;
  return undefined;
}

// Xây lại câu hỏi từ những thông tin sinh viên tự cung cấp, không sao chép số tiền từ câu trả lời AI.
export function tuitionFollowUp(question: string, history: Turn[]) {
  if (topics(question).some((topic) => topic !== "tuition")) return null;
  // Tìm lượt hỏi học phí gần nhất của sinh viên làm điểm bắt đầu ghép ngữ cảnh.
  const anchor = history.findLastIndex((turn) => turn.role === "user" && tuitionQuestion(turn.content));
  if (anchor < 0) return null;
  // Khi đã đổi chủ đề, lượt ngắn không được quay lại học phí trừ khi người dùng nhắc rõ.
  if (history.slice(anchor + 1).some((turn) => turn.role === "user" && topics(turn.content).some((topic) => topic !== "tuition"))) return null;
  // Lượt ngắn chỉ được nối khi có tín hiệu tiếp nối hoặc một chi tiết tra cứu cụ thể.
  const hasDetail = (text: string) => questionCohorts(text).length > 0 || questionMajorCodes(text).length > 0 || !!year(text) || !!majorName(text) || /\b(?:cmu|psu|pnu|vjj|moi nhat|hien nay|hien tai|latest|current)\b/.test(normalize(text));
  const compact = question.trim().split(/\s+/).length <= 12;
  if (!(followsUp(question) || tuitionQuestion(question) || (compact && hasDetail(question)))) return null;
  if (!hasDetail(question) && !followsUp(question)) return null;

  let cohorts: string[] = [], codes: string[] = [], academicYear: string | undefined, major: string | undefined, programme: string | undefined;
  for (const turn of [history[anchor], ...history.slice(anchor + 1), { role: "user" as const, content: question }]) {
    // Bỏ qua câu trả lời AI để không đưa số liệu AI từng sinh ra ngược vào truy vấn.
    if (turn.role !== "user") continue;
    const q = normalize(turn.content);
    const nextCohorts = questionCohorts(turn.content), nextCodes = questionMajorCodes(turn.content), nextMajor = majorName(turn.content);
    // Thông tin mới thay thông tin cũ; mã ngành và tên ngành không cùng được giữ khi đổi ngành.
    if (nextCohorts.length) cohorts = nextCohorts;
    if (nextCodes.length) { codes = nextCodes; major = undefined; }
    else if (nextMajor) { major = nextMajor; codes = []; }
    const nextProgramme = q.match(/\b(cmu|psu|pnu|vjj)\b/)?.[1];
    if (nextProgramme) programme = nextProgramme.toUpperCase();
    // “Mới nhất” thay thế năm cũ, nhưng không được suy đoán năm hiện hành.
    if (/\b(?:moi nhat|hien nay|hien tai|latest|current)\b/.test(q) && !year(turn.content)) academicYear = undefined;
    else academicYear = year(turn.content) || academicYear;
  }
  // Chỉ ghép những trường đã có; truy vấn mới vẫn giữ nguyên câu hỏi hiện tại để tra cứu.
  const segments = ["Tra cứu học phí", cohorts.length ? `khóa ${cohorts.map((c) => `K${c}`).join(" và ")}` : "", codes.length ? `mã chuyên ngành ${codes.join(" và ").toUpperCase()}` : major ? `ngành ${major}` : "", programme ? `chương trình ${programme}` : "", academicYear ? `năm học ${academicYear}` : ""].filter(Boolean);
  return `${segments.join(" ")}. Câu hỏi tiếp theo: ${question}`;
}

export function vagueWithoutContext(question: string, history: Turn[]) {
  if (history.length) return false;
  return (
    /^(?:con|vay|the)(?: cai| viec| dieu)? (?:do|nay)(?: thi sao)?[\s?.!]*$/.test(
      normalize(question).trim(),
    ) ||
    /^(?:what about (?:that|it)|and (?:that|it))[\s?.!]*$/i.test(
      question.trim(),
    )
  );
}

const followUpFacet = /^(?:buoc tiep theo|tra cuu(?: ra)?(?: cho (?:toi|minh|em))?(?: di)?|cu the(?: hon)?|giai thich(?: ro| ky)? hon(?: (?:giup|cho) (?:minh|toi|em))?|(?:toi |minh |em )?chua hieu|cho(?: minh| toi| em)? vi du(?: cu the)?|dieu kien lien quan|han (?:nop|chot)(?: la)? (?:khi nao|ngay nao)|nop (?:don |ho so )?o dau|can (?:nop |mang )?(?:nhung )?giay to gi|what is the deadline|explain (?:it|that|further)|where (?:do i|can i) (?:submit|apply))$/;

const followUpButtons = new Map([
  ["minh can lam buoc gi tiep theo theo nguon vua dung", "buoc tiep theo"],
  ["giai thich ro hon cau tra loi vua roi va giu dung nguon neu co", "giai thich ro hon"],
  ["toi chua hieu cau tra loi vua roi hay giai thich de hieu hon", "toi chua hieu"],
  ["cho vi du minh hoa de hieu cho cau tra loi vua roi ghi ro do la vi du va khong bia quy dinh", "cho vi du"],
  ["nhung dieu kien lien quan den noi dung vua hoi la gi", "dieu kien lien quan"],
]);

function followUpKey(text: string) {
  const key = normalize(text).replace(/[?!.;,]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(?:vay |the )/, "").replace(/ (?:a|nhe|voi)$/, "").trim();
  return followUpButtons.get(key) || key;
}

export function registrationFormContext(question: string, history: Turn[]) {
  const key = followUpKey(question);
  const html = /^(?:code html(?: sao)?|(?:viet|tao) (?:ma |code )?html)(?: (?:cho )?(?:bieu mau|mau dang ky)(?: hoc phan)?)?$/;
  const genericForm = /^(?:tao bieu mau|mau dang ky)$/;
  const courseForm = /^(?:mau|phieu|don|mau don) dang ky (?:hoc phan|mon hoc)(?: o dau)?$/;
  const formLookup = /^tra cuu(?: ra)?(?: cho (?:toi|minh|em))?(?: di)?$/;
  const formDetails = /^(?:cu the(?: hon)?|giai thich(?: ro| ky)? hon)$/;
  const recent = history.filter(turn => turn.role === "user").slice(-5).map(turn => followUpKey(turn.content));
  const anchor = recent.findLastIndex(text => !followUpFacet.test(text) && !html.test(text) && !genericForm.test(text));
  const course = /\bhoc phan\b/.test(key) || (anchor >= 0 && courseForm.test(recent[anchor]));
  const wantsForm = /\b(?:bieu mau|mau dang ky)\b/.test(key) || recent.slice(anchor + 1).some(text => genericForm.test(text));
  if (html.test(key)) return course ? "course-html" : wantsForm ? "html" : "html-page";
  if (course && formDetails.test(key)) return "course-details";
  if (course && (formLookup.test(key) || genericForm.test(key))) return "course-pdf";
  if (genericForm.test(key) && recent.slice(anchor + 1).some(text => html.test(text))) return "html";
  return null;
}

export function asksForPreviousExample(question: string) {
  return previousAnswerIntent(question) === "example";
}

export function substantiveAcademicQuestions(history: Turn[]) {
  return history.filter(turn => turn.role === "user" && !chatOverview(turn.content) &&
    !previousAnswerIntent(turn.content) && !followUpFacet.test(followUpKey(turn.content))).map(turn => turn.content);
}

export function faqExplanationQuestion(question: string, history: Turn[]) {
  return previousAnswerIntent(question) === "explanation" ? substantiveAcademicQuestions(history).at(-1) : undefined;
}

// Chỉ lấy chủ đề từ câu sinh viên đã hỏi trong hội thoại hiện tại. Không dùng nội dung AI làm bằng chứng.
export function rewriteAcademicFollowUp(question: string, history: Turn[]) {
  const facet = (text: string) => {
    const rawKey = normalize(text).replace(/[?!.;,]+/g, " ").replace(/\s+/g, " ").trim();
    const key = followUpKey(text);
    const wordCount = key.split(/\s+/).filter(Boolean).length;
    const isShortDetail = wordCount <= 14 && (
      /\b(?:tu chon|bat buoc)\b/.test(key) ||
      questionCohorts(key).length > 0 ||
      /\b(?:htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/.test(key) ||
      (/\b(?:vay|the|con|em|minh|toi|diem|gpa)\b/.test(rawKey) && /\b[0-4](?:[.,]\d{1,2})\b/.test(key))
    );
    return followUpFacet.test(key) || isShortDetail ||
      /^(?:la )?(?:mon |hoc phan )?(?:tu chon|bat buoc)(?: a| nhe| nha)?$/.test(key) ||
      /^(?:lop |khoa )?k\d{2}(?:\s+[\p{L} ]{2,65})?$/u.test(key) ||
      (/^(?:vay|the|con) (?:co|neu|thi)\b/.test(rawKey) && rawKey.split(/\s+/).length <= 16);
  };
  if (!facet(question) && !previousAnswerIntent(question)) return null;
  const users = history.filter(turn => turn.role === "user").map(turn => turn.content);
  const anchor = users.findLastIndex(text => !facet(text) &&
    !chatOverview(text) && !previousAnswerIntent(text));
  if (anchor < 0 || (!topics(users[anchor]).length && !standaloneAcademicLookup(users[anchor], [])
      && !/\b(?:hoan thi|thi ghep|bao luu|rut hoc phan|ren luyen|khoa luan|do an|capstone|canh bao hoc vu|(?:rot|truot|no) (?:\d+ )?(?:mon|hoc phan))\b/.test(normalize(users[anchor])))) return null;
  const currentCohorts = questionCohorts(question);
  const stripOldCohorts = (text: string) => {
    if (currentCohorts.length !== 1) return text;
    return text.replace(/\b(?:kh[oó]a\s*)?k?\s*(\d{2})\b/giu, (whole, num: string) =>
      /\bk/i.test(whole) && num !== currentCohorts[0] ? "" : whole,
    ).replace(/\s+/g, " ").trim();
  };
  const details = users.slice(anchor + 1).filter(facet).slice(-5).map(stripOldCohorts).filter(Boolean);
  return [stripOldCohorts(users[anchor]), ...details, question].filter(Boolean).join(" — ");
}
