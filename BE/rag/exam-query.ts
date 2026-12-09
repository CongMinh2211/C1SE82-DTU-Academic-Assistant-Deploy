import { normalize } from "./parser";
import type { Turn } from "./dialogue";

export function examScope(value: string) {
  const q = normalize(value).replace(/[_–—]/g, "-");
  const semester = /\b(?:hoc k[yi]|hk|semester)\s*(iii|ii|i|[123])\b/.exec(q)?.[1];
  const year = /\b(20\d{2})\s*[-/]\s*(20\d{2})\b/.exec(q);
  const phase = /\b(?:giai doan|dot(?: thi)?|phase)\s*([1-9]\d?)\b/.exec(q)?.[1];
  const weekRange = /\btuan\s*(\d{1,2})(?:\s*-+\s*(\d{1,2}))?\b/.exec(q);
  const firstWeek = Number(weekRange?.[1]);
  const lastWeek = Number(weekRange?.[2] ?? weekRange?.[1]);
  const weeks = firstWeek >= 1 && lastWeek >= firstWeek && lastWeek <= 53
    ? firstWeek === lastWeek ? String(firstWeek) : [firstWeek, lastWeek].map(week => String(week).padStart(2, "0")).join("–")
    : undefined;
  return {
    semester: semester ? ({ i: "1", ii: "2", iii: "3" }[semester] ?? semester) : undefined,
    year: year ? `${year[1]}–${year[2]}` : undefined,
    phase,
    ...(weeks ? { weeks } : {}),
  };
}

const examElapsedQuestion = /\b(?:thi (?:truoc do |xong )?roi(?: (?:hay )?(?:chua|khong)| (?:ha|a|he|nhi))?|(?:da )?thi (?:xong )?chua|ca thi da qua(?: chua| chua vay)?|lich thi da qua(?: chua)?)\b/;

export function examQuery(question: string) {
  const q = normalize(question);
  const elapsed = examElapsedQuestion.test(q);
  const match = q.match(/\b((?:[a-z]+-)*[a-z]+)\s*(\d{3})([a-z]+)?\b/);
  if (!match) return null;
  const separateGroup = /^\s+([a-z]{1,5})\s*[?.!]*$/.exec(q.slice(match.index! + match[0].length))?.[1];
  const trailingGroup = separateGroup && !/^(thi|nao|sao|kthp|hom|nhe|voi|nay|do|hk)$/.test(separateGroup) ? separateGroup : "";
  const explicitClass = q.match(/\b(?:lop|khoi)(?: thi)?\s+([a-z]{1,5})\b/)?.[1];
  const scope = examScope(question);
  const shorthand = q.startsWith("thi ") && match.index === 4 && Boolean(scope.semester || scope.year || explicitClass);
  if (!elapsed && !shorthand && !/\b(?:lich thi|thi mon|ngay thi|exam)\b/.test(q)) return null;
  return { course: `${match[1]} ${match[2]}`.toUpperCase(), group: (explicitClass || match[3] || trailingGroup).toUpperCase(),
    ...scope, ...(elapsed ? { elapsed } : {}) };
}

const examIntroduction = /^(?:(?:toi|minh|em) (?:muon|can) )?(?:(?:xem|coi|tra(?: cuu)?|tim|hoi) )?lich thi(?: (?:hoc phan|kthp|ket thuc hoc phan))?$/;
const examType = /^(?:thi )?(?:kthp|ket thuc hoc phan)$/;
const genericExam = /\b(?:lich thi|exam schedule)\b/;
const specialistExam = /\b(?:capstone|cap ?[12]|tot nghiep|khao sat|phuc khao|hoan thi|thi ghep|gdtc|gdqp)\b/;
const coursePattern = /^(?:(?:con|vay) )?(?:mon |hoc phan )?(((?:[a-z]+-)*[a-z]+)\s*(\d{3})([a-z]+)?)(?:\s+(?:(?:lop|khoi)\s+)?([a-z]{1,5}))?(?: (?:thi sao|thi khi nao|thi ngay nao|co lich khong|a|nhe))?$/;
const groupPattern = /^(?:(?:lop|khoi)(?: thi)?\s+)?([a-z]{1,5})$/;
const dayPattern = /^(?:(?:con|vay) )?(?:(?:mon|hoc phan|lop|khoi|ca) (?:nay|do) )?(?:thi (?:ngay nao|khi nao|luc nao|may gio|o dau|phong nao)|(?:ngay|gio|phong) thi(?: la)? (?:nao|gi))$/;
const groupSlot = /^(?:(?:con|vay) )?(?:lop|khoi)(?: thi)? ([a-z]{1,5})(?: thi)? (?:thi )?(?:ngay nao|luc nao|khi nao|may gio|o dau|phong nao|ngay gi|gio gi)(?: (?:vay|a|nhi))?$/;
const scopePattern = /^(?:(?:con|vay) )?(?:(?:giai doan|dot(?: thi)?|phase)\s*\d+|tuan\s*\d{1,2}(?:\s*[-–—]+\s*\d{1,2})?|(?:hoc k[yi]|hk|semester)\s*(?:iii|ii|i|[123])(?:\s+20\d{2}\s*[-–/]\s*20\d{2})?)(?:\s+(?:lop|khoi)(?: thi)?\s+[a-z]{1,5})?(?:\s+co lich(?: thi)? khong)?$/;
const examSourceRequest = /^nguon lich thi(?: o)? dau$/;
export const asksForExamSources = (question: string) => examSourceRequest.test(clean(question));
const clean = (value: string) => normalize(value).trim().replace(/[?.!,]+$/, "").trim();

export function requestsCourseExam(question: string) {
  const q = clean(question);
  return examType.test(q) || examIntroduction.test(q);
}

function examTurn(text: string) {
  const q = clean(text);
  const direct = examQuery(text);
  const match = coursePattern.exec(q);
  const course = direct?.course || (match && (match[2] + " " + match[3]).toUpperCase()) || undefined;
  const group = direct?.group || match?.[4] || match?.[5] || groupSlot.exec(q)?.[1] ||
    (!examType.test(q) && !/^(?:ok|hi|hello|thanks|cam on|bye|roi|vang|dung|sai|khong|chua|sao|nao|uh)$/.test(q)
      ? groupPattern.exec(q)?.[1] : undefined) ||
    (scopePattern.test(q) ? /\b(?:lop|khoi)(?: thi)?\s+([a-z]{1,5})\b/.exec(q)?.[1] : undefined);
  const root = !direct && !course && !dayPattern.test(q) && genericExam.test(q);
  return { direct, match, course, group, root, scope: examScope(text),
    relevant: Boolean(direct || match || group || root || examType.test(q) || dayPattern.test(q) ||
      scopePattern.test(q) || examElapsedQuestion.test(q)) };
}

// Carry only the latest continuous exam topic and the parameters explicitly supplied in it.
export function resolveExamQuestion(question: string, history: ({ role: string; content: string } & Pick<Turn, "status" | "citations">)[]): string | null {
  const q = clean(question);
  if (specialistExam.test(q)) return null;
  const current = examTurn(question);
  if (!current.relevant || current.root) return null;
  if (current.direct?.semester && current.direct.year && !current.direct.elapsed) return question;
  let { course, group } = current;
  let { semester, year, phase, weeks } = current.scope;
  let anchored = Boolean(current.direct);
  let changedTerm = false;
  let citedTerm: ReturnType<typeof examScope> | undefined;
  const elapsed = examElapsedQuestion.test(q);
  for (const turn of [...history].reverse()) {
    if (turn.role !== "user") {
      if (!current.direct && !citedTerm && turn.status === "answered") {
        const terms = (turn.citations ?? []).filter(c => c.sourceTier === "official" && genericExam.test(normalize(c.title)))
          .map(c => examScope(c.title + " " + c.scope)).filter(term => term.semester && term.year);
        if (terms.length && terms.every(term => term.semester === terms[0].semester && term.year === terms[0].year))
          citedTerm = terms[0];
      }
      continue;
    }
    if (asksForExamSources(turn.content)) continue;
    if (specialistExam.test(clean(turn.content))) break;
    const earlier = examTurn(turn.content);
    if (!earlier.relevant) break;
    anchored ||= Boolean(earlier.direct || earlier.root);
    if (!course && earlier.course) {
      course = earlier.course;
      group ||= earlier.group;
    } else if (course && earlier.course === course) {
      group ||= earlier.group;
    } else if (!course) {
      group ||= earlier.group;
    }
    changedTerm ||= Boolean(semester && earlier.scope.semester && semester !== earlier.scope.semester ||
      year && earlier.scope.year && year !== earlier.scope.year);
    semester ??= earlier.scope.semester;
    year ??= earlier.scope.year;
    if (!changedTerm) {
      phase ??= weeks ? undefined : earlier.scope.phase;
      weeks ??= phase ? undefined : earlier.scope.weeks;
    }
    if (earlier.root) break;
  }
  if (!anchored || !course) return null;
  if (citedTerm && (!semester || semester === citedTerm.semester) && (!year || year === citedTerm.year)) {
    semester ??= citedTerm.semester;
    year ??= citedTerm.year;
  }
  if (!semester && !year && !phase && !weeks) {
    if (current.direct && (!group || current.direct.group?.toLowerCase() === group.toLowerCase())) return question;
    if (current.match && !current.match[5] && (!group || group === current.match[4]))
      return "lịch thi " + current.match[1].toUpperCase();
  }
  return ["lịch thi", course, group && "lớp " + group, semester && "học kỳ " + semester, year,
    phase && "giai đoạn " + phase, weeks && "tuần " + weeks, elapsed && "đã thi chưa"].filter(Boolean).join(" ");
}

export function matchesExamRow(text: string, query: NonNullable<ReturnType<typeof examQuery>>) {
  const course = text.match(/Mã môn \([A-Z]+\d+\):\s*([^|]+)/i)?.[1].trim().replace(/([a-z])(\d{3})$/i, "$1 $2").toUpperCase();
  if (course !== query.course) return false;
  return !query.group || examRowGroups(text).includes(query.group);
}

export function examRowGroups(text: string) {
  const groups = text.match(/Khối thi \([A-Z]+\d+\):[^|]*?\(([^)]+)\)/i)?.[1];
  return groups?.toUpperCase().split(/[-,\s]+/).filter(Boolean) ?? [];
}

export function examRowDetails(text: string) {
  const fields = new Map(text.split("|").flatMap(part => {
    const field = part.trim().match(/^(.+?)\s*\([A-Z]+\d+\):\s*(.+)$/i);
    return field ? [[normalize(field[1]).trim(), field[2].trim()]] : [];
  }));
  const day = fields.get("ngay thi");
  const time = fields.get("gio thi");
  if (!day || !time || !/\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}/.test(day) || !/\d{1,2}\s*(?::|h|g)\s*\d{2}/i.test(time)) return null;
  return {
    day, time,
    room: fields.get("phong thi") || fields.get("phong"),
    location: fields.get("dia diem thi") || fields.get("dia diem") || fields.get("co so thi") || fields.get("co so"),
    courseName: fields.get("mon thi") || fields.get("ten mon") || fields.get("ten mon thi") || fields.get("ten hoc phan"),
  };
}
