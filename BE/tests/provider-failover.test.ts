// Mục đích file: Kiểm thử: Chuyển nhà cung cấp dự phòng khi lỗi xác thực, giới hạn hoặc lỗi dịch vụ.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Agent } from "@mastra/core/agent";
import { z } from "zod";
import { setTimeout as delay } from "node:timers/promises";
import { modelDeadline, withAcademicProvider } from "../rag/model";

// Máy chủ giả lập lỗi nhà cung cấp chính; xác nhận nhà cung cấp dự phòng được gọi.
test("nhà cung cấp dự phòng được thử khi nguồn chính trả lỗi hoặc hết thời gian", async () => {
  let status = 429,
    backupCalls = 0,
    bothFail = false,
    structured = false;
  const server = createServer((req, res) => {
    req.resume();
    if (req.url?.startsWith("/primary/")) {
      if (status === 0) return;
      res.writeHead(status, { "content-type": "application/json" });
      res.end(
        JSON.stringify({ error: { message: "simulated provider failure" } }),
      );
      return;
    }
    backupCalls++;
    if (bothFail) { res.writeHead(429, { "content-type": "application/json" }); res.end(JSON.stringify({error:{message:"quota exhausted"}})); return; }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        id: "test",
        object: "chat.completion",
        created: 1,
        model: "test",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: structured ? JSON.stringify({ reply: "ok" }) : "ok" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("No local port");
    const config = (name: string) => ({
      id: `custom/test` as const,
      url: `http://127.0.0.1:${address.port}/${name}`,
      apiKey: "test",
      api: "chat" as const,
    });
    const agent = new Agent({
      id: "failover-test",
      name: "failover-test",
      instructions: "test",
      model: [
        { model: config("primary"), maxRetries: 0, modelSettings: { timeout: { stepMs: 500 } } },
        { model: config("backup"), maxRetries: 0, modelSettings: { timeout: { stepMs: 3000 } } },
      ],
    });
    for (const code of [401, 429, 503]) {
      status = code;
      const result = await agent.generate("test", {
        modelSettings: { maxRetries: 0 },
        maxSteps: 1,
      });
      assert.equal(result.text, "ok");
    }
    assert.equal(backupCalls, 3);
    status = 0;
    assert.equal((await agent.generate("test", {
      abortSignal: AbortSignal.timeout(1800), modelSettings: { maxRetries: 0 }, maxSteps: 1,
    })).text, "ok");
    assert.equal(backupCalls, 4);
    structured = true;
    const result = await withAcademicProvider("ai", "fixture", AbortSignal.timeout(2500), async (provider, signal) => {
      const single = new Agent({
        id: "structured-fixture", name: "Structured fixture",
        instructions: "Answer from the fixture.", model: [provider], errorProcessorDefaults: false,
      });
      const result = await single.generate("test", {
        abortSignal: signal, maxSteps: 1,
        structuredOutput: { schema: z.object({ reply: z.string() }), jsonPromptInjection: true },
      });
      return result.object;
    }, ["primary", "backup"].map((id) => ({
      id, model: config(id), maxRetries: 0, modelSettings: { timeout: { stepMs: 500 } },
    })));
    assert.deepEqual(result, { reply: "ok" });
    assert.equal(backupCalls, 5);
    bothFail = true; status = 429;
    await assert.rejects(agent.generate("test", { modelSettings: { maxRetries: 0 }, maxSteps: 1 }));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("the draft phase budget does not override the SaveGate fallback deadline", async () => {
  const model = { id: "custom/test" as const, url: "http://127.0.0.1:1", apiKey: "test", api: "chat" as const };
  const tested: number[] = [];
  const result = await withAcademicProvider("ai", "draft_deadline_fixture", modelDeadline(3000), async (provider, signal) => {
    if (provider.id === "primary") throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
    if (provider.id === "reserve") return "verified fallback";
    tested.push(provider.modelSettings.timeout.stepMs);
    await delay(1200, undefined, { signal });
    return "slow gateway";
  }, [
    { id: "primary", model, maxRetries: 0, modelSettings: { timeout: { stepMs: 200 } } },
    { id: "savegate", model, maxRetries: 0, modelSettings: { timeout: { stepMs: 150 } } },
    { id: "reserve", model, maxRetries: 0, modelSettings: { timeout: { stepMs: 200 } } },
  ], 2500);
  assert.deepEqual(tested, [150]);
  assert.equal(result, "verified fallback");
});
