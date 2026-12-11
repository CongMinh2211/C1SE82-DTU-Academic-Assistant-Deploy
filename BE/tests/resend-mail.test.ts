import test from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { mailReady, otpMessage, sendMail } from "../mail";

test("Resend HTTPS accepts only a confirmed provider response and never leaks errors", async () => {
  const previousKey = process.env.RESEND_API_KEY, previousFrom = process.env.EMAIL_FROM;
  const originalFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = "test-only-resend-key";
  process.env.EMAIL_FROM = "DTU <verified@example.test>";
  assert.equal(mailReady({RESEND_API_KEY:"key", EMAIL_FROM:"verified@example.test"}),true);
  assert.equal(mailReady({RESEND_API_KEY:"key", SMTP_FROM:"DTU <verified@example.test>"}),true);
  assert.equal(mailReady({RESEND_API_KEY:"key"}),false);
  let mode = "success";
  globalThis.fetch = (async (url, init) => {
    assert.equal(url,"https://api.resend.com/emails");
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer test-only-resend-key");
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.to,["recipient@example.test"]);
    assert.ok(body.text.includes("123456"));
    assert.ok(!body.html.includes('src="cid:'));
    if (mode === "timeout") throw new Error("private network details");
    return Response.json(mode === "success" ? {id:"provider-id"} : mode === "missing-id" ? {} : {message:"private provider details"}, {status:mode === "rejected" ? 403 : 200});
  }) as typeof fetch;
  try {
    const message = otpMessage("recipient@example.test","123456",true);
    await sendMail(message);
    for (mode of ["rejected","missing-id","timeout"]) {
      await assert.rejects(sendMail(message),error => error instanceof Error && error.message === "Không thể gửi email. Vui lòng thử lại sau.");
    }
  } finally {
    globalThis.fetch=originalFetch;
    if (previousKey===undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY=previousKey;
    if (previousFrom===undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM=previousFrom;
  }
});

test("OTP uses configured SMTP after an explicit Resend sender rejection only", async () => {
  const config = {
    RESEND_API_KEY: "test-resend",
    EMAIL_FROM: "DTU <unverified@example.test>",
    SMTP_HOST: "smtp.example.test",
    SMTP_USER: "sender@example.test",
    SMTP_PASSWORD: "test-only",
    SMTP_FROM: "sender@example.test",
  };
  const previous = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const originalTransport = nodemailer.createTransport;
  Object.assign(process.env, config);
  let sent = 0;
  let rejection = "You can only send testing emails to your own email address.";
  globalThis.fetch = (async () => Response.json(
    { name: "validation_error", message: rejection }, { status: 403 },
  )) as typeof fetch;
  nodemailer.createTransport = (() => ({
    sendMail: async (message: { to: string }) => {
      assert.equal(message.to, "student@example.test");
      sent++;
    },
    close() {},
  })) as unknown as typeof nodemailer.createTransport;
  try {
    const message = otpMessage("student@example.test", "123456");
    await sendMail(message);
    assert.equal(sent, 1);
    rejection = "Unrelated rejected request";
    await assert.rejects(sendMail(message));
    assert.equal(sent, 1);
  } finally {
    globalThis.fetch = originalFetch;
    nodemailer.createTransport = originalTransport;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Gmail REST API exchanges refresh token and sends UTF-8 MIME OTP over HTTPS", async () => {
  const keys = ["GMAIL_REFRESH_TOKEN", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_FROM"] as const;
  const previous = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;
  process.env.GMAIL_REFRESH_TOKEN = "test-refresh";
  process.env.GMAIL_CLIENT_ID = "test-cid";
  process.env.GMAIL_CLIENT_SECRET = "test-csecret";
  process.env.GMAIL_FROM = "DTU Academic Assistant <assistantdtuacademic@gmail.com>";
  assert.equal(mailReady(process.env), true);
  let calls = 0;
  globalThis.fetch = (async (url, init) => {
    calls++;
    if (calls === 1) {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      return Response.json({ access_token: "test-access-token" }, { status: 200 });
    }
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-access-token");
    const body = JSON.parse(String(init?.body)) as { raw: string };
    const decoded = Buffer.from(body.raw, "base64url").toString("utf8");
    assert.ok(decoded.includes("To: student@example.test"));
    assert.ok(decoded.includes("From: DTU Academic Assistant <assistantdtuacademic@gmail.com>"));
    assert.ok(decoded.includes("=?UTF-8?B?"));
    return Response.json({ id: "gmail-msg-1" }, { status: 200 });
  }) as typeof fetch;
  try {
    await sendMail(otpMessage("student@example.test", "654321"));
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
