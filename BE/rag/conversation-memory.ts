import { hasSubstantiveCitedReply, type Turn } from "./dialogue";
import { latestCatalogCourse } from "./course-comparison";
import { normalize } from "./parser";
import { questionCohorts } from "./retrieve";

export type ActiveContext = {
  situation?: string;
  cohort?: string;
  major?: string;
  courseType?: string;
  gpa?: string;
};

const TOPIC_SHIFT_RE = /\b(?:doi chu de|chuyen chu de|sang chu de|chu de khac|hoi chuyen khac|hoi viec khac|change topic|new topic)\b/;
const MAJOR_ACRONYM_RE = /\b(htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/;

// Theo dõi bối cảnh đang trao đổi theo thứ tự lượt nói; chi tiết mới ghi đè chi tiết cũ.
export function extractActiveContext(history: Turn[], question: string): ActiveContext {
  const ctx: ActiveContext = {};
  const turns = [...history.filter((t) => t.role === "user").map((t) => t.content), question];
  for (const raw of turns) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalize(trimmed).replace(/[?!.,;]+/g, " ").replace(/\s+/g, " ").trim();
    if (!key) continue;
    // Bỏ qua lượt hỏi lại nguồn để không làm mất ngữ cảnh học vụ đang trao đổi.
    if (/^(?:(?:cho (?:em|minh|toi) )?(?:xin |xem |mo )?)?(?:nguon|trich dan|link|duong dan)(?: o dau| dau| nao| nay| do| vay| a| ban)*$/.test(key)) {
      continue;
    }
    if (TOPIC_SHIFT_RE.test(key)) {
      delete ctx.situation;
      delete ctx.courseType;
      delete ctx.gpa;
    }
    const cohorts = questionCohorts(trimmed);
    if (cohorts.length === 1) {
      ctx.cohort = `K${cohorts[0]}`;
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
    if (/\btu chon\b/.test(key)) ctx.courseType = "môn tự chọn";
    else if (/\bbat buoc\b/.test(key)) ctx.courseType = "môn bắt buộc";

    const explicitGpa = /\b(?:diem|gpa|tich luy)\s*[:=]?\s*([0-3](?:[.,]\d{1,2})|4(?:[.,]0{1,2})?|[0-4])\b/.exec(key)?.[1]
      ?? (/^(?:em|minh|toi|con|vay|the|neu)?[\s,]*(?:diem )?([0-3](?:[.,]\d{1,2})|4(?:[.,]0{1,2})?)(?:\s+(?:thi sao|duoc khong|duoc ko|dat khong|ko|khong))?$/.exec(key)?.[1]);
    if (explicitGpa) {
      ctx.gpa = explicitGpa.replace(",", ".");
    }

    if (/\b(?:rot|truot|no)\s*(?:\d+\s*)?(?:mon|hoc phan)\b|\bhoc lai\b/.test(key)) {
      ctx.situation = "rớt môn";
    } else if (/\b(?:hoc dong thoi|hai chuong trinh|2 chuong trinh|hai nganh|2 nganh|cung luc 2)\b/.test(key)) {
      ctx.situation = "học đồng thời";
    } else if (/\b(?:canh bao hoc vu|buoc thoi hoc)\b/.test(key)) {
      ctx.situation = "cảnh báo học vụ";
    } else if (/\b(?:xet tot nghiep|dieu kien tot nghiep|tot nghiep)\b/.test(key)) {
      ctx.situation = ctx.situation === "rớt môn" ? "rớt môn & tốt nghiệp" : "xét tốt nghiệp";
    } else if (/\bhoc phi\b/.test(key)) {
      ctx.situation = "học phí";
    } else if (/\bdang ky (?:mon|hoc phan|tin chi)\b/.test(key)) {
      ctx.situation = "đăng ký học phần";
    } else if (/\blich thi\b/.test(key)) {
      ctx.situation = "lịch thi";
    }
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
    const profile = /\b(?:toi|em|minh|i am|i study|my programme|k\d{2}|khoa\s*\d{2,4}|nganh|nam\s*[1-6]|hoc dong thoi|hai chuong trinh|diem|gpa|tin chi|rot|truot|no mon|tu chon|bat buoc|toeic|ielts|cmu|psu|pnu|vjj)\b/.test(key);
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
  return {
    ...(Object.keys(activeContext).length ? { activeContext } : {}),
    earlierUserStatements,
    earlierCitedAnswer,
    earlierCitedAnswers,
    latestCatalogCourse: latestCatalogCourse(history),
    citedTurns,
    recent: recent.map((turn, index) => ({
      role: turn.role,
      content: turn.role === "assistant" && (turn.status === "error" || (turn.status === "insufficient" && !hasSubstantiveCitedReply(turn)))
        ? "" : turn.content.slice(0, index >= recent.length - 4 ? 1400 : 550),
    })),
  };
}
