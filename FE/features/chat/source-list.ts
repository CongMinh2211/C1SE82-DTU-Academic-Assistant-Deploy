import type { Message } from "../../lib/contracts";

export function recentSources(answer: Message | undefined, messages: Message[] = []) {
  const seen = new Set<string>();
  const result: { citation: Message["citations"][number]; messageId: string }[] = [];
  for (const message of [answer, ...[...messages].reverse()]) {
    if (!message || message.role !== "assistant") continue;
    for (const citation of message.citations) {
      const key = citation.documentId === "web" ? citation.url || citation.title : citation.documentId;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push({citation, messageId: message.id});
      if (result.length === 3) return result;
    }
  }
  return result;
}
