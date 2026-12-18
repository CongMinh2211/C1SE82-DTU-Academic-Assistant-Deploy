import { hasSubstantiveCitedReply, type Turn } from "./dialogue";
import { latestCatalogCourse } from "./course-comparison";
import { normalize } from "./parser";
import { questionCohorts } from "./retrieve";
import { extractSemesters } from "./source-scope";

export type ActiveContext = {
  situation?: string;
  cohort?: string;
  major?: string;
  program?: string;
  campus?: string;
  round?: string;
  semester?: string;
  academicYear?: string;
  studentStatus?: string;
  courseType?: string;
  gpa?: string;
  scale10Score?: string;
  courseCode?: string;
  device?: "điện thoại" | "máy tính";
  requestedDetail?: "bảng quy đổi đầy đủ" | "ví dụ" | "quy trình từng bước";
};

const TOPIC_SHIFT_RE = /\b(?:doi chu de|chuyen chu de|sang chu de|chu de khac|hoi chuyen khac|hoi viec khac|change topic|new topic)\b/;
const MAJOR_ACRONYM_RE = /\b(htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/;

// Resolve a bare ordinal only against the immediately preceding assistant list.
// Examples elsewhere in the same message are not part of that list.
export function selectedConversationOption(history: Turn[], question: string) {
  const key = normalize(question).trim().replace(/[.!?]+$/g, "").trim();
  const match = /^(?:(?:cai|muc|so|lua chon|phuong an|option)\s+)?(\d{1,2}|mot|hai|ba|bon|one|two|three|four)(?:\s+(?:di|nhe|nha|a|please))?$/.exec(key);
  if (!match) return undefined;
  const index = ({ mot:1, hai:2, ba:3, bon:4, one:1, two:2, three:3, four:4 } as Record<string,number>)[match[1]] ?? Number(match[1]);
  if (!Number.isInteger(index) || index < 1 || index > 12) return undefined;
  const last = history.findLast(turn => turn.role === "assistant" && turn.status !== "error");
  const items = (last?.content ?? "").split(/\r?\n/).flatMap(line => {
    const item = /^\s*(?:[-*•]|\d+[.)])\s+(.+?)\s*$/.exec(line);
    return item ? [item[1]] : [];
  });
  return items[index - 1]?.slice(0, 600);
}

function academicSituation(key: string, previous?: string) {
  if (/\b(?:rot|truot|no)\s*(?:\d+\s*)?(?:mon|hoc phan)\b|\bhoc lai\b/.test(key)) return "rớt môn";
  if (/\b(?:hoan thi|thi ghep)\b/.test(key)) return "hoãn thi & thi ghép";
  if (/\b(?:phuc khao|xem (?:xet )?lai (?:bai thi|ket qua thi))\b/.test(key)) return "phúc khảo";
  if (/\b(?:bao luu|thoi hoc|hoc lai sau bao luu)\b/.test(key)) return "bảo lưu & thôi học";
  if (/\b(?:chuyen truong|chuyen nganh)\b/.test(key)) return "chuyển trường & chuyển ngành";
  if (/\b(?:nvqs|nghia vu quan su|tam hoan)\b/.test(key)) return "tạm hoãn NVQS";
  if (/\b(?:bhyt|bao hiem y te)\b/.test(key)) return "BHYT";
  if (/\b(?:hoc dong thoi|hai chuong trinh|2 chuong trinh|hai nganh|2 nganh|cung luc 2)\b/.test(key)) return "học đồng thời";
  if (/\b(?:canh bao hoc vu|buoc thoi hoc)\b/.test(key)) return "cảnh báo học vụ";
  if (/\b(?:mien giam(?: hoc phi)?|giam hoc phi|ho tro hoc phi)\b/.test(key)) return "miễn giảm học phí";
  if (/\btot nghiep\b/.test(key)) return previous?.startsWith("rớt môn") ? "rớt môn & tốt nghiệp" : "xét tốt nghiệp";
  if (/\b(?:capstone|do an tot nghiep|khoa luan tot nghiep|kltn|datn)\b/.test(key)) return "Capstone & đồ án tốt nghiệp";
  if (/\bhoc phi\b/.test(key)) return "học phí";
  if (/\bdang ky (?:\d+\s+)?(?:mon|hoc phan|tin chi)\b/.test(key)) return "đăng ký học phần";
  if (/\blich thi\b/.test(key)) return "lịch thi";
  if (/\b(?:xep loai|xep hang) hoc luc\b/.test(key)) return "xếp loại học lực";
  if (/\b(?:quy doi diem|diem hoc phan|diem thanh phan|thang diem [14]|quy (?:ra|sang) thang)\b/.test(key)) return "điểm học phần";
  if (/\b(?:thu vien|elib)\b/.test(key)) return "thư viện";
  if (/\b(?:mydtu|sakai|zoom)\b/.test(key)) return /\b(mydtu|sakai|zoom)\b/.exec(key)?.[1];
}

// Theo dõi bối cảnh đang trao đổi theo thứ tự lượt nói; chi tiết mới ghi đè chi tiết cũ.
export function extractActiveContext(history: Turn[], question: string): ActiveContext {
  const ctx: ActiveContext = {};
  const turns = [...history.filter((t) => t.role === "user").map((t) => t.content), question];
  for (const raw of turns) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const numericKey = normalize(trimmed);
    const key = numericKey.replace(/[?!.,;]+/g, " ").replace(/\s+/g, " ").trim();
    if (!key) continue;
    // Bỏ qua lượt hỏi lại nguồn để không làm mất ngữ cảnh học vụ đang trao đổi.
    if (/^(?:(?:cho (?:em|minh|toi) )?(?:xin |xem |mo )?)?(?:nguon|trich dan|link|duong dan)(?: o dau| dau| nao| nay| do| vay| a| ban)*$/.test(key)) {
      continue;
    }
    const switched = TOPIC_SHIFT_RE.test(key);
    const situation = academicSituation(key, switched ? undefined : ctx.situation);
    const relatedTuition =
      (ctx.situation === "học phí" && situation === "miễn giảm học phí") ||
      (ctx.situation === "miễn giảm học phí" && situation === "học phí");
    if (switched || (situation && ctx.situation && situation !== ctx.situation && situation !== "rớt môn & tốt nghiệp" && !relatedTuition)) {
      delete ctx.situation;
      delete ctx.program;
      delete ctx.campus;
      delete ctx.round;
      delete ctx.semester;
      delete ctx.academicYear;
      delete ctx.studentStatus;
      delete ctx.courseType;
      delete ctx.gpa;
      delete ctx.scale10Score;
      delete ctx.courseCode;
      delete ctx.device;
      delete ctx.requestedDetail;
    }
    if (situation) ctx.situation = situation;
    const cohorts = questionCohorts(trimmed);
    const intakeYear = /\b(?:khoa tuyen sinh (?:nam )?|khoa |tuyen sinh nam )(20\d{2})\b/.exec(key)?.[1];
    if (cohorts.length === 1) {
      ctx.cohort = `K${cohorts[0]}`;
    } else if (intakeYear) {
      ctx.cohort = `khóa ${intakeYear}`;
    }
    const acronym = MAJOR_ACRONYM_RE.exec(key)?.[1] ?? (/\bKT\b/.test(trimmed) ? "KT" : undefined);
    if (acronym) {
      ctx.major = acronym.toUpperCase();
    } else {
      const namedMajor = /\b(?:nganh|chuyen nganh|major)\s+([^\n,;?!.]{2,45})/iu.exec(trimmed.normalize("NFC"))?.[1];
      if (namedMajor) {
        const cleaned = namedMajor.replace(/\b(?:thi sao|a|nhe|nha|ko|khong|duoc khong)\b.*$/iu, "").trim();
        if (cleaned.length >= 2) ctx.major = cleaned;
      }
    }
    if (/\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(key)) {
      ctx.program = "hệ chuẩn";
    } else {
      const prog = /\b(cmu|psu|pnu|csu|vjj)\b/.exec(key)?.[1];
      if (prog) ctx.program = prog.toUpperCase();
      else if (/\b(?:tien tien|quoc te)\b/.test(key)) ctx.program = "tiên tiến / quốc tế";
    }
    if (/\b254 nguyen van linh\b/.test(key)) ctx.campus = "254 Nguyễn Văn Linh";
    else if (/\b(?:120 hoang minh thao|hoa khanh nam)\b/.test(key)) ctx.campus = "120 Hoàng Minh Thảo";
    else if (/\b0?3 quang trung\b/.test(key)) ctx.campus = "03 Quang Trung";
    else if (/\bphan thanh\b/.test(key)) ctx.campus = "Phan Thanh";

    const roundMonth = /\b(?:dot|thang)\s*(?:thang\s*)?(0?[1-9]|1[0-2])\s*[/.-]\s*(20\d{2})\b/.exec(key);
    if (roundMonth) ctx.round = `tháng ${Number(roundMonth[1])}/${roundMonth[2]}`;
    const terms = extractSemesters(trimmed);
    if (terms.length === 1) ctx.semester = `HK ${terms[0]}`;
    else if (terms.length > 1) delete ctx.semester;

    const ay = /\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/.exec(trimmed);
    if (ay) ctx.academicYear = `${ay[1]}-${ay[2]}`;

    if (/\b(?:het khoa|qua khoa)\b/.test(key)) ctx.studentStatus = "hết khóa";
    else if (/\b(?:nop tre|nop muon|tre han|qua han|dong tre|dong muon)\b/.test(key)) ctx.studentStatus = "trễ hạn";
    else if (/\b(?:vang thi|bo thi)\b/.test(key)) ctx.studentStatus = "vắng thi";
    if (/\btu chon\b/.test(key)) ctx.courseType = "môn tự chọn";
    else if (/\bbat buoc\b/.test(key)) ctx.courseType = "môn bắt buộc";

    const score10 = /\b(?:diem(?: (?:tong|he 10|thang 10))?|hien (?:co|dang)|dang|duoc|em|toi|minh)\s*[:=]?\s*(10(?:[.,]0+)?|\d(?:[.,]\d{1,2})?)(?![\d.,])/.exec(numericKey)?.[1];
    const explicit10 = /\b(?:he|thang(?: diem)?)\s*10\b|\bquy (?:ra|sang) (?:thang(?: diem)?|he) 4\b/.test(key);
    if (score10 && (explicit10 || (ctx.situation === "điểm học phần" && Number(score10.replace(",", ".")) > 4))) {
      ctx.scale10Score = score10.replace(",", ".");
    }
    const explicitGpa = /\b(?:diem|gpa|tich luy)\s*[:=]?\s*([0-3](?:[.,]\d{1,2})|4(?:[.,]0{1,2})?|[0-4])(?![\d.,])/.exec(numericKey)?.[1]
      ?? (/^(?:em|minh|toi|con|vay|the|neu)?[\s,]*(?:diem )?([0-3](?:[.,]\d{1,2})|4(?:[.,]0{1,2})?)(?:\s+(?:thi sao|duoc khong|duoc ko|dat khong|ko|khong))?[?!]*$/.exec(numericKey)?.[1]);
    if (explicitGpa && !explicit10) {
      ctx.gpa = explicitGpa.replace(",", ".");
    }
    const course = "\\b(?:[A-Z]{2,8}[-–]){0,2}[A-Z]{2,8}\\s*\\d{3}\\b";
    const code = new RegExp(course).exec(trimmed)?.[0] ??
      new RegExp("\\b(?:ma mon|ma hoc phan)\\s+" + "(" + course + ")", "i").exec(numericKey)?.[1];
    if (code && !/^(?:QD|ND|TT|TB|CV)\s*\d/i.test(normalize(code))) ctx.courseCode = code.toUpperCase().replace(/\s+/g, "");
    if (/\b(?:dien thoai|mobile|android|iphone|ios)\b/.test(key)) ctx.device = "điện thoại";
    if (/\b(?:may tinh|laptop|desktop|pc)\b/.test(key)) ctx.device = "máy tính";
    if (/\b(?:ca bang|day du bang|bang quy doi|toan bang)\b/.test(key) ||
        (ctx.situation === "điểm học phần" && /\b(?:cu the so hon|diem tong luon|so lieu cu the)\b/.test(key))) ctx.requestedDetail = "bảng quy đổi đầy đủ";
    else if (/\b(?:vi du|vd|example)\b/.test(key)) ctx.requestedDetail = "ví dụ";
    else if (/\b(?:tung buoc|step by step)\b/.test(key)) ctx.requestedDetail = "quy trình từng bước";
  }
  return Object.fromEntries(Object.entries(ctx).filter(([, value]) => Boolean(value))) as ActiveContext;
}

// Preserve speaker and chronology. Quotes are context, never evidence of university policy.
export function conversationMemory(history: Turn[], question: string) {
  const recent = history.slice(-12);
  const words = (s: string) => new Set(normalize(s).match(/[\p{L}\p{N}]{2,}/gu));
  const relevant = words([question, ...recent.filter(t => t.role === "user").slice(-2).map(t => t.content)].join(" "));
  const earlier = history.slice(0, Math.max(0, history.length - 12));
  const seen = new Set<string>();
  const citedTurns = recent.flatMap((turn, index) => turn.role === "assistant" && turn.citations?.length
    ? [{ turn: index + 1, titles: [...new Set(turn.citations.map(c => c.title))].slice(0, 6) }] : []);
  const earlierCitedAnswers: { question?: string; answer: string; titles: string[] }[] = [];
  for (let i = earlier.length - 1; i >= 0 && earlierCitedAnswers.length < 2; i--) {
    const turn = earlier[i];
    if (hasSubstantiveCitedReply(turn)) {
      earlierCitedAnswers.unshift({
        question: earlier.slice(0, i).findLast(t => t.role === "user")?.content.slice(0, 400),
        answer: turn.content.slice(0, 1000),
        titles: [...new Set((turn.citations ?? []).map(c => c.title))].slice(0, 6),
      });
    }
  }
  const earlierCitedAnswer = earlierCitedAnswers.at(-1);
  const ranked = earlier.flatMap((t, index) => {
    if (t.role !== "user" || !t.content.trim()) return [];
    const quote = t.content.trim().slice(0, 400);
    const key = normalize(quote);
    const overlap = [...words(key)].filter(word => relevant.has(word)).length;
    const profile = /\b(?:toi|em|minh|i am|i study|my programme|k\d{2}|khoa\s*\d{2,4}|nganh|nam\s*[1-6]|hoc dong thoi|hai chuong trinh|diem|gpa|tin chi|rot|truot|no mon|tu chon|bat buoc|toeic|ielts|cmu|psu|pnu|csu|vjj|he chuan|chuong trinh chuan|hoan thi|thi ghep|bao luu|mien giam|het khoa|nguyen van linh|hoang minh thao|quang trung|dot thang)\b/.test(key);
    return [{ turn: index + 1, quote, score: overlap + (profile ? 3 : 0) }];
  });
  const earlierUserStatements = ranked.sort((a, b) => b.score - a.score || b.turn - a.turn)
    .filter(({ quote }) => {
      const key = normalize(quote);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 9).sort((a, b) => a.turn - b.turn).map(({ turn, quote }) => ({ turn, quote }));
  const activeContext = extractActiveContext(history, question);
  const selectedOption = selectedConversationOption(history, question);
  return {
    ...(Object.keys(activeContext).length ? { activeContext } : {}),
    earlierUserStatements,
    earlierCitedAnswer,
    earlierCitedAnswers,
    latestCatalogCourse: latestCatalogCourse(history),
    citedTurns,
    ...(selectedOption ? { selectedOption } : {}),
    recent: recent.map((turn, index) => ({
      role: turn.role,
      content: turn.role === "assistant" && (turn.status === "error" || (turn.status === "insufficient" && !hasSubstantiveCitedReply(turn)))
        ? "" : turn.content.slice(0, index >= recent.length - 4 ? 1400 : 550),
    })),
  };
}
