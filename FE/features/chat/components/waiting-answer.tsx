// Mục đích file: Hiển thị trạng thái chờ khi hệ thống đang xử lý câu hỏi.
"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

export function TypingDots() {
  return (
    <span className="typing-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

export function useElapsedSeconds(startedAt?: string) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timestamp = startedAt ? Date.parse(startedAt) : NaN;
    const start = Number.isFinite(timestamp) ? timestamp : Date.now();
    const timer = window.setInterval(
      () => setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000))),
      250,
    );
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return elapsed;
}

export function ProcessingElapsed({ startedAt }: { startedAt: string }) {
  const elapsed = useElapsedSeconds(startedAt);
  return <span className="answer-time">{elapsed}s</span>;
}

export function WaitingAnswer({ onStop }: { onStop: () => void }) {
  const elapsed = useElapsedSeconds();
  return (
    <div className="answer-bubble loading-answer" role="status">
      <div className="waiting-copy">
        <TypingDots />
        <span>
          Mình đang xử lý câu hỏi… <small aria-hidden="true">{elapsed}s</small>
        </span>
      </div>
      <Button variant="outline" onClick={onStop}>
        Dừng chờ
      </Button>
      {elapsed >= 12 && (
        <p className="waiting-detail">
          Câu hỏi cần đối chiếu nguồn hoặc lập kế hoạch có thể mất thêm thời
          gian. Bạn có thể tiếp tục chờ hoặc dừng yêu cầu.
        </p>
      )}
    </div>
  );
}
