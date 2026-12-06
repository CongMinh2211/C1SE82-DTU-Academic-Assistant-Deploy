import { EventEmitter } from "node:events";
import type { ChatStage, Message } from "@/lib/contracts";
import { traceDiagnostic } from "./answer-diagnostic";
import { row } from "./db";
import { HttpError } from "./http";

const events = new EventEmitter();
const stages = new Map<string, ChatStage>();

export function notifyChatProgress(messageId: string, stage: ChatStage) {
  if (stages.get(messageId) === stage) return;
  stages.set(messageId, stage);
  events.emit(messageId, stage);
}

export function notifyChatFinished(messageId: string) {
  stages.delete(messageId);
  events.emit(messageId);
}

type StoredReply = Omit<Message, "citations"> & { citations_json: string; trace_reason?: string };

export async function chatEvents(conversation: string, message: string, owner: string, signal: AbortSignal) {
  const readReply = () => row<StoredReply>(
    `SELECT m.id,m.role,m.status,m.created_at,m.trace_id,
      CASE WHEN m.status<>'processing' THEN m.content END content,
      CASE WHEN m.status<>'processing' THEN m.citations_json END citations_json,
      t.reason trace_reason,t.latency_ms response_ms
     FROM messages m JOIN conversations c ON c.id=m.conversation_id
     LEFT JOIN traces t ON t.id=m.trace_id AND t.conversation_id=m.conversation_id
     WHERE m.id=? AND c.id=? AND c.user_id=? AND m.role='assistant' AND c.deleted_at IS NULL`,
    message, conversation, owner,
  );
  if (!await readReply()) throw new HttpError(404, "Không tìm thấy lượt trả lời.");
  let cleanup = () => {};
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let done = false, checking = false, recheck = false;
      const encoder = new TextEncoder();
      const send = (event: string, data: object = {}) => {
        if (!done && !cancelled) controller.enqueue(encoder.encode("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"));
      };
      const end = () => {
        if (done || cancelled) return;
        done = true;
        cleanup();
        controller.close();
      };
      const check = async () => {
        if (done || cancelled) return;
        if (checking) { recheck = true; return; }
        checking = true;
        try {
          const state = await readReply();
          if (state?.status === "processing") {
            send("pending");
            return;
          }
          if (state) {
            const { citations_json, trace_reason, ...reply } = state;
            send("answer", { ...reply, citations: JSON.parse(citations_json), diagnostic: traceDiagnostic(trace_reason).diagnostic });
          }
          send("finished");
          end();
        } catch { end(); }
        finally {
          checking = false;
          if (recheck) { recheck = false; void check(); }
        }
      };
      const update = (stage?: ChatStage) => stage ? send("progress", { stage }) : void check();
      const interval = setInterval(() => void check(), 4000);
      const timeout = setTimeout(end, 55000);
      cleanup = () => {
        clearInterval(interval);
        clearTimeout(timeout);
        events.off(message, update);
        signal.removeEventListener("abort", end);
      };
      events.on(message, update);
      signal.addEventListener("abort", end, { once: true });
      if (signal.aborted) end();
      else {
        const stage = stages.get(message);
        if (stage) update(stage);
        void check();
      }
    },
    cancel() { cancelled = true; cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "private, no-store", "X-Accel-Buffering": "no" } });
}
