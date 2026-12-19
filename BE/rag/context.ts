// Mục đích file: Theo dõi chủ đề, khóa và thông tin được người dùng nêu trong các lượt hỏi tiếp theo.
import { normalize } from "./parser";
import {
  questionCohorts,
  questionMajorCodes,
  tuitionQuestion,
} from "./retrieve";
import { extractSemesters, stripSupersededSemesters } from "./source-scope";
import { chatOverview, isSourceLookupTurn, previousAnswerIntent, type Turn } from "./dialogue";

// Tìm các cách nói thường dùng khi sinh viên muốn hỏi tiếp thay vì bắt đầu chủ đề mới.
const followsUp = (q: string) =>
  /\b(?:con|vay|the con|vay con|giu nguyen|doi sang|quay lai|neu|truong hop|what about|how about|what if|same|instead)\b/.test(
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
    ["registration", /\b(?:dang ky|dang ki|register|registration) (?:\d+\s+)?(?:mon|hoc phan|tin chi|course|courses)\b/],
    ["rules", /\b(?:noi quy|regulations|rules)\b/],
    ["contact", /\b(?:email|so dien thoai|phone number|lien he)\b/],
    ["schedule", /\b(?:lich hoc|thoi khoa bieu|class schedule|timetable)\b/],
    ["retake", /\b(?:(?:rot|truot|no)\s*(?:\d+\s*)?(?:mon|hoc phan)|hoc lai|diem f)\b/],
    ["deferral", /\b(?:hoan thi|thi ghep)\b/],
    ["leave", /\b(?:bao luu|thoi hoc|hoc lai sau bao luu)\b/],
    ["transfer", /\b(?:chuyen truong|chuyen nganh)\b/],
    ["appeal", /\b(?:phuc khao|xem (?:xet )?lai (?:bai thi|ket qua thi))\b/],
    ["standing", /\b(?:canh bao hoc vu|buoc thoi hoc|hoc dong thoi|hai chuong trinh|xep loai hoc luc)\b/],
    ["bhyt", /\b(?:bhyt|bao hiem y te)\b/],
    ["nvqs", /\b(?:nvqs|nghia vu quan su|tam hoan)\b/],
    ["discount", /\b(?:mien giam|giam hoc phi|ho tro hoc phi)\b/],
    ["grades", /\b(?:quy doi diem|diem hoc phan|thang diem [14]|quy (?:ra|sang) thang)\b/],
    ["calendar", /\b(?:lich nghi|nghi tet|nghi le|nghi he|khung ke hoach|ke hoach hoc tap|lich khai giang|tet nguyen dan|academic calendar|holidays?)\b/],
    ["gdqp", /\b(?:gdqp|giao duc quoc phong|(?:^|(?<!nghia vu ))quan su)\b/],
    ["sakai", /\b(?:sakai|nop bai tap|turnitin)\b/],
    ["library", /\b(?:thu vien|library|muon sach)\b/],
    ["scholarship", /\b(?:hoc bong|scholarships?)\b/],
    ["certificate", /\b(?:giay xac nhan|bang diem|nhan bang|cap bang|ban sao bang)\b/],
    ["advisor", /\b(?:co van hoc tap|cvht|advisor|adviser)\b/],
    ["conduct", /\b(?:diem ren luyen|ren luyen|cong tac sinh vien)\b/],
    ["loan", /\b(?:vay von|tin dung sinh vien)\b/],
    ["residence", /\b(?:ngoai tru|tam tru|ky tuc xa|ktx)\b/],
    ["zoom", /\b(?:zoom|hoc truc tuyen|phong hop truc tuyen)\b/],
    ["campus", /\b(?:co so dao tao|dia chi co so|tru so|chi duong)\b/],
    ["handbook", /\b(?:so tay hoc phan|so tay sinh vien)\b/],
    ["internship", /\b(?:thuc tap|khoa luan|do an tot nghiep)\b/],
    ["account", /\b(?:mat khau|quen mat khau|the sinh vien|email sinh vien)\b/],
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
  if (
    /\b(?:thay|co|giang vien|ts|ths|pgs|gs)\s+[a-z]{2,}(?:\s+[a-z]{2,}){1,4}\b/.test(text) &&
    /\b(?:day|giang day|mon|hoc phan|bo mon|khoa|chuyen mon|chuong trinh|mentor|capstone|sdt|so dien thoai|email|lien he)\b/.test(text)
  ) return true;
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
  if (!previous) return false;
  const prevTopic = topics(previous.content)[0];
  if (prevTopic === latest[0]) return false;
  // Rớt môn -> hỏi tiếp có ảnh hưởng tốt nghiệp không là tiếp nối cùng tình huống.
  if (prevTopic === "retake" && latest[0] === "graduation" && /\b(?:anh huong|co duoc|duoc|kip)\b/.test(normalize(question))) {
    return false;
  }
  return true;
}

// Chỉ tiếp nhận ngành khi người dùng nêu rõ tên; không tự suy ra mã ngành từ tên.
function majorName(text: string): string | undefined {
  const cleaned = text.trim().replace(/[?.!,]+$/g, "");
  const introduced = cleaned.match(/(?:ngành|chuyên ngành|major(?: in)?|programme(?: in)?|program(?: in)?)\s+(.+?)(?=\s+(?:(?:chuẩn|chương trình)\s+(?:cmu|psu|pnu|csu|vjj)|cmu|psu|pnu|csu|vjj|hệ chuẩn|khóa|k\s*\d{2}|năm học|bao nhiêu|thì sao|how much|in 20\d{2})\b|$)/i)?.[1];
  if (introduced && !/^(?:mã|code|nào|gì|gi|bao nhiêu)$/i.test(introduced.trim())) return introduced.trim();
  const short = cleaned.replace(/^(?:còn|vậy còn|thế còn|vậy|còn về|what about|and)\s+/i, "").replace(/\s+(?:thì sao|bao nhiêu|thế nào|nữa|ạ|nhé|vậy|please)$/i, "").trim();
  if (/^(?:digital marketing|marketing|công nghệ thông tin|công nghệ phần mềm|an toàn thông tin|khoa học máy tính|kế toán|kiểm toán|quản trị kinh doanh|software engineering|computer science|cybersecurity)$/i.test(short)) return short;
  const qNorm = normalize(cleaned);
  if (/\bhtttql\b/.test(qNorm)) return "HTTTQL";
  if (/\bcnpm\b/.test(qNorm)) return "Công nghệ phần mềm";
  if (/\bktpm\b/.test(qNorm)) return "KTPM";
  if (/\bcntt\b/.test(qNorm)) return "Công nghệ thông tin";
  if (/\battt\b/.test(qNorm)) return "An toàn thông tin";
  if (/\bkhmt\b/.test(qNorm)) return "Khoa học máy tính";
  if (/\bqtkd\b/.test(qNorm)) return "Quản trị kinh doanh";
  if (/\bmmt\b/.test(qNorm)) return "MMT";
  if (/\btcnh\b/.test(qNorm)) return "TCNH";
  if (/\blogistics\b/.test(qNorm)) return "Logistics";
  return undefined;
}

// Xây lại câu hỏi từ những thông tin sinh viên tự cung cấp, không sao chép số tiền từ câu trả lời AI.
export function tuitionFollowUp(question: string, history: Turn[]) {
  if (topics(question).some((topic) => topic !== "tuition")) return null;
  // Chống cướp luồng học phí cho mọi câu hỏi tiếp nối không nhắc học phí nhưng nêu chủ đề mới chưa liệt kê trong topics().
  if (!tuitionQuestion(question)) {
    const qNorm = normalize(question);
    const stripped = qNorm
      .replace(/\b20\d{2}\s*[-–/]\s*20\d{2}\b/g, " ")
      .replace(/\b20\d{2}\b/g, " ")
      .replace(/\bk\s*\d{2}\b/g, " ")
      .replace(/\b\d{3}(?:\s*\(\s*(?:cmu|psu|pnu|csu|vjj|hp)\s*\))?\b/g, " ")
      .replace(/\b(?:digital marketing|marketing|cong nghe thong tin|cong nghe phan mem|an toan thong tin|khoa hoc may tinh|ke toan|kiem toan|quan tri kinh doanh|he thong thong tin quan ly|software engineering|computer science|cybersecurity|htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/g, " ")
      .replace(/\b(?:con|vay|the|thi|sao|nhu|bao|nhieu|khong|ko|k|phai|chu|nhung|ma|nham|quay|lai|tro|cau|dau|truoc|so|voi|hay|va|cua|khoa|nganh|chuyen|doi|sang|neu|ca|hai|do|ay|code|nam|hoc|ky|ki|hk\s*(?:i{1,3}|[123])|hk|i{1,3}|semester|term|tin|chi|chuong|trinh|chuan|he|thuong|dai|tra|tien|quoc|te|cmu|psu|pnu|csu|vjj|hp|tre|muon|qua|han|nop|dong|moi|nhat|hien|nay|tai|la|o|a|nhe|nha|giup|toi|minh|em|ban|cho|hoi|biet|them|xem|tra|cuu|muc|gia|phi|tinh|tong|giu|nguyen|thong|tin|khac|giong|cu|what|about|how|much|and|for|the|in|instead|same|back|to|not|latest|current|year|major|cohort|please|keep|other|details)\b/g, " ")
      .trim();
    const residual = stripped.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
    if (residual.length >= 2) return null;
  }
  // Tìm lượt hỏi học phí gần nhất của sinh viên làm điểm bắt đầu ghép ngữ cảnh.
  const anchor = history.findLastIndex((turn) => turn.role === "user" && tuitionQuestion(turn.content));
  if (anchor < 0) return null;
  // Khi đã đổi chủ đề, lượt ngắn không được quay lại học phí trừ khi người dùng nhắc rõ quay lại câu cũ.
  const explicitReturn = /\b(?:quay lai|tro lai|cau dau|cau truoc|nhu cau dau|back to)\b/.test(normalize(question));
  if (!explicitReturn && history.slice(anchor + 1).some((turn) => turn.role === "user" && topics(turn.content).some((topic) => topic !== "tuition"))) return null;
  // Lượt ngắn chỉ được nối khi có tín hiệu tiếp nối hoặc một chi tiết tra cứu cụ thể.
  const hasDetail = (text: string) => questionCohorts(text).length > 0 || questionMajorCodes(text).length > 0 || extractSemesters(text).length > 0 || !!year(text) || !!majorName(text) || /\b(?:cmu|psu|pnu|csu|vjj|he thuong|he chuan|chuong trinh chuan|dai tra|chuong trinh thuong|tien tien|quoc te|tre han|nop tre|dong tre|nop muon|dong muon|qua han|moi nhat|hien nay|hien tai|latest|current|nham|khong phai)\b/.test(normalize(text));
  const compact = question.trim().split(/\s+/).length <= 20;
  if (!(followsUp(question) || tuitionQuestion(question) || (compact && hasDetail(question)))) return null;
  if (!hasDetail(question) && !followsUp(question)) return null;

  let cohorts: string[] = [], codes: string[] = [], academicYear: string | undefined, major: string | undefined, programme: string | undefined, semester: string | undefined;
  let hasNotice = false, hasPayment = false;
  for (const turn of [history[anchor], ...history.slice(anchor + 1), { role: "user" as const, content: question }]) {
    // Bỏ qua câu trả lời AI để không đưa số liệu AI từng sinh ra ngược vào truy vấn.
    if (turn.role !== "user") continue;
    const q = normalize(turn.content);
    const qPositive = q.replace(
      /\b(?:(?:chu|nhung|ma)\s+)?(?:khong phai|ko phai|k phai|khong hoc|not)\s+(?:(?:chuan|chuong trinh|he)\s+)?(?:cmu|psu|pnu|csu|vjj)\b/g,
      " ",
    );
    const nextCohorts = questionCohorts(turn.content), nextCodes = questionMajorCodes(turn.content), nextMajor = majorName(turn.content);
    const nextSemesters = extractSemesters(turn.content);
    if (nextSemesters.length === 1) semester = nextSemesters[0];
    else if (nextSemesters.length > 1) semester = undefined;
    if (/\bthong bao\b/.test(q) && /\bhoc phi\b/.test(q)) hasNotice = true;
    if (/\b(?:nop|chuyen khoan|thanh toan|han nop|han dong|han chot)\b/.test(q) || /\bdong hoc phi\b/.test(q) || /\bpay tuition\b/.test(q)) {
      hasPayment = true;
    }
    // Thông tin mới thay thông tin cũ; mã ngành và tên ngành không cùng được giữ khi đổi ngành.
    if (nextCohorts.length) cohorts = nextCohorts;
    if (nextCodes.length) { codes = nextCodes; major = undefined; }
    else if (nextMajor) { major = nextMajor; codes = []; }
    const hasSpecialProgramme = /\b(cmu|psu|pnu|csu|vjj)\b/.test(qPositive);
    if (!hasSpecialProgramme && /\b(?:he thuong|he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(qPositive)) {
      programme = "hệ chuẩn";
      codes = codes.map(code => code.replace(/\((?:cmu|psu|pnu|csu|vjj|hp)\)/gi, ""));
      if (major) major = major.replace(/\s+(?:chuẩn|chương trình)?\s*(?:cmu|psu|pnu|csu|vjj)\b/giu, "").trim();
    } else {
      const nextProgramme = qPositive.match(/\b(cmu|psu|pnu|csu|vjj)\b/)?.[1];
      if (nextProgramme) programme = nextProgramme.toUpperCase();
      else if (/\b(?:tien tien|quoc te)\b/.test(qPositive)) programme = "tiên tiến / quốc tế";
    }
    // “Mới nhất” thay thế năm cũ, nhưng không được suy đoán năm hiện hành.
    if (/\b(?:moi nhat|hien nay|hien tai|latest|current)\b/.test(q) && !year(turn.content)) academicYear = undefined;
    else academicYear = year(turn.content) || academicYear;
  }
  // Chỉ ghép những trường đã có; truy vấn mới vẫn giữ nguyên câu hỏi hiện tại để tra cứu.
  const lead = hasNotice ? "Thông báo nộp học phí" : hasPayment ? "Nộp học phí" : "Tra cứu học phí";
  const semesterLabel = semester ? `học kỳ ${semester === "1" ? "I" : semester === "2" ? "II" : "III"}` : "";
  const segments = [lead, semesterLabel, cohorts.length ? `khóa ${cohorts.map((c) => `K${c}`).join(" và ")}` : "", codes.length ? `mã chuyên ngành ${codes.join(" và ").toUpperCase()}` : major ? `ngành ${major}` : "", programme ? (programme === "hệ chuẩn" ? "hệ chuẩn" : `chương trình ${programme}`) : "", academicYear ? `năm học ${academicYear}` : ""].filter(Boolean);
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

const followUpFacet = /^(?:buoc tiep theo|tra cuu(?: ra)?(?: cho (?:toi|minh|em))?(?: di)?|cu the(?: hon)?|giai thich(?: (?:ro|ky|ki|chi tiet|sau|de hieu|don gian))? hon(?: (?:giup|cho) (?:minh|toi|em))?|(?:toi |minh |em )?(?:chua|khong) hieu|cho(?: minh| toi| em)? vi du(?: cu the)?|dieu kien lien quan|han (?:nop|chot)(?: la)? (?:khi nao|ngay nao)|nop (?:don |ho so )?o dau(?: va .*)?|can (?:nop |mang |chuan bi )?(?:nhung )?(?:gi|giay to gi|ho so gi)|(?:neu )?(?:nop |dong )?(?:tre|muon|qua han)(?: thi sao)?|tra ket qua (?:o dau|qua dau|khi nao)|what is the deadline|explain (?:it|that|further|more|simply|again)|where (?:do i|can i) (?:submit|apply))$/;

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
    !previousAnswerIntent(turn.content) && !isSourceLookupTurn(turn.content) &&
    !followUpFacet.test(followUpKey(turn.content))).map(turn => turn.content);
}

export function faqExplanationQuestion(question: string, history: Turn[]) {
  return previousAnswerIntent(question) === "explanation" ? substantiveAcademicQuestions(history).at(-1) : undefined;
}

// Chỉ lấy chủ đề từ câu sinh viên đã hỏi trong hội thoại hiện tại. Không dùng nội dung AI làm bằng chứng.
export function rewriteAcademicFollowUp(question: string, history: Turn[]) {
  if (explicitTopicShift(question, history)) return null;
  const facet = (text: string) => {
    const rawKey = normalize(text).replace(/[?!.;,]+/g, " ").replace(/\s+/g, " ").trim();
    const key = followUpKey(text);
    const wordCount = key.split(/\s+/).filter(Boolean).length;
    const fullTopicQuestion = topics(key).length > 0 ||
      /\b(?:thu tuc|quy trinh|dieu kien|hoan thi|thi ghep|bao luu|thoi hoc|chuyen truong|phuc khao|xep loai|hoc dong thoi|canh bao hoc vu|bao nhieu|la gi|nhu the nao)\b/.test(key);
    const isShortDetail = wordCount <= 14 && !fullTopicQuestion && (
      /\b(?:tu chon|bat buoc|he chuan|chuong trinh chuan|dai tra|chuong trinh thuong|tien tien|quoc te|cmu|psu|pnu|csu|vjj|gdtc|giao duc the chat|het khoa|qua khoa|nop tre|nop muon|tre han|qua han)\b/.test(key) ||
      questionCohorts(key).length > 0 ||
      extractSemesters(text).length > 0 ||
      /\b(?:khoa tuyen sinh (?:nam )?|khoa )20\d{2}\b/.test(key) ||
      /\b(?:htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/.test(key) ||
      /\b(?:co so|254 nguyen van linh|120 hoang minh thao|hoa khanh nam|0?3 quang trung|phan thanh)\b/.test(key) ||
      (/\b(?:vay|the|con|em|minh|toi|diem|gpa)\b/.test(rawKey) && /\b[0-4](?:[.,]\d{1,2})\b/.test(key))
    );
    const hasDistinctTopic = topics(key).some(t => t !== "graduation") ||
      /\b(?:thu tuc|quy trinh|dieu kien|bao nhieu|la gi|nhu the nao)\b/.test(key);
    const ellipticalSwitch = wordCount <= 16 && !hasDistinctTopic && (
      /^(?:(?:vay|the|con|ma|roi)\s+)+(?:co|neu|thi|con|ve|neu la|truong hop|o|tai|cho|voi|nhung|cac|mon|dot|ky|ki|hoc ky|hk|khoa|he|chuong trinh|co so)\b/.test(rawKey) ||
      /^(?:neu|gia su|truong hop)\b.*\b(?:thi sao|duoc khong|duoc ko|bi sao|xu ly|lam sao|o dau|khi nao)\b/.test(rawKey) ||
      /^(?:what|how) about\b|^(?:and )?what if\b/.test(rawKey)
    );
    return followUpFacet.test(key) || isShortDetail ||
      /^(?:la )?(?:mon |hoc phan )?(?:tu chon|bat buoc)(?: a| nhe| nha)?$/.test(key) ||
      /^(?:lop |khoa )?k\d{2}(?:\s+[\p{L} ]{2,65})?$/u.test(key) ||
      ellipticalSwitch;
  };
  if (!facet(question) && !previousAnswerIntent(question)) return null;
  const users = history.filter(turn => turn.role === "user").map(turn => turn.content);
  const anchor = users.findLastIndex(text => !facet(text) &&
    !chatOverview(text) && !previousAnswerIntent(text));
  if (anchor < 0 || (!topics(users[anchor]).length && !standaloneAcademicLookup(users[anchor], [])
      && !/\b(?:hoan thi|thi ghep|bao luu|thoi hoc|chuyen truong|chuyen nganh|rut hoc phan|ren luyen|khoa luan|do an|capstone|canh bao hoc vu|phuc khao|xem lai bai thi|xep loai hoc luc|diem hoc phan|quy doi diem|mien giam|giam hoc phi|bhyt|bao hiem y te|nvqs|nghia vu quan su|giay xac nhan|mydtu|sakai|zoom|thu vien|gdtc|giao duc the chat|tieng anh dau ra|chuan dau ra|muon phong|hoi truong|khao thi|(?:rot|truot|no) (?:\d+ )?(?:mon|hoc phan))\b/.test(normalize(users[anchor])))) return null;
  const qNorm = normalize(question);
  const currentCohorts = questionCohorts(question);
  const currentIntake = /\b(?:khoa tuyen sinh (?:nam )?|khoa |tuyen sinh nam )(20\d{2})\b/.exec(qNorm)?.[1];
  const currentProgram = /\b(cmu|psu|pnu|csu|vjj)\b/.exec(qNorm)?.[1];
  const switchesToStandardProgram = !currentProgram && /\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(qNorm);
  const currentRound = /\b(?:dot|thang)\s*(?:thang\s*)?(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})\b/.exec(qNorm);
  const currentSemesters = extractSemesters(question);
  const stripSuperseded = (text: string) => {
    let out = text;
    if (currentCohorts.length === 1) {
      out = out.replace(/\b(?:kh[oó]a\s*)?k?\s*(\d{2})\b/giu, (whole, num: string) =>
        /\bk/i.test(whole) && num !== currentCohorts[0] ? "" : whole,
      );
    } else if (currentIntake) {
      out = out.replace(/\b(?:kh[oó]a\s*)?k\s*\d{2}\b/giu, "");
    }
    if (switchesToStandardProgram) {
      out = out.replace(/\b(?:chương trình |chuẩn )?(?:cmu|psu|pnu|csu|vjj|tiên tiến|quốc tế)\b/giu, "");
    } else if (currentProgram) {
      out = out.replace(/\b(?:hệ chuẩn|chương trình chuẩn|đại trà|chương trình thường|cmu|psu|pnu|csu|vjj)\b/giu, whole =>
        normalize(whole) === currentProgram ? whole : "");
    }
    if (currentRound) {
      const target = `${Number(currentRound[1])}/${currentRound[2]}`;
      out = out.replace(/\b(?:đợt\s+)?(?:tháng\s+)?(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})\b/giu, (whole, m: string, y: string) =>
        `${Number(m)}/${y}` === target ? whole : "");
    }
    if (currentSemesters.length === 1) {
      out = stripSupersededSemesters(out, currentSemesters[0]);
    }
    return out.replace(/\s+/g, " ").trim();
  };
  const details = users.slice(anchor + 1).filter(text => facet(text) && !previousAnswerIntent(text)).slice(-5).map(stripSuperseded).filter(Boolean);
  return [stripSuperseded(users[anchor]), ...details, question].filter(Boolean).join(" — ");
}
