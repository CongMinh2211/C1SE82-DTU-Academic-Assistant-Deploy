import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { getMigrations } from "better-auth/db/migration";

const railway = "https://dtu-academic-assistant.up.railway.app";
const app = "https://app.dtu-academic-assistant.ap.vn";
const callbackPath = "/api/auth/callback/google";

process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-google-relay-"));
delete process.env.DATABASE_URL;
delete process.env.DATABASE_URL_UNPOOLED;
process.env.BETTER_AUTH_URL = railway;
process.env.BETTER_AUTH_SECRET = "test-only-secret-at-least-32-characters-long";
process.env.GOOGLE_CLIENT_ID = "test.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = "test-only";
process.env.EMAIL_OTP_ENABLED = "false";

const { getAuth } = await import("../auth");
const auth = getAuth();
await (await getMigrations(auth.options)).runMigrations();

async function start(origin: string) {
  const response = await auth.handler(new Request(`${railway}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin, "x-forwarded-host": new URL(origin).host },
    body: JSON.stringify({ provider: "google", callbackURL: "/sinh-vien" }),
  }));
  assert.equal(response.status, 200);
  const destination = new URL((await response.json()).url);
  assert.equal(destination.searchParams.get("redirect_uri"), `${railway}${callbackPath}`);
  const state = destination.searchParams.get("state");
  const cookie = response.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  assert.ok(state && cookie);
  return { state, cookie };
}

test("Google callback goes back only to the app host that started the transaction", async ({ mock }) => {
  const { state, cookie } = await start(app);
  const callback = new URL(callbackPath, railway);
  callback.search = new URLSearchParams({ state, code: "test-code", callbackURL: "https://other.example" }).toString();
  const response = await auth.handler(new Request(callback));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  const destination = new URL(response.headers.get("location")!);
  assert.equal(destination.origin, app);
  assert.equal(destination.pathname, callbackPath);
  assert.deepEqual([...destination.searchParams], [["state", state], ["code", "test-code"]]);
  assert.equal(response.headers.has("set-cookie"), false);

  const withoutCookie = await auth.handler(new Request(destination));
  assert.match(withoutCookie.headers.get("location") ?? "", /state_mismatch/);

  const exchange = mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), "https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(String(init?.body));
    assert.equal(body.get("redirect_uri"), `${railway}${callbackPath}`);
    assert.equal(body.get("code"), "test-code");
    assert.ok(body.get("code_verifier"));
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  });
  const withCookie = await auth.handler(new Request(destination, { headers: { cookie } }));
  assert.equal(exchange.mock.callCount(), 1);
  assert.match(withCookie.headers.get("location") ?? "", /invalid_code/);
});

test("A transaction started on Railway does not relay to the app host", async () => {
  const { state } = await start(railway);
  const response = await auth.handler(new Request(`${railway}${callbackPath}?state=${state}&error=access_denied`));
  assert.equal(new URL(response.headers.get("location")!, railway).origin, railway);
});
