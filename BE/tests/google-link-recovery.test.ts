import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import nodemailer from "nodemailer";
import { getMigrations } from "better-auth/db/migration";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-google-recovery-"));
delete process.env.DATABASE_URL;
process.env.BETTER_AUTH_SECRET = "test-only-secret-at-least-32-characters-long";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.EMAIL_OTP_ENABLED = "true";
process.env.SMTP_HOST = "smtp.example.test";
process.env.SMTP_USER = "test@example.test";
process.env.SMTP_PASSWORD = "test-only";
let sent = "";
let failDelivery = false;
nodemailer.createTransport = (() => ({sendMail: async (mail:{text:string}) => {if (failDelivery) throw Object.assign(new Error("private smtp details"),{code:"ETIMEDOUT"}); sent=mail.text;}, close(){}})) as unknown as typeof nodemailer.createTransport;
const {getAuth} = await import("../auth");
const auth = getAuth();
await (await getMigrations(auth.options)).runMigrations();
const email = "existing@example.test";
const user = await auth.api.signUpEmail({body:{email,password:"test-password-123456",name:"Existing user"}});
const request = (endpoint:string, body:object) => auth.handler(new Request(`http://localhost:3000/api/auth/email-otp/${endpoint}`, {method:"POST",headers:{"Content-Type":"application/json",Origin:"http://localhost:3000"},body:JSON.stringify(body)}));

test("existing account requires email verification and OTP verifies the same user", async () => {
  assert.equal(auth.options.account?.accountLinking?.requireLocalEmailVerified,true);
  assert.equal(auth.options.account?.accountLinking?.disableImplicitLinking,false);
  assert.deepEqual(auth.options.account?.accountLinking?.trustedProviders,[]);
  assert.equal((await request("send-verification-otp",{email,type:"email-verification"})).status,200);
  const otp = sent.match(/\b\d{6}\b/)?.[0];
  assert.ok(otp);
  assert.notEqual((await request("verify-email",{email,otp:"000000"===otp?"111111":"000000"})).status,200);
  assert.equal((await request("verify-email",{email,otp})).status,200);
  const {db} = await import("../db");
  const verified = await db().prepare("SELECT id,emailVerified FROM user WHERE email=?").get(email) as {id:string;emailVerified:number};
  assert.equal(verified.id,user.user.id);
  assert.ok(verified.emailVerified);
  assert.notEqual((await request("verify-email",{email,otp})).status,200);
});

test("mail delivery failure must not report OTP success", async () => {
  failDelivery = true;
  try {
    const response = await request("send-verification-otp",{email,type:"email-verification"});
    assert.equal(response.status,503);
    assert.ok(!(await response.text()).includes("private smtp details"));
  } finally { failDelivery = false; }
});
