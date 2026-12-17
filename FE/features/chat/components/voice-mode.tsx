"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceInput } from "@/components/voice-input";
import type { Message } from "@/lib/contracts";
import { isVoiceLanguage, speechLanguages, type VoiceLanguage } from "@/lib/voice-language";
import { matchingVoice, shouldAutoPlay, speechLanguage, speechLanguageLabel, speechText, splitSpeechChunks } from "@/lib/voice-playback";

type SpeechRate = 0.9 | 1 | 1.15 | 1.3;
const SPEECH_RATES: SpeechRate[] = [0.9, 1, 1.15, 1.3];
const RATE_KEY = "dtu-voice-rate";
const AUTO_PLAY_KEY = "dtu-voice-autoplay";
const AUTO_SEND_KEY = "dtu-voice-autosend";
const MIC_LANG_KEY = "dtu-voice-mic-lang";

type Props = {
  answer?: Message;
  language: string;
  enabled: boolean;
  onEnabledChange: (value: boolean) => void;
  requestId: string | null;
  onHandled: () => void;
  busy: boolean;
  draft: string;
  onDraftChange: (text: string) => void;
  onSend?: (text: string) => void;
};

export function VoiceMode({ answer, language, enabled, onEnabledChange, requestId, onHandled, busy, draft, onDraftChange, onSend }: Props) {
  const [reading, setReading] = useState(false);
  const [paused, setPaused] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [notice, setNotice] = useState("");
  const [rate, setRate] = useState<SpeechRate>(1);
  const [autoPlay, setAutoPlay] = useState(true);
  const [autoSend, setAutoSend] = useState(false);
  const [micLang, setMicLang] = useState<VoiceLanguage>("auto");

  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const playback = useRef(0);
  const rateRef = useRef<SpeechRate>(1);
  const currentChunkRef = useRef(0);
  const speakFromRef = useRef<((startIndex: number) => void) | null>(null);
  const hasAnswer = Boolean(answer && answer.status !== "error" && answer.status !== "processing");
  const targetLang = hasAnswer && answer ? speechLanguage(answer.content, language) : null;
  const text = hasAnswer && answer ? speechText(answer.content, targetLang ?? undefined) : "";

  useEffect(() => {
    try {
      const savedRate = Number(localStorage.getItem(RATE_KEY));
      if (SPEECH_RATES.includes(savedRate as SpeechRate)) {
        setRate(savedRate as SpeechRate);
        rateRef.current = savedRate as SpeechRate;
      }
      const savedAutoPlay = localStorage.getItem(AUTO_PLAY_KEY);
      if (savedAutoPlay === "false") setAutoPlay(false);
      const savedAutoSend = localStorage.getItem(AUTO_SEND_KEY);
      if (savedAutoSend === "true") setAutoSend(true);
      const savedMicLang = localStorage.getItem(MIC_LANG_KEY);
      if (isVoiceLanguage(savedMicLang)) setMicLang(savedMicLang);
    } catch {}
  }, []);

  useEffect(() => {
    setNotice("");
  }, [answer?.id]);

  function updateMicLang(next: VoiceLanguage) {
    setMicLang(next);
    try { localStorage.setItem(MIC_LANG_KEY, next); } catch {}
  }

  function updateRate(next: SpeechRate) {
    setRate(next);
    rateRef.current = next;
    try { localStorage.setItem(RATE_KEY, String(next)); } catch {}
    if (reading && !paused && speakFromRef.current) {
      speakFromRef.current(currentChunkRef.current);
    }
  }

  function updateAutoPlay(next: boolean) {
    setAutoPlay(next);
    try { localStorage.setItem(AUTO_PLAY_KEY, String(next)); } catch {}
  }

  function updateAutoSend(next: boolean) {
    setAutoSend(next);
    try { localStorage.setItem(AUTO_SEND_KEY, String(next)); } catch {}
  }

  const cancel = useCallback(() => {
    playback.current++;
    const current = utterance.current;
    utterance.current = null;
    if (current) {
      current.onstart = current.onend = current.onerror = null;
    }
    window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => cancel, [cancel]);

  function stopReading() {
    cancel();
    setReading(false);
    setPaused(false);
    setNotice("");
  }

  const readAnswer = useCallback(async () => {
    if (!text) return;
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      setNotice("Trình duyệt này chưa hỗ trợ đọc thành tiếng. Bạn có thể xem câu trả lời trong hội thoại.");
      return;
    }
    cancel();
    const attempt = playback.current;
    setReading(true);
    setPaused(false);
    setNotice("Đang chuẩn bị giọng đọc…");
    const targetLanguage = targetLang ?? speechLanguage(text, language);
    const langLabel = speechLanguageLabel(targetLanguage);
    if (!matchingVoice(synth.getVoices(), targetLanguage)) {
      await new Promise<void>((resolve) => {
        const done = () => { window.clearTimeout(timer); synth.removeEventListener("voiceschanged", changed); resolve(); };
        const changed = () => { if (matchingVoice(synth.getVoices(), targetLanguage)) done(); };
        const timer = window.setTimeout(done, 1500);
        synth.addEventListener("voiceschanged", changed);
      });
    }
    if (playback.current !== attempt) return;
    const voice = matchingVoice(synth.getVoices(), targetLanguage);
    if (!voice) {
      setReading(false);
      setPaused(false);
      setNotice(`Thiết bị chưa có giọng đọc ${langLabel} (${targetLanguage}). Hãy thêm giọng ngôn ngữ này trong cài đặt thiết bị hoặc thử trình duyệt khác.`);
      return;
    }

    const chunks = splitSpeechChunks(text);
    if (!chunks.length) {
      setReading(false);
      setPaused(false);
      return;
    }

    const speakChunk = (index: number, runId: number) => {
      if (playback.current !== runId) return;
      if (index >= chunks.length) {
        utterance.current = null;
        speakFromRef.current = null;
        currentChunkRef.current = 0;
        setReading(false);
        setPaused(false);
        setNotice(`Đã đọc xong (${langLabel}). Nhấn Bắt đầu nói để hỏi tiếp.`);
        return;
      }
      currentChunkRef.current = index;
      const current = new SpeechSynthesisUtterance(chunks[index]);
      current.lang = targetLanguage;
      current.voice = voice;
      current.rate = rateRef.current;
      utterance.current = current;
      current.onstart = () => {
        if (playback.current !== runId) return;
        setNotice(chunks.length > 1
          ? `Đang đọc ${langLabel} (${index + 1}/${chunks.length}) · ${rateRef.current}x…`
          : `Đang đọc ${langLabel} · ${rateRef.current}x.`);
      };
      current.onend = () => {
        if (playback.current !== runId) return;
        utterance.current = null;
        speakChunk(index + 1, runId);
      };
      current.onerror = (event) => {
        if (playback.current !== runId || event.error === "interrupted" || event.error === "canceled") return;
        utterance.current = null;
        speakFromRef.current = null;
        setReading(false);
        setPaused(false);
        setNotice("Trình duyệt chưa phát được âm thanh. Nhấn Nghe câu trả lời để thử lại.");
      };
      synth.speak(current);
    };

    speakFromRef.current = (startIndex: number) => {
      cancel();
      const nextRun = playback.current;
      setReading(true);
      setPaused(false);
      speakChunk(startIndex, nextRun);
    };

    speakChunk(0, attempt);
  }, [cancel, text, targetLang, language]);

  function togglePlayback() {
    const synth = window.speechSynthesis;
    if (!reading) {
      void readAnswer();
      return;
    }
    if (paused) {
      synth?.resume();
      setPaused(false);
      setNotice("Đang tiếp tục đọc câu trả lời.");
      return;
    }
    synth?.pause();
    setPaused(true);
    setNotice("Đã tạm dừng đọc.");
  }

  function handleVoiceComplete(fullText: string) {
    if (!autoSend || busy || !onSend) return;
    if (!fullText.trim()) return;
    setNotice("Đã tự động gửi câu hỏi…");
    onSend(fullText);
  }

  useEffect(() => {
    if (!autoPlay || !shouldAutoPlay(enabled, busy, requestId, answer?.id, answer?.status)) return;
    const timer = window.setTimeout(() => {
      onHandled();
      if (!capturing) void readAnswer();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoPlay, enabled, busy, requestId, answer?.id, answer?.status, capturing, onHandled, readAnswer]);

  const badgeText = capturing
    ? "Đang nghe…"
    : paused
      ? "Tạm dừng"
      : reading
        ? "Đang đọc"
        : enabled
          ? autoSend
            ? "Rảnh tay"
            : "Sẵn sàng"
          : "Mở bảng điều khiển";
  const statusText = notice || (busy
    ? "Trợ lý đang xử lý câu hỏi…"
    : !text
      ? "Nhấn Bắt đầu nói để đặt câu hỏi; khi có câu trả lời bạn có thể nghe tại đây."
      : "Sẵn sàng nghe hoặc đọc câu trả lời gần nhất.");

  return <section className="voice-mode" aria-label="Chế độ giọng nói">
    <button type="button" className="voice-mode-toggle" disabled={busy} aria-expanded={enabled} onClick={() => {
      stopReading();
      onHandled();
      onEnabledChange(!enabled);
    }}>
      <span className={`voice-mode-dot${capturing ? " is-listening" : reading && !paused ? " is-reading" : enabled ? " is-active" : ""}`} aria-hidden="true" />
      <span>Chế độ giọng nói</span>
      <span className="voice-mode-badge">{badgeText}</span>
      <span className="voice-mode-chevron" aria-hidden="true">{enabled ? "▾" : "▸"}</span>
    </button>
    {enabled && <div className="voice-mode-content">
      <div className="voice-mode-controls">
        <VoiceInput showLabel micLanguage={micLang} value={draft} onChange={onDraftChange} disabled={busy} onStart={stopReading} onCaptureChange={setCapturing} onComplete={handleVoiceComplete} />
        <select
          className="voice-lang-select"
          aria-label="Ngôn ngữ nhận diện micro"
          value={micLang}
          disabled={busy || capturing}
          onChange={(e) => updateMicLang(e.target.value as VoiceLanguage)}
        >
          <option value="auto">Mic: Tự động (Đa ngôn ngữ)</option>
          {(Object.entries(speechLanguages) as [keyof typeof speechLanguages, (typeof speechLanguages)[keyof typeof speechLanguages]][]).map(([code, meta]) => (
            <option key={code} value={code}>Mic: {meta.label}</option>
          ))}
        </select>
        <div className="voice-mode-actions">
          <button type="button" disabled={(!reading && (!text || busy || capturing))} onClick={togglePlayback}>
            {!reading ? "▶ Nghe câu trả lời" : paused ? "▶ Tiếp tục" : "⏸ Tạm dừng"}
          </button>
          <button type="button" disabled={!reading} onClick={stopReading}>■ Dừng</button>
        </div>
        <div className="voice-speed-group" role="group" aria-label="Tốc độ đọc">
          {SPEECH_RATES.map((option) => (
            <button key={option} type="button" aria-pressed={rate === option} onClick={() => updateRate(option)}>
              {option}x
            </button>
          ))}
        </div>
      </div>
      <div className="voice-mode-footer">
        <div className="voice-mode-options">
          <label className="voice-mode-toggle-option">
            <input type="checkbox" checked={autoPlay} onChange={(e) => updateAutoPlay(e.target.checked)} />
            <span>Tự động đọc</span>
          </label>
          <label className="voice-mode-toggle-option">
            <input type="checkbox" checked={autoSend} onChange={(e) => updateAutoSend(e.target.checked)} />
            <span>Tự gửi sau khi nói</span>
          </label>
        </div>
        <small className="voice-mode-status" role="status">{statusText}</small>
      </div>
    </div>}
  </section>;
}
