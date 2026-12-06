import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "dtu-completion-stream-"));
process.env.APP_DATA_DIR = dir;
process.env.DATABASE_URL = "";
const { db } = await import("../db");
const { chatEvents, notifyChatFinished, notifyChatProgress } = await import("../chat-events");
const connection = db();
await connection.prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES('thread','owner','QA','2026','2026')").run();
await connection.prepare("INSERT INTO messages(id,conversation_id,role,content,status,created_at) VALUES('turn','thread','assistant','PRIVATE FIXTURE','processing','2026')").run();
test.after(async () => { await connection.close(); await rm(dir,{recursive:true,force:true}); });

test("only the owner gets progress and the committed answer, never the pending draft", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(chatEvents("thread","turn","another-user",signal), /Không tìm thấy/);
  const response = await chatEvents("thread","turn","owner",signal);
  const reader = response.body!.getReader();
  const decode = new TextDecoder();
  assert.match(decode.decode((await reader.read()).value), /event: pending/);
  notifyChatProgress("turn", "searching");
  const progress = decode.decode((await reader.read()).value);
  assert.match(progress, /event: progress[\s\S]*searching/);
  assert.doesNotMatch(progress, /PRIVATE FIXTURE/);
  await connection.prepare("UPDATE messages SET status='answered',content='COMMITTED FIXTURE' WHERE id='turn'").run();
  notifyChatFinished("turn");
  const final = decode.decode((await reader.read()).value) + decode.decode((await reader.read()).value);
  assert.match(final, /event: answer[\s\S]*COMMITTED FIXTURE/);
  assert.match(final, /event: finished/);
  assert.doesNotMatch(final, /PRIVATE FIXTURE/);
  const reconnect = await chatEvents("thread","turn","owner",signal);
  assert.match(await reconnect.text(), /^event: answer/);
});
