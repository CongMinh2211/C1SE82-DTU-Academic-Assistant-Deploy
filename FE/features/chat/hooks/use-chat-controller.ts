// Mục đích file: Điều phối trạng thái chat, bản nháp, gửi câu hỏi và tải lịch sử hội thoại.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { routes } from "@/lib/routes";

import { api, useResource } from "@/lib/api-client";
import { conversationText } from "@/lib/conversation-export";
import type { ChatStage, Conversation, Message } from "@/lib/contracts";
import { useApp } from "@/components/app-provider";
import { takePendingQuestion, sessionStore } from "@/lib/pending-question";

function subscribeDraft(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("dtu-draft", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("dtu-draft", callback);
  };
}
const emptyDraft = () => "";
// Quản lý bản nháp, trạng thái gửi câu hỏi, lịch sử và thao tác xem nguồn trên màn hình chat.
export function useChatController(web: boolean, voiceMode = false, onVoiceRequest?: (id: string | null) => void) {
  const params = useSearchParams(),
    router = useRouter(),
    { notify, user, showModal, closeModal } = useApp();
  const cid = params.get("c"),
    q = params.get("q") || "";
  const resource = useResource<Conversation>(
    cid ? `conversations/${cid}` : null,
  );
  const [local, setLocal] = useState<Conversation | null>(null),
    [draft, setDraft] = useState<{ key: string; value: string } | null>(null),
    [pending, setPending] = useState(""),
    [busy, setBusy] = useState(false),
    [sourceMessageId, setSourceMessageId] = useState<string | null>(null),
    [sourceReveal, setSourceReveal] = useState(0),
    [error, setError] = useState(""),
    [progress, setProgress] = useState<{ id: string; stage: ChatStage }>();
  const controller = useRef<AbortController | null>(null),
    inFlight = useRef(false),
    autoAsked = useRef(""),
    active = useRef(false),
    context = useRef(cid),
    bottom = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null);
  const attempt = useRef<{
    question: string;
    conversation: string | null;
    id: string;
  } | null>(null);
  const draftKey = `dtu-draft:${user?.id || ""}:${cid || "new"}`;
  const readDraft = useCallback(() => {
    try {
      return sessionStorage.getItem(draftKey) || "";
    } catch {
      return "";
    }
  }, [draftKey]);
  const savedDraft = useSyncExternalStore(
    subscribeDraft,
    readDraft,
    emptyDraft,
  );
  const input = draft?.key === draftKey ? draft.value : savedDraft;
  const setInput = useCallback(
    (value: string) => setDraft({ key: draftKey, value }),
    [draftKey],
  );
  const remote = resource.data?.id === cid ? resource.data : null;
  const submitted = local?.id === cid ? local : null;
  const conversation = remote && (!submitted ||
    (remote.messages?.length ?? 0) >= (submitted.messages?.length ?? 0))
    ? remote : submitted;
  const processing = conversation?.messages?.at(-1)?.status === "processing";
  const pendingId = processing ? conversation?.messages?.at(-1)?.id : undefined;
  const { refresh, setData } = resource;
  useEffect(() => {
    if (!pendingId || !cid) return;
    const update = () => void refresh();
    let timer: number | undefined;
    const fallback = () => {
      if (timer === undefined) timer = window.setInterval(update, 1700);
      update();
    };
    const source = typeof EventSource === "function"
      ? new EventSource('/api/app/conversations/' + encodeURIComponent(cid) + '/events/' + encodeURIComponent(pendingId)) : null;
    if (source) {
      let received = false;
      source.addEventListener("progress", event => {
        try {
          const { stage } = JSON.parse(event.data);
          if (["understanding", "searching", "drafting", "verifying", "saving"].includes(stage))
            setProgress({ id: pendingId, stage });
        } catch { /* The persisted reply can still be fetched. */ }
      });
      source.addEventListener("answer", event => {
        try {
          const message = JSON.parse(event.data) as Message;
          if (message.id !== pendingId || message.role !== "assistant" || message.status === "processing") return;
          received = true;
          setData(current => current?.id === cid && current.messages?.some(m => m.id === pendingId)
            ? { ...current, messages: current.messages.map(m => m.id === pendingId ? message : m) } : current);
          // On reconnect the pending conversation may still be from the local POST response.
          update();
        } catch { fallback(); }
      });
      source.addEventListener("finished", () => { source.close(); if (!received) fallback(); });
      source.onerror = () => { source.close(); fallback(); };
    } else fallback();
    window.addEventListener("focus", update);
    return () => { source?.close(); window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, [pendingId, cid, refresh, setData]);
  const lastAnswer = conversation?.messages?.findLast(
    (m) => m.role === "assistant" && m.status !== "processing",
  );
  const sourceAnswer =
    conversation?.messages?.find((m) => m.id === sourceMessageId) ||
    conversation?.messages?.findLast(
      (m) => m.role === "assistant" && m.citations.length > 0,
    ) ||
    lastAnswer;
  const lastQuestion = conversation?.messages?.findLast(
    (m) => m.role === "user",
  )?.content;
  const sourceIndex =
    conversation?.messages?.findIndex((m) => m.id === sourceAnswer?.id) ?? -1;
  const sourceQuestion = conversation?.messages
    ?.slice(0, sourceIndex)
    .findLast((m) => m.role === "user")?.content;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    context.current = cid;
  }, [cid]);
  useEffect(() => {
    if (textarea.current) {
      textarea.current.style.height = "auto";
      textarea.current.style.height = `${Math.min(160, Math.max(48, textarea.current.scrollHeight))}px`;
    }
  }, [input]);
  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    bottom.current?.scrollIntoView({
      behavior: reduce ? "instant" : "smooth",
      block: "nearest",
    });
  }, [conversation?.messages?.length, busy]);
  const send = useCallback(
    async (text: string) => {
      // Không gửi câu hỏi trống hoặc gửi trùng khi yêu cầu trước còn đang chạy.
      const question = text.trim();
      if (!question || inFlight.current || processing || !user?.id) return;
      inFlight.current = true;
      const origin = cid;
      setBusy(true);
      setPending(question);
      setInput("");
      setError("");
      controller.current = new AbortController();
      // Giữ requestId khi thử lại cùng lượt hỏi để máy chủ tránh lưu tin nhắn trùng.
      if (
        attempt.current?.question !== question ||
        attempt.current.conversation !== cid
      )
        attempt.current = {
          question,
          conversation: cid,
          id: crypto.randomUUID(),
        };
      if (voiceMode) onVoiceRequest?.(attempt.current.id);
      try {
        const value = await api<Conversation>("chat", {
          method: "POST",
          body: JSON.stringify({
            question,
            ...(cid ? { conversationId: cid } : {}),
            requestId: attempt.current.id,
            useWeb: voiceMode ? false : web,
            documentOnly: voiceMode,
            background: !voiceMode,
          }),
          signal: controller.current.signal,
        });
        // Bỏ kết quả cũ nếu người dùng đã rời màn hình hoặc chuyển sang hội thoại khác.
        if (!active.current || context.current !== origin) return;
        try {
          sessionStorage.removeItem(draftKey);
          window.dispatchEvent(new Event("dtu-draft"));
        } catch {}
        setLocal(value);
        if (origin) setData(value);
        attempt.current = null;
        setSourceMessageId(null);
        router.replace(`${routes.chat}?c=${value.id}`);
      } catch (e) {
        if (voiceMode) onVoiceRequest?.(null);
        // Trả câu hỏi về ô nhập khi lỗi để người dùng không phải gõ lại.
        if (!active.current || context.current !== origin) return;
        setInput(question);
        setError(
          e instanceof Error && e.name === "AbortError"
            ? "Đã dừng chờ. Bạn có thể xem trạng thái trong lịch sử."
            : e instanceof Error
              ? e.message
              : "Không thể gửi câu hỏi. Bạn có thể thử lại.",
        );
      } finally {
        inFlight.current = false;
        controller.current = null;
        if (active.current) {
          setBusy(false);
          setPending("");
        }
      }
    },
    [cid, web, voiceMode, onVoiceRequest, router, draftKey, setInput, setData, processing, user?.id],
  );
  useEffect(() => {
    if (cid || q || !user?.id || inFlight.current) return;
    const queued=takePendingQuestion(sessionStore());
    if (!queued) return;
    // Chỉ chạy trong trang chat đã xác thực; giữ bản nháp nếu kết nối hoặc AI thất bại.
    try { sessionStorage.setItem(draftKey,queued.question); } catch {}
    attempt.current={question:queued.question,conversation:null,id:queued.id};
    void send(queued.question);
  }, [cid,q,user?.id,draftKey,send]);
  useEffect(() => {
    if (!q) autoAsked.current = "";
    else if (autoAsked.current !== q) {
      autoAsked.current = q;
      void send(q);
    }
  }, [q, send]);
  function exportChat() {
    if (!conversation) return;
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", conversationText(conversation)], {
        type: "text/plain;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `DTU-hoi-thoai-${conversation.id.slice(0, 8)}.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify("Đã xuất hội thoại kèm nguồn thành file TXT.");
  }
  return {
    cid,
    resource,
    conversation,
    busy: busy || processing,
    processingStage: progress?.id === pendingId ? progress?.stage : undefined,
    pending,
    sourceAnswer,
    sourceReveal,
    sourceQuestion,
    input,
    textarea,
    setInput,
    draftKey,
    send,
    controller,
    bottom,
    lastAnswer,
    lastQuestion,
    showModal,
    closeModal,
    setLocal,
    setError,
    error,
    router,
    exportChat,
    setSourceMessageId,
    setSourceReveal,
  };
}
export type ChatController = ReturnType<typeof useChatController>;
