import { EventEmitter } from "node:events";
import { row } from "./db";
import { HttpError } from "./http";

const events = new EventEmitter();
export function notifyChatFinished(messageId: string) {
  events.emit(messageId);
}

// The event contains no chat text. The client fetches the verified, committed answer.
export async function chatEvents(conversation: string, message: string, owner: string, signal: AbortSignal) {
  const status = () => row<{ status: string }>(
    "SELECT m.status FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=? AND c.id=? AND c.user_id=? AND m.role='assistant' AND c.deleted_at IS NULL",
    message, conversation, owner,
  );
  const first = await status();
  if (!first) throw new HttpError(404, "Không tìm thấy lượt trả lời.");
  let cleanup = () => {};
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let done = false;
      const send = (event: string) => controller.enqueue(new TextEncoder().encode(`event: ${event}\ndata: {}\n\n`));
      const end = () => {
        if (done || cancelled) return;
        done = true;
        cleanup();
        controller.close();
      };
      const finish = () => { if (!done && !cancelled) { send("finished"); end(); } };
      const check = async () => {
        try {
          if ((await status())?.status !== "processing") finish();
          else if (!done && !cancelled) send("pending");
        } catch { end(); }
      };
      const interval = setInterval(() => void check(), 10000);
      const timeout = setTimeout(end, 55000);
      cleanup = () => {
        clearInterval(interval);
        clearTimeout(timeout);
        events.off(message, finish);
        signal.removeEventListener("abort", end);
      };
      events.on(message, finish);
      signal.addEventListener("abort", end, { once: true });
      if (signal.aborted) end();
      else if (first.status !== "processing") finish();
      else { send("pending"); void check(); }
    },
    cancel() { cancelled = true; cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-store", "X-Accel-Buffering": "no" } });
}
