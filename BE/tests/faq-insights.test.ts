import test from "node:test";
import assert from "node:assert/strict";
import { aggregateFaqInsights } from "../faq-insights";

test("FAQ trends count distinct conversations and only known variants in matching scope", () => {
  const now = Date.parse("2026-12-16T00:00:00Z");
  const groups = [{ id:"f", question:"K29 học kỳ 2 đăng ký học phần ở đâu?", topic:"Đăng ký học phần", aliases:["dk hp K29 hk2 ở đâu?"], status:"published" as const }];
  const messages = [
    { content:groups[0].question, conversation_id:"a", created_at:"2026-12-10T00:00:00Z" },
    { content:groups[0].aliases[0], conversation_id:"a", created_at:"2026-12-11T00:00:00Z" },
    { content:groups[0].aliases[0], conversation_id:"b", created_at:"2026-12-12T00:00:00Z" },
    { content:groups[0].question, conversation_id:"c", created_at:"2026-11-01T00:00:00Z" },
    { content:"dk hp K30 hk2 ở đâu?", conversation_id:"d", created_at:"2026-12-12T00:00:00Z" },
    { content:"Email cá nhân của tôi là secret@example.com", conversation_id:"e", created_at:"2026-12-12T00:00:00Z" },
  ];
  const result = aggregateFaqInsights(groups,messages,now,30);
  assert.equal(result.items[0].conversations,2);
  assert.equal(result.items[0].previousConversations,1);
  assert.equal(result.items[0].variants.find(v => v.phrase === groups[0].aliases[0])?.conversations,2);
  assert.ok(!JSON.stringify(result).includes("secret@example.com"));
  assert.ok(!JSON.stringify(result).includes('"conversation_id"'));
});
