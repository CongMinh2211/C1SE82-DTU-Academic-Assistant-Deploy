import { hasSubstantiveCitedReply, type Turn } from "./dialogue";
import { latestCatalogCourse } from "./course-comparison";
import { normalize } from "./parser";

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
  return {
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
