import { rows } from "./db";
import { pendingFaqProposals } from "./faq-proposals";
import { faqQuestionKey, faqScopeKey } from "./rag/faq-answer";

type Group = { id: string; question: string; topic: string; aliases: string[]; status: "published" | "pending" };
type Message = { content: string; conversation_id: string; created_at: string };

// Count distinct conversations per group and period, using only approved or
// admin-reviewable variants. Never return arbitrary user text or identifiers.
export function aggregateFaqInsights(groups: Group[], messages: Message[], nowMs: number, days = 30, truncated = false) {
  const start = nowMs - days * 86400_000, previous = start - days * 86400_000;
  const keys = new Map<string, Group>();
  for (const group of groups) for (const phrase of [group.question, ...group.aliases]) {
    const key = faqQuestionKey(phrase);
    if (key && faqScopeKey(phrase) === faqScopeKey(group.question) && !keys.has(key)) keys.set(key, group);
  }
  const counts = new Map<string, { current: Set<string>; previous: Set<string>; variants: Map<string, Set<string>> }>();
  for (const message of messages) {
    const time = Date.parse(message.created_at), key = faqQuestionKey(message.content), group = keys.get(key);
    if (!group || !Number.isFinite(time) || time < previous || time > nowMs) continue;
    const value = counts.get(group.id) ?? { current: new Set<string>(), previous: new Set<string>(), variants: new Map<string, Set<string>>() };
    if (time >= start) {
      value.current.add(message.conversation_id);
      const variant = value.variants.get(key) ?? new Set<string>();
      variant.add(message.conversation_id);
      value.variants.set(key, variant);
    } else value.previous.add(message.conversation_id);
    counts.set(group.id, value);
  }
  const items = groups.flatMap(group => {
    const value = counts.get(group.id);
    if (!value?.current.size) return [];
    const variants = [group.question, ...group.aliases].filter((phrase, i, all) =>
      all.findIndex(other => faqQuestionKey(other) === faqQuestionKey(phrase)) === i)
      .map(phrase => ({ phrase, conversations: value.variants.get(faqQuestionKey(phrase))?.size ?? 0 }))
      .filter(item => item.conversations > 0).sort((a,b) => b.conversations - a.conversations).slice(0, 8);
    return [{ id: group.id, question: group.question, topic: group.topic, status: group.status,
      conversations: value.current.size, previousConversations: value.previous.size, variants }];
  }).sort((a,b) => b.conversations - a.conversations || a.question.localeCompare(b.question));
  return { days, from: new Date(start).toISOString(), to: new Date(nowMs).toISOString(), truncated, items: items.slice(0, 20) };
}

export async function faqInsights(days: number) {
  const window = [7, 30, 90].includes(days) ? days : 30;
  const nowMs = Date.now();
  const [faqs, aliases, proposals, messages] = await Promise.all([
    rows<{ id: string; question: string; topic: string }>("SELECT id,question,topic FROM faqs WHERE status='published'"),
    rows<{ faq_id: string; phrase: string }>("SELECT a.faq_id,a.phrase FROM faq_aliases a JOIN faqs f ON f.id=a.faq_id WHERE f.status='published'"),
    pendingFaqProposals(),
    rows<Message>("SELECT m.content,m.conversation_id,m.created_at FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.role='user' AND c.deleted_at IS NULL AND m.created_at>=? ORDER BY m.created_at DESC LIMIT 10001", new Date(nowMs-window*2*86400_000).toISOString()),
  ]);
  const groups: Group[] = [
    ...faqs.map(f => ({ ...f, aliases: aliases.filter(a => a.faq_id === f.id).map(a => a.phrase), status: "published" as const })),
    ...proposals.map(p => ({ id:p.id, question:p.question, topic:p.topic, aliases:p.aliases, status:"pending" as const })),
  ];
  return aggregateFaqInsights(groups, messages.slice(0, 10000), nowMs, window, messages.length > 10000);
}
