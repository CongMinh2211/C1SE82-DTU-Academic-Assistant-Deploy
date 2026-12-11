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
