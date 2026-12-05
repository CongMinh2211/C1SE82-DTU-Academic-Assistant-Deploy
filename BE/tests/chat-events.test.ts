import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "dtu-completion-stream-"));
process.env.APP_DATA_DIR = dir;
process.env.DATABASE_URL = "";
const { db } = await import("../db");
const { chatEvents, notifyChatFinished } = await import("../chat-events");
const connection = db();
await connection.prepare("INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES('thread','owner','QA','2026','2026')").run();
await connection.prepare("INSERT INTO messages(id,conversation_id,role,content,status,created_at) VALUES('turn','thread','assistant','PRIVATE FIXTURE','processing','2026')").run();
test.after(async () => { await connection.close(); await rm(dir,{recursive:true,force:true}); });

test("only the owner gets a completion event and the stream never includes message content", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(chatEvents("thread","turn","another-user",signal), /Không tìm thấy/);
  const response = await chatEvents("thread","turn","owner",signal);
  const text = response.text();
  await connection.prepare("UPDATE messages SET status='answered' WHERE id='turn'").run();
  notifyChatFinished("turn");
  const body = await text;
  assert.match(body,/event: pending/);
  assert.match(body,/event: finished/);
  assert.doesNotMatch(body,/PRIVATE FIXTURE/);
  const reconnect = await chatEvents("thread","turn","owner",signal);
  assert.match(await reconnect.text(),/^event: finished/);
});
