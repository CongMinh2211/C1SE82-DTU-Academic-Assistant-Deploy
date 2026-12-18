import courses from "./reviewed-course-sources.json";
import type { Answer } from "./answer";
import type { Turn } from "./dialogue";
import { normalize } from "./parser";

const catalog = Object.values(courses).flatMap(course => "catalog" in course ? [course.catalog] : []);
const words = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, " ").trim();
const genericWords = new Set(words("hai học phần môn đồ án so sánh đối chiếu và với khác nhau giống điểm gì nào giữa của ngành chương trình chuẩn ở tại DTU có em mình giúp cho nội dung mã số tín chỉ điều kiện tiên quyết về").split(" "));

// Only a comparison fully covered by catalog fields can skip generation. Extra criteria
// (dates, a particular class, tuition, etc.) go through normal retrieval and verification.
export function courseComparison(question: string): Answer | undefined {
  const query = " " + words(question) + " ";
  if (!/ (?:so sanh|doi chieu|khac nhau|giong nhau) /.test(query)) return;
  const rows = catalog.filter(row => [row.name, row.code].some(name => query.includes(" " + words(name) + " ")));
  if (rows.length < 2 || new Set(rows.map(row => row.program)).size !== 1) return;
  const program = rows[0].program;
  // Insist on the programme or exact course codes to avoid assuming a student's major.
  if (!query.includes(words(program).replace(" chuan", "")) && !query.includes(words(program))
      && !rows.every(row => query.includes(" " + words(row.code) + " "))) return;
  const supported = new Set([...genericWords, ...words(program).split(" "), ...rows.flatMap(row => words(row.name + " " + row.code).split(" "))]);
  if (query.trim().split(" ").some(token => !supported.has(token))) return;
  const citations = rows.map((row, i) => ({
    id: String(i+1), chunkId: "web:" + row.url, documentId: "web", revisionId: "web", version: 1,
    title: row.name + " · " + program, section: row.code, page: 1, pageEnd: 1, url: row.url,
    scope: program, quote: row.excerpt, sourceTier: "official" as const,
  }));
  const details = rows.map((row, i) => {
    const requirement = row.prerequisite ? "Học phần tiên quyết là " + row.prerequisite + "." : "Chương trình không ghi học phần tiên quyết.";
    return "**" + row.name + " (" + row.code + ")** · " + row.credits + " tín chỉ. " + row.description + " " + requirement + " [" + (i+1) + "]";
  });
  return { content: ["Theo chương trình " + program + " của DTU,", ...details].join("\n\n"),
    status: "answered", reason: "reviewed_course_comparison", citations, retrieval: [], webStatus: "not_needed" };
}

const courseWords = (value: string) => " " + words(value.replace(/([a-z])(\d{3})\b/gi, "$1 $2")) + " ";
const courseMatches = (value: string) => {
  const key = courseWords(value);
  return catalog.filter(row => key.includes(courseWords(row.code)) || key.includes(courseWords(row.name)));
};
const courseReference = /\b(?:mon|hoc phan) (?:do|nay|ay|tren|vua roi)|\b(?:that|this) (?:course|class|module)\b/;
const courseCode = /\b(?:[a-z]{2,}[-–—])*[a-z]{2,}\s*\d{3}\b/;
const studyIntent = /\b(?:on thi|on tap|lich on|ke hoach on|study plan|revision plan|schedule (?:my )?(?:study|revision))\b/;
const outlineIntent = /\b(?:hoc ve gi|hoc (?:nhung )?gi|noi dung|bao gom|gom (?:nhung )?gi|giang day gi|mo ta (?:hoc phan|mon hoc)|tien quyet|bao nhieu tin chi|outline|syllabus|what (?:does|do) .+ cover|what is .+ about)\b/;

function latestCourse(history: Turn[], allowRevision = false) {
  for (const turn of history.slice(-12).reverse()) {
    if (turn.role === "assistant") {
      const cited = catalog.filter(row => turn.citations?.some(c => c.url === row.url && c.section === row.code));
      if (cited.length === 1 && (!allowRevision || /\b(?:lich|ke hoach) on\b/.test(normalize(turn.content)))) return cited[0];
      continue;
    }
    if (allowRevision) return;
    const matches = courseMatches(turn.content);
    if (matches.length === 1) return matches[0];
    if (!courseReference.test(normalize(turn.content))) return;
  }
}

export function latestCatalogCourse(history: Turn[]) {
  return latestCourse(history)?.code;
}

export function courseTask(question: string, history: Turn[], resolvedQuestion = question): Answer | undefined {
  const q = normalize(question);
  const resolved = normalize(resolvedQuestion);
  // Fees, dates and assessment scope belong to their own sources.
  if (/\b(?:hoc phi|le phi|han nop|ngay thi|gio thi|phong thi|thi phong|thi o dau|thi luc|de thi|trong tam thi|tinh diem|tuition|exam date|exam room)\b/.test(q))
    return;
  const changePlan = /^(?:(?:vay|the|a) )?(?:doi|sua|rut|tang|giam|change|shorten|extend)\b/.test(q) &&
    /\b(?:ngay|days?)\b/.test(q);
  const study = changePlan || studyIntent.test(q) || studyIntent.test(resolved);
  const outline = outlineIntent.test(q) || outlineIntent.test(resolved);
  if (!study && !outline) return;

  const direct = courseMatches(question);
  if (direct.length > 1 || (!direct.length && courseCode.test(q))) return;
  const currentCourse = latestCourse(history, changePlan);
  const chosen = direct[0] ?? ((changePlan || courseReference.test(q) ||
    (resolvedQuestion !== question && courseMatches(resolvedQuestion).length === 1 &&
      courseMatches(resolvedQuestion)[0] === currentCourse)) ? currentCourse : undefined);
  if (!chosen) return;
  // Khi sinh viên ghi rõ mã học phần (VD: CMU-IS 451), tuyệt đối không trả học phần khác mã chỉ vì trùng tên chung ("Capstone 2").
  const explicitCodes = [...q.matchAll(/\b(?:[a-z]{2,}[-–—])*[a-z]{2,}\s*\d{3}\b/g)].map(m => courseWords(m[0]));
  if (explicitCodes.length && !explicitCodes.some(code => code === courseWords(chosen.code))) return;
  const citation = {
    id: "1", chunkId: "web:" + chosen.url + "#" + chosen.code, documentId: "web", revisionId: "web", version: 1,
    title: "Mô tả học phần · " + chosen.name, section: chosen.code, page: 1, pageEnd: 1, url: chosen.url,
    scope: chosen.program, quote: chosen.excerpt, sourceTier: "official" as const,
  };
  const header = "**" + chosen.code + " · " + chosen.name + "**";
  if (!study) {
    const prerequisite = chosen.prerequisite ? "\n\n**Tiên quyết:** " + chosen.prerequisite + " [1]." : "";
    return {
      content: header + " · " + chosen.credits + " tín chỉ [1]\n\n" + chosen.description + " [1]" + prerequisite,
      citations: [citation], retrieval: [], status: "answered", reason: "course_catalog", webStatus: "not_needed",
    };
  }
  const days = Number(/\b(\d{1,2})\s*(?:ngay|days?)\b/.exec(q)?.[1]);
  const minutes = /\b(\d{1,3})\s*phut\s*(?:moi|\/)\s*ngay|\bmoi ngay\s*(\d{1,3})\s*phut/.exec(q);
  if (!("topics" in chosen) || !days || days > 14) return;
  const topics = chosen.topics;
  const focusDays = Math.min(days, topics.length);
  const daysText = Array.from({length: days}, (_, index) => {
    const start = Math.floor(index * topics.length / focusDays);
    const end = Math.floor((index + 1) * topics.length / focusDays);
    const focus = topics.slice(start, end);
    return "**Ngày " + (index + 1) + "** " + (focus.length
      ? focus.map(part => part.title + ". " + part.practice).join(" ")
      : "Làm lại bài thực hành của ngày " + ((index - focusDays) % focusDays + 1) + " với ví dụ mới. Tự chấm và ghi lại phần cần ôn.");
  });
  const duration = minutes ? " · " + (minutes[1] || minutes[2]) + " phút mỗi ngày" : "";
  return {
    content: ["Lịch ôn gợi ý " + days + " ngày cho " + header + duration,
      "Mình chia theo mô tả học phần của DTU [1]. Các bài luyện bên dưới là gợi ý tự học.", ...daysText].join("\n\n"),
    citations: [citation], retrieval: [], status: "answered", reason: "course_revision_plan", webStatus: "not_needed",
  };
}
