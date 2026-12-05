import { normalize } from "./parser";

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
  if (!elapsed && !/\b(?:lich thi|thi mon|ngay thi|exam)\b/.test(q)) return null;
  const match = q.match(/\b((?:[a-z]+-)*[a-z]+)\s*(\d{3})([a-z]+)?\b/);
  if (!match) return null;
  const explicitClass = q.match(/\b(?:lop|khoi)\s+([a-z]+)\b/)?.[1];
  return { course: `${match[1]} ${match[2]}`.toUpperCase(), group: (explicitClass || match[3] || "").toUpperCase(),
    ...examScope(question), ...(elapsed ? { elapsed } : {}) };
}

// Chỉ nối lượt trả lời ngắn về lớp với chủ đề lịch thi gần nhất.
// Một câu hỏi mới về chủ đề khác chấm dứt ngữ cảnh lịch thi.
export function resolveExamQuestion(question: string, history: { role: string; content: string }[]): string | null {
  const direct = examQuery(question);
  if (direct && (!direct.elapsed || (direct.semester && direct.year))) return question;
  const q = normalize(question).trim().replace(/[?.!]+$/, "");
  const elapsed = examElapsedQuestion.test(q) && !/\b(?:capstone|cap ?[12]|tot nghiep|khao sat|phuc khao)\b/.test(q);
  const groupPattern = /^(?:(?:lop|khoi)(?: thi)?\s+)?([a-z]{1,5})$/;
  const coursePattern = /^(?:[a-z]+-)*[a-z]+\s*\d{3}[a-z]*$/i;
  const scopePattern = /^(?:(?:con|vay) )?(?:(?:giai doan|dot(?: thi)?|phase)\s*\d+|tuan\s*\d{1,2}(?:\s*[-–—]+\s*\d{1,2})?|(?:hoc k[yi]|hk|semester)\s*(?:iii|ii|i|[123])(?:\s+20\d{2}\s*[-–/]\s*20\d{2})?)(?:\s+(?:lop|khoi)(?: thi)?\s+[a-z]{1,5})?(?:\s+co lich(?: thi)? khong)?$/;
  const groupFrom = (text: string) => groupPattern.exec(text)?.[1] ?? /\b(?:lop|khoi)(?: thi)?\s+([a-z]{1,5})\b/.exec(text)?.[1];
  let group = direct?.group || groupFrom(q);
  let course = direct?.course || (coursePattern.test(q) ? question : undefined);
  let scope = examScope(q);
  if (!group && !course && !elapsed && !scopePattern.test(q)) return null;
  for (const turn of [...history].reverse()) {
    if (turn.role !== "user") continue;
    const previous = examQuery(turn.content);
    if (previous) {
      const carry = (key: keyof typeof scope) => scope[key] ?? previous[key];
      const selectedGroup = group || ((!course || course === previous.course) && previous.group);
      return [
        "lịch thi", course || previous.course, selectedGroup && `lớp ${selectedGroup}`,
        carry("semester") && `học kỳ ${carry("semester")}`, carry("year"),
        !scope.weeks && carry("phase") && `giai đoạn ${carry("phase")}`,
        !scope.phase && carry("weeks") && `tuần ${carry("weeks")}`,
        elapsed && "đã thi chưa",
      ].filter(Boolean).join(" ");
    }
    const earlier = normalize(turn.content).trim().replace(/[?.!]+$/, "");
    if (!groupPattern.test(earlier) && !scopePattern.test(earlier) && !coursePattern.test(earlier) && !examElapsedQuestion.test(earlier)) break;
    if (!course) group ??= groupFrom(earlier);
    if (coursePattern.test(earlier)) course ??= turn.content;
    const olderScope = examScope(earlier);
    scope = {
      semester: scope.semester ?? olderScope.semester, year: scope.year ?? olderScope.year,
      phase: scope.phase ?? (scope.weeks ? undefined : olderScope.phase),
      weeks: scope.weeks ?? (scope.phase ? undefined : olderScope.weeks),
    };
  }
  return direct ? question : null;
}

export function matchesExamRow(text: string, query: NonNullable<ReturnType<typeof examQuery>>) {
  const course = text.match(/Mã môn \([A-Z]+\d+\):\s*([^|]+)/i)?.[1].trim().toUpperCase();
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
