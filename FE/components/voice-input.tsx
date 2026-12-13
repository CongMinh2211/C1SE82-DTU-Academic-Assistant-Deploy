"use client";

import { useEffect, useRef, useState } from "react";
import { speechErrorMessage } from "@/lib/voice-errors";
import { api } from "@/lib/api-client";
import { appendVoiceTranscript, readVoiceTranscript } from "@/lib/voice-transcript";
import { isVoiceLanguage, speechLanguages, type VoiceLanguage } from "@/lib/voice-language";
import { useApp } from "@/components/app-provider";

type SpeechEvent = { results: Parameters<typeof readVoiceTranscript>[0] };
type SpeechEngine = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechEngine; webkitSpeechRecognition?: new () => SpeechEngine };

type Provider = "local" | "gemini" | "browser";
const recordingLimit = 45_000;
const recordingTypes = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm", "audio/wav"];

function canRecordAudio() {
  return typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined";
}

export function VoiceInput({ value, onChange, disabled = false, onStart, onCaptureChange, onComplete, showLabel = false }: {
  value: string; onChange: (value: string) => void; disabled?: boolean; onStart?: () => void;
  onCaptureChange?: (active: boolean) => void; onComplete?: (fullText: string) => void; showLabel?: boolean;
}) {
  const { language, answerLanguage, user } = useApp();
  const languageKey = `dtu:voice-language:${user?.id ?? "guest"}`;
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguage>("auto");
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState("");
  const [provider, setProvider] = useState<Provider | null>(null);
  const preferServer = useRef(false);
  const preferBrowser = useRef(false);
  const [processing, setProcessing] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcription = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const cancelled = useRef(false);
  const captureActive = listening || processing;
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(languageKey); } catch {}
    setVoiceLanguage(isVoiceLanguage(saved) ? saved : "auto");
  }, [languageKey]);
  useEffect(() => { onCaptureChange?.(captureActive); }, [captureActive, onCaptureChange]);
  useEffect(() => () => onCaptureChange?.(false), [onCaptureChange]);
  useEffect(() => {
    alive.current = true;
    let current = true;
    api<{serverEnabled:boolean; provider?:Provider}>("voice-config",{signal:AbortSignal.timeout(5000)})
      .then(config => { if (current) setProvider(config.provider ?? (config.serverEnabled ? "gemini" : "browser")); })
      .catch(() => { if (current) setProvider("browser"); });
    return () => {
      current = false;
      alive.current = false;
      cancelled.current = true;
      if (timer.current) clearTimeout(timer.current);
      transcription.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach(track => track.stop());
    };
  }, []);
  const engine = useRef<SpeechEngine | null>(null);
  const stopEngine = useRef<(() => void) | null>(null);
  const latest = useRef(value);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { latest.current = value; }, [value]);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);
  useEffect(() => () => { const active = engine.current; engine.current = null; active?.abort(); }, []);
  // Tránh tiếp tục nhận giọng nói khi người dùng vừa gửi câu hỏi.
  useEffect(() => {
    if (!disabled) return;
    cancelled.current = true;
    transcription.current?.abort();
    engine.current?.abort();
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, [disabled]);

  function commitTranscript(spoken: string, startValue: string, allowAutoSend = true) {
    const before = latest.current;
    const next = appendVoiceTranscript(before, spoken);
    if (next === before) {
      setMessage(before.length >= 2500 ? "Ô nhập đã đạt giới hạn ký tự." : "Chưa nhận được lời nói rõ ràng.");
      return;
    }
    latest.current = next;
    onChange(next);
    setMessage(next.length >= 2500 ? "Ô nhập đã đạt giới hạn ký tự. Hãy kiểm tra lại nội dung." : "Đã chép lời. Kiểm tra nội dung rồi nhấn Gửi.");
    if (allowAutoSend && before === startValue && next.length < 2500) onCompleteRef.current?.(next);
  }

  // Ghi âm ngắn rồi chuyển thành chữ ở máy chủ; không gửi tự động câu hỏi.
  async function recordOnServer(type: string) {
    if (provider === "gemini") {
      let informed = false;
      try { informed = sessionStorage.getItem("voice-gemini-notice") === "yes"; } catch {}
      if (!informed && !window.confirm("Giọng nói sẽ được gửi tới Google Gemini để chuyển thành chữ. Bạn có muốn tiếp tục?")) {
        const browser = window as SpeechWindow;
        preferBrowser.current = Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition);
        setMessage(preferBrowser.current ? "Nhấn mic lần nữa để thử nhận diện bằng trình duyệt." : "Bạn có thể nhập câu hỏi bằng bàn phím.");
        return;
      }
      try { sessionStorage.setItem("voice-gemini-notice", "yes"); } catch {}
    }
    setMessage("Đang mở micro…");
    setProcessing(true);
    const startValue = latest.current;
    try {
      cancelled.current = false;
      const input = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!alive.current || cancelled.current) { input.getTracks().forEach(track=>track.stop()); return; }
      stream.current = input;
      const recording = new MediaRecorder(input,{mimeType:type});
      recorder.current = recording;
      const chunks: Blob[] = [];
      recording.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recording.onerror = () => {
        cancelled.current = true;
        if (timer.current) clearTimeout(timer.current);
        input.getTracks().forEach(track => track.stop()); stream.current = null;
        if (recording.state !== "inactive") recording.stop();
        else recorder.current = null;
        if (alive.current) { setListening(false); setProcessing(false); setMessage("Không thể ghi âm. Hãy kiểm tra micro và thử lại."); }
      };
      recording.onstop = async () => {
        if (timer.current) clearTimeout(timer.current);
        input.getTracks().forEach(track=>track.stop()); stream.current = null; recorder.current = null;
        if (!alive.current) return;
        setListening(false);
        if (cancelled.current) { setProcessing(false); return; }
        const blob = new Blob(chunks,{type:recording.mimeType || type});
        if (!blob.size || blob.size > 3 * 1024 * 1024) {
          setProcessing(false);
          setMessage("Bản ghi trống hoặc quá lớn. Hãy thử nói ngắn hơn.");
          return;
        }
        setProcessing(true); setMessage("Đang chuyển giọng nói thành chữ…");
        const controller = new AbortController();
        transcription.current = controller;
        try {
          const data = new FormData();
          data.append("audio", blob, "voice");
          data.append("language", voiceLanguage);
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(provider === "local" ? 95000 : 40000)]);
          const result = await api<{text:string}>("voice/transcribe",{method:"POST",body:data,signal});
          if (!alive.current || cancelled.current) return;
          commitTranscript(result.text, startValue);
        } catch (error) {
          preferServer.current = false;
          if (alive.current && !cancelled.current) {
            const browser = window as SpeechWindow;
            preferBrowser.current = Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition);
            const detail = error instanceof Error ? error.message : "Không thể nhận diện. Hãy thử lại.";
            setMessage(preferBrowser.current ? `${detail} Nhấn mic để thử bằng trình duyệt.` : detail);
          }
        }
        finally {
          if (transcription.current === controller) transcription.current = null;
          if (alive.current) setProcessing(false);
        }
      };
      recording.start(); setProcessing(false); setListening(true); setMessage("Đang ghi âm… Nhấn mic để chuyển thành chữ (tối đa 45 giây).");
      timer.current = setTimeout(() => { if (recording.state === "recording") recording.stop(); }, recordingLimit);
    } catch (error) {
      stream.current?.getTracks().forEach(track=>track.stop()); stream.current = null; recorder.current = null;
      if (alive.current && !cancelled.current) setMessage(error instanceof DOMException && error.name === "NotAllowedError" ?
        speechErrorMessage("not-allowed") : "Không thể mở micro. Hãy kiểm tra thiết bị đầu vào rồi thử lại.");
    }
    finally { if (alive.current && !recorder.current) setProcessing(false); }
  }

  function toggle() {
    if (disabled || processing || !provider) return;
    if (recorder.current?.state === "recording") {
      setProcessing(true);
      recorder.current.stop();
      return;
    }
    if (engine.current) { stopEngine.current?.(); return; }
    // Ngắt giọng trợ lý trước khi thu âm lượt mới để micro không nhận lại tiếng loa.
    onStart?.();
    const browser = window as SpeechWindow;
    const Recognition = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    const audioType = canRecordAudio() ? recordingTypes.find(type => MediaRecorder.isTypeSupported(type)) : undefined;
    const serverAvailable = provider !== "browser" && !!audioType;
    const usesServerLanguage = voiceLanguage === "auto" || voiceLanguage === "hi";
    if (serverAvailable && (!Recognition || (!preferBrowser.current && (preferServer.current || usesServerLanguage)))) {
      void recordOnServer(audioType);
      return;
    }
    preferBrowser.current = false;
    cancelled.current = false;
    if (!Recognition) {
      setMessage("Trình duyệt chưa hỗ trợ nhận diện giọng nói. Hãy thử Chrome hoặc Edge.");
      return;
    }
    const selected = voiceLanguage === "auto" ? (answerLanguage === "auto" ? language : answerLanguage) : voiceLanguage;
    const recognition = new Recognition();
    recognition.lang = speechLanguages[selected].locale;
    recognition.continuous = true;
    recognition.interimResults = true;
    const startValue = latest.current;
    let confirmed = "";
    const isCurrent = () => engine.current === recognition && alive.current;
    const finish = (errorMessage?: string) => {
      if (!isCurrent()) return;
      if (timer.current) clearTimeout(timer.current);
      engine.current = null;
      stopEngine.current = null;
      setListening(false);
      setProcessing(false);
      setPreview("");
      if (cancelled.current) { setMessage(""); return; }
      if (confirmed) commitTranscript(confirmed, startValue, !errorMessage);
      else setMessage(errorMessage || "Chưa nhận được câu hoàn chỉnh. Hãy nói lại rồi nhấn mic để dừng.");
    };
    const stop = () => {
      if (!isCurrent()) return;
      if (timer.current) clearTimeout(timer.current);
      setProcessing(true);
      setMessage("Đang chốt chữ…");
      timer.current = setTimeout(() => { finish(); recognition.abort(); }, 3000);
      try { recognition.stop(); } catch { finish(); recognition.abort(); }
    };
    recognition.onstart = () => {
      if (!isCurrent() || cancelled.current) return;
      if (timer.current) clearTimeout(timer.current);
      setMessage(`Đang nghe ${speechLanguages[selected].label}… Nhấn mic để dừng.`);
      timer.current = setTimeout(stop, recordingLimit);
    };
    recognition.onresult = (event) => {
      if (!isCurrent() || cancelled.current) return;
      const spoken = readVoiceTranscript(event.results);
      confirmed = spoken.final;
      setPreview(spoken.preview);
    };
    recognition.onerror = ({ error }) => {
      if (!isCurrent()) return;
      preferServer.current = !cancelled.current && serverAvailable && ["network", "service-not-allowed", "language-not-supported"].includes(error);
      finish(preferServer.current
        ? `${speechErrorMessage(error)} Nhấn mic lần nữa để thử nhận diện qua máy chủ.`
        : speechErrorMessage(error));
    };
    recognition.onend = () => finish();
    engine.current = recognition;
    stopEngine.current = stop;
    setPreview("");
    setListening(true);
    setMessage("Đang khởi động micro…");
    timer.current = setTimeout(() => {
      preferServer.current = serverAvailable;
      finish(serverAvailable ? "Micro chưa bắt đầu nghe. Nhấn mic lần nữa để thử qua máy chủ." : "Micro chưa bắt đầu nghe. Hãy kiểm tra quyền truy cập.");
      recognition.abort();
    }, 12000);
    try { recognition.start(); }
    catch {
      preferServer.current = serverAvailable;
      finish(serverAvailable ? "Không thể bật nhận diện trong trình duyệt. Nhấn mic lần nữa để thử qua máy chủ." : "Không thể bật micro. Hãy kiểm tra quyền truy cập.");
    }
  }

  const label = listening ? "Dừng nghe" : processing ? "Đang xử lý…" : !provider ? "Đang chuẩn bị…" : "Bắt đầu nói";
  return <div className="voice-input">
    <select className="voice-language-select" aria-label="Ngôn ngữ micro" title="Ngôn ngữ micro" value={voiceLanguage} disabled={disabled || captureActive} onChange={event => {
      const next = event.currentTarget.value;
      if (!isVoiceLanguage(next)) return;
      setVoiceLanguage(next);
      preferBrowser.current = preferServer.current = false;
      setMessage("");
      try { localStorage.setItem(languageKey, next); } catch {}
    }}>
      <option value="auto">Tự nhận diện</option>
      {Object.entries(speechLanguages).map(([code, item]) => <option key={code} value={code} lang={code}>{item.label}</option>)}
    </select>
    <button type="button" className={`voice-button${listening ? " is-listening" : ""}`} onClick={toggle} disabled={disabled || processing || !provider} aria-label={showLabel ? label : listening ? "Dừng nhận diện giọng nói" : "Nhập câu hỏi bằng giọng nói"} aria-pressed={listening} title={listening ? "Dừng nghe" : "Nhập bằng giọng nói"}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/></svg>
      {showLabel && <span>{label}</span>}
    </button>
    {(message || preview) && <div className="voice-status">
      <span role="status">{message}</span>
      {preview && <span className="voice-preview" dir="auto" aria-hidden="true">{preview}</span>}
    </div>}
  </div>;
}
