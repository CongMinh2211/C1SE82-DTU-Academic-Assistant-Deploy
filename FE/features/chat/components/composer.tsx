// Mục đích file: Nhận câu hỏi, xử lý nhập liệu và gửi yêu cầu từ khung chat.
import { useEffect } from "react";
import { useApp } from "@/components/app-provider";
import { studentCopy } from "@/lib/student-copy";
import { Button } from "@/components/ui";
import { VoiceInput } from "@/components/voice-input";
import { ComposerFrostCorners, ComposerSnowCap } from "@/features/chat/components/chat-snow";

import type { ChatController } from "@/features/chat/hooks/use-chat-controller";
export function ChatComposer({
  input,
  textarea,
  setInput,
  send,
  busy,
  voiceMode = false,
}: Pick<
  ChatController,
  "input" | "textarea" | "setInput" | "send" | "busy"
> & { voiceMode?: boolean }) {
  const { language } = useApp();
  const copy = studentCopy[language];
  // Đồng bộ vị trí thanh nhập chat phía trên bàn phím ảo trên mobile (đặc biệt iOS Safari / WebView).
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return;
    const updateOffset = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.documentElement.style.setProperty("--mobile-keyboard-offset", `${Math.round(offset)}px`);
    };
    updateOffset();
    vv.addEventListener("resize", updateOffset);
    vv.addEventListener("scroll", updateOffset);
    return () => {
      vv.removeEventListener("resize", updateOffset);
      vv.removeEventListener("scroll", updateOffset);
      document.documentElement.style.removeProperty("--mobile-keyboard-offset");
    };
  }, []);
  // Giao diện nhận nội dung; controller chịu trách nhiệm gọi API và quản lý trạng thái.
  return (
    <div className="composer-area">
      <div className="chat-composer-snow-wrap">
        <ComposerSnowCap />
        <form
          className="chat-composer"
          onSubmit={(e) => {
            // Ngăn tải lại trang và chuyển nội dung tới hàm gửi câu hỏi.
            e.preventDefault();
            void send(input);
          }}
        >
          <ComposerFrostCorners />
          <textarea
            ref={textarea}
            value={input}
            rows={1}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              // Enter gửi, Shift+Enter xuống dòng; không gửi khi bộ gõ đang ghép chữ.
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send(input);
              }
            }}
            aria-label={copy.nextQuestion}
            placeholder={busy ? copy.waiting : copy.placeholder}
            maxLength={2500}
            disabled={busy}
            required
          />
          {!voiceMode && <VoiceInput value={input} disabled={busy} onChange={setInput} />}
          <Button
            type="submit"
            aria-label={copy.send}
            // Không cho gửi câu hỏi trống hoặc gửi thêm khi yêu cầu đang chạy.
            disabled={busy || !input.trim()}
          >
            <span>{busy ? copy.sending : copy.send}</span>
            {!busy && <span aria-hidden="true">↑</span>}
          </Button>
        </form>
      </div>
      {(busy || input.length > 2000) && (
        <div className="composer-meta">
          {busy && <span role="status" className="composer-wait-status">{copy.waitDesc}</span>}
          {input.length > 2000 && <small className="input-counter" aria-live="off">{input.length}/2500</small>}
        </div>
      )}
    </div>
  );
}
