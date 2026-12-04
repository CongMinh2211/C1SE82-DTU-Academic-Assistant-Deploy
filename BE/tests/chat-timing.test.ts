import assert from "node:assert/strict";
import test from "node:test";
import { timeChatStage, withChatTiming } from "../rag/chat-timing";

test("chat stages stay per request and include failed operations", async (t) => {
  const info = t.mock.method(console, "info", () => {});
  await Promise.all([
    withChatTiming("first", async (trace) => {
      await timeChatStage("search", "indexed_documents", async () => "evidence");
      await assert.rejects(timeChatStage("ai", "grounded_draft", async () => { throw new Error("provider timeout"); }));
      trace.reason = "fallback";
    }),
    withChatTiming("second", async () => {
      await timeChatStage("verify", "grounded_answer", async () => true);
    }),
  ]);
  const records = info.mock.calls.map(({ arguments: args }) => JSON.parse(String(args[1])));
  const first = records.find(row => row.requestId === "first");
  const second = records.find(row => row.requestId === "second");
  assert.deepEqual(first.spans.map(({ stage, failed }: { stage: string; failed: boolean }) => [stage, failed]), [
    ["search", false], ["ai", true],
  ]);
  assert.deepEqual(second.spans.map(({ stage }: { stage: string }) => stage), ["verify"]);
  assert.equal(first.reason, "fallback");
});
