import type { Turn } from "./dialogue";
import { normalize } from "./parser";

// Preserve speaker and chronology. Quotes are context, never evidence of university policy.
export function conversationMemory(history: Turn[], question: string) {
  const recent = history.slice(-12);
  const words = (s: string) => new Set(normalize(s).match(/[a-z0-9]{3,}/g));
  const relevant = words([question, ...recent.filter(t => t.role === "user").slice(-2).map(t => t.content)].join(" "));
  const earlier = history.slice(0, Math.max(0, history.length - 12));
  const seen = new Set<string>();
  const ranked = earlier.flatMap((t, index) => {
    if (t.role !== "user" || !t.content.trim()) return [];
    const quote = t.content.trim().slice(0, 400);
    const key = normalize(quote);
    if (seen.has(key)) return [];
    seen.add(key);
    const overlap = [...words(key)].filter(word => relevant.has(word)).length;
    const profile = /\b(?:toi|em|minh|i am|i study|my programme)\b/.test(key);
    return [{ turn: index + 1, quote, score: overlap + (profile ? 3 : 0) }];
  });
  const earlierUserStatements = ranked.sort((a, b) => b.score - a.score || b.turn - a.turn)
    .slice(0, 9).sort((a, b) => a.turn - b.turn).map(({ turn, quote }) => ({ turn, quote }));
  return {
    earlierUserStatements,
    recent: recent.map(({ role, content }) => ({ role, content: content.slice(0, 1600) })),
  };
}
