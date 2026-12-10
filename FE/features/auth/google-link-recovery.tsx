"use client";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";

export function GoogleLinkRecovery({ onGoogle, onBack }: { onGoogle: () => Promise<void>; onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const cleanEmail = email.trim();
    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    setEmail(cleanEmail);
    try {
      const response = await fetch(`/api/auth/email-otp/${sent ? "verify-email" : "send-verification-otp"}`, {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify(sent ? {email: cleanEmail, otp: cleanOtp} : {email: cleanEmail, type:"email-verification"}),
      });
      if (!response.ok) throw new Error(
        response.status === 429
          ? "Bạn đã gửi quá nhiều yêu cầu. Vui lòng chờ 1 phút rồi thử lại."
          : sent
            ? "Mã không đúng hoặc đã hết hạn. Hãy gửi lại mã."
            : "Chưa gửi được mã. Vui lòng thử lại sau.",
      );
      if (sent) { setVerified(true); setOtp(""); } else setSent(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Chưa thể xác minh email."); }
    finally { setBusy(false); }
  }
  return <form className="login-form" onSubmit={submit}>
    <h2>Xác minh tài khoản cũ</h2>
    <p>Xác minh email tài khoản đã có, sau đó chọn đúng tài khoản Google cùng email để liên kết và đăng nhập.</p>
    {!verified && <><label className="field"><span>Email tài khoản Google</span><input className="input" type="email" required maxLength={254} autoComplete="email" value={email} readOnly={sent} onChange={event=>setEmail(event.target.value)} /></label>
    {sent && <><p>Mã có hiệu lực 5 phút. Kiểm tra hộp thư và thư rác.</p><label className="field"><span>Mã xác minh</span><input className="input" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={otp} onChange={event=>setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} /></label></>}
    <Button type="submit" disabled={busy}>{busy ? "Đang xử lý…" : sent ? "Xác minh email" : "Gửi mã xác minh"}</Button>
    {sent && <Button type="button" variant="outline" disabled={busy} onClick={()=>{setSent(false);setOtp("");}}>Đổi email hoặc gửi lại mã</Button>}</>}
    {verified && <><p role="status">Email đã được xác minh. Tiếp tục với tài khoản Google cùng email.</p><Button type="button" onClick={()=>void onGoogle()}>Tiếp tục với Google</Button></>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <Button type="button" variant="outline" disabled={busy} onClick={onBack}>Về đăng nhập</Button>
  </form>;
}
