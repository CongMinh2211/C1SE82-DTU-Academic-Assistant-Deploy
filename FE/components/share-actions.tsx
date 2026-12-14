"use client";

import { useState } from "react";

export function CopyShareLinkButton() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" className="share-copy-link-btn" onClick={copy}>
      <span aria-hidden="true">{copied ? "✓" : "⧉"}</span>
      <span>{copied ? "Đã sao chép" : "Sao chép liên kết"}</span>
    </button>
  );
}

export function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button
      type="button"
      className="share-msg-copy-btn"
      onClick={copy}
      aria-label="Sao chép nội dung câu trả lời"
    >
      <span aria-hidden="true">{copied ? "✓" : "⧉"}</span>
      <span>{copied ? "Đã chép" : "Sao chép"}</span>
    </button>
  );
}
