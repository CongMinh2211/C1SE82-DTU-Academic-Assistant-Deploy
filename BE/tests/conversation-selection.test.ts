import test from "node:test";
import assert from "node:assert/strict";
import { conversationMemory, selectedConversationOption } from "../rag/conversation-memory";
import type { Turn } from "../rag/dialogue";

test("a numbered follow-up selects the list item, not an unrelated example", () => {
  const history: Turn[] = [
    { role: "user", content: "Bạn có thể giúp gì?" },
    { role: "assistant", content: "Mình có thể hỗ trợ:\n• Tra cứu thông tin học vụ\n• Soạn email\nVí dụ: học phí K31 ngành 102." },
  ];
  assert.equal(selectedConversationOption(history, "cái 1 đi"), "Tra cứu thông tin học vụ");
  assert.equal(conversationMemory(history, "mục 2 nhé").selectedOption, "Soạn email");
  assert.equal(selectedConversationOption(history, "cái 3 đi"), undefined);
  assert.equal(selectedConversationOption(history, "học phí K31"), undefined);
});
