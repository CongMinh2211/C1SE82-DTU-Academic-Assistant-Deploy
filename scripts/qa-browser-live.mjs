#!/usr/bin/env node
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const DEFAULT_BASE_URL =
  process.env.QA_BASE_URL || "https://app.dtu-academic-assistant.ap.vn";
const DEFAULT_OUT = "test-results/qa-browser-live.json";
const QA_AUTH_CACHE_PATH = "test-results/.qa-auth.json";

function printHelp() {
  console.log(`DTU Academic Assistant — Real-Browser Playwright Live QA

Usage:
  node scripts/qa-browser-live.mjs [options] [baseUrl]

Options:
  --base-url <url>    Target app URL (default: ${DEFAULT_BASE_URL})
  --cookie <value>    Explicit student/user session Cookie header (never logged)
  --cookie-env <VAR>  Env var name containing user session Cookie header
  --out <path>        Structured JSON output path (default: ${DEFAULT_OUT})
  --timeout-ms <ms>   Per-turn UI answer timeout in ms (default: 120000)
  --headed            Launch browser in headed mode (default: headless)
  -h, --help          Show this help and exit
`);
}

function parseArgs(argv) {
  const opts = {
    baseUrl: DEFAULT_BASE_URL,
    cookie: "",
    cookieEnv: "",
    out: DEFAULT_OUT,
    timeoutMs: 120000,
    headed: false,
    help: false,
  };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--base-url") opts.baseUrl = next();
    else if (arg.startsWith("--base-url=")) opts.baseUrl = arg.slice(11);
    else if (arg === "--cookie") opts.cookie = next();
    else if (arg.startsWith("--cookie=")) opts.cookie = arg.slice(9);
    else if (arg === "--cookie-env") opts.cookieEnv = next();
    else if (arg.startsWith("--cookie-env=")) opts.cookieEnv = arg.slice(13);
    else if (arg === "--out") opts.out = next();
    else if (arg.startsWith("--out=")) opts.out = arg.slice(6);
    else if (arg === "--timeout-ms") opts.timeoutMs = Number(next());
    else if (arg.startsWith("--timeout-ms="))
      opts.timeoutMs = Number(arg.slice(13));
    else if (arg === "--headed") opts.headed = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else rest.push(arg);
  }
  if (rest[0]) opts.baseUrl = rest[0];
  opts.baseUrl = opts.baseUrl.replace(/\/+$/, "");
  new URL(opts.baseUrl);
  return opts;
}

function normalizeVi(input) {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function digitsOnly(input) {
  return String(input || "").replace(/[.,\s]/g, "");
}

function countScriptChars(text, regex) {
  return (String(text || "").match(regex) || []).length;
}

function resolveCookie(direct, envName) {
  if (direct && direct.trim()) return direct.trim();
  if (envName && process.env[envName]) return process.env[envName].trim();
  return "";
}

async function readQaAuthCache(baseUrl) {
  try {
    const raw = JSON.parse(await readFile(QA_AUTH_CACHE_PATH, "utf8"));
    if (raw && typeof raw === "object") {
      if (raw.byOrigin && typeof raw.byOrigin[baseUrl] === "object") {
        return raw.byOrigin[baseUrl];
      }
      if (typeof raw.email === "string" && typeof raw.password === "string") {
        if (!raw.baseUrl || raw.baseUrl === baseUrl) return raw;
      }
    }
  } catch {
    // Missing or unreadable cache; fall back to sign-up.
  }
  return null;
}

async function writeQaAuthCache(baseUrl, entry) {
  let root = { byOrigin: {} };
  try {
    const existing = JSON.parse(await readFile(QA_AUTH_CACHE_PATH, "utf8"));
    if (existing && typeof existing === "object") {
      if (existing.byOrigin && typeof existing.byOrigin === "object") {
        root = existing;
      } else if (existing.email && existing.password) {
        root = {
          byOrigin: {
            [existing.baseUrl || baseUrl]: {
              email: existing.email,
              password: existing.password,
              ...(existing.cookie ? { cookie: existing.cookie } : {}),
            },
          },
        };
      }
    }
  } catch {
    // Start a fresh cache file.
  }
  root.byOrigin[baseUrl] = {
    email: entry.email,
    password: entry.password,
    ...(entry.cookie ? { cookie: entry.cookie } : {}),
  };
  await mkdir(path.dirname(QA_AUTH_CACHE_PATH), { recursive: true });
  await writeFile(QA_AUTH_CACHE_PATH, JSON.stringify(root, null, 2), {
    mode: 0o600,
  });
}

async function applyCookieHeaderToContext(context, baseUrl, cookieHeader) {
  const parsedUrl = new URL(baseUrl);
  const cookies = [];
  for (const part of String(cookieHeader || "").split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!name || !value) continue;
    cookies.push({
      name,
      value,
      url: baseUrl,
      secure: parsedUrl.protocol === "https:",
    });
  }
  if (cookies.length > 0) await context.addCookies(cookies);
}

async function serializeContextCookies(context, baseUrl) {
  const cookies = await context.cookies(baseUrl);
  return cookies.map((c) => `${c.name}=${c.value}`).join("; ");
}

async function authenticateBrowserSession(
  context,
  page,
  baseUrl,
  explicitCookie,
) {
  if (explicitCookie) {
    await applyCookieHeaderToContext(context, baseUrl, explicitCookie);
    return;
  }

  const cached = await readQaAuthCache(baseUrl);
  if (cached?.cookie) {
    try {
      const me = await fetch(`${baseUrl}/api/app/me`, {
        headers: { Origin: new URL(baseUrl).origin, Cookie: cached.cookie },
        signal: AbortSignal.timeout(15000),
      });
      if (me.status === 200) {
        await applyCookieHeaderToContext(context, baseUrl, cached.cookie);
        return;
      }
    } catch {
      // Fall through to credential sign-in or fresh sign-up.
    }
  }

  if (cached?.email && cached?.password) {
    await page.goto(`${baseUrl}/dang-nhap`, { waitUntil: "domcontentloaded" });
    await page.locator('input[name="email"]').fill(cached.email);
    await page.locator('input[name="password"]').fill(cached.password);
    await page.locator('button[type="submit"]').click();
    const signedIn = await page
      .waitForURL("**/sinh-vien**", { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (signedIn) {
      await writeQaAuthCache(baseUrl, {
        email: cached.email,
        password: cached.password,
        cookie: await serializeContextCookies(context, baseUrl),
      });
      return;
    }
  }

  const ephemeralEmail = `browser-qa-${randomUUID().slice(0, 12)}@example.test`;
  const ephemeralPassword = `${randomUUID()}${randomUUID()}`;
  await page.goto(`${baseUrl}/dang-ky`, { waitUntil: "domcontentloaded" });
  await page.locator('input[name="name"]').fill("DTU Browser QA");
  await page.locator('input[name="email"]').fill(ephemeralEmail);
  await page.locator('input[name="password"]').fill(ephemeralPassword);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/sinh-vien**", { timeout: 30000 });
  await writeQaAuthCache(baseUrl, {
    email: ephemeralEmail,
    password: ephemeralPassword,
    cookie: await serializeContextCookies(context, baseUrl),
  });
}

async function launchBrowser(headed) {
  if (process.env.BROWSER_CHANNEL) {
    return chromium.launch({
      channel: process.env.BROWSER_CHANNEL,
      headless: !headed,
    });
  }
  try {
    return await chromium.launch({ headless: !headed });
  } catch {
    return chromium.launch({ channel: "chrome", headless: !headed });
  }
}

async function startNewChat(page, baseUrl) {
  const newChatBtn = page.locator("button", { hasText: "Hội thoại mới" }).first();
  if ((await newChatBtn.count()) > 0 && (await newChatBtn.isEnabled())) {
    await newChatBtn.click();
  } else {
    await page.goto(`${baseUrl}/sinh-vien/hoi-dap`, {
      waitUntil: "domcontentloaded",
    });
  }
  await page.locator(".chat-composer textarea").waitFor({ state: "visible" });
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".answer-bubble").length === 0 &&
      !document.querySelector(".chat-composer textarea")?.hasAttribute("disabled"),
    null,
    { timeout: 15000 },
  );
}

async function askInBrowser(page, question, timeoutMs) {
  const started = Date.now();
  const beforeCount = await page.locator(".answer-bubble").count();
  const composer = page.locator(".chat-composer textarea");
  const submit = page.locator('.chat-composer button[type="submit"]');
  await composer.fill(question);
  await submit.click();

  await page.waitForFunction(
    (expectedMinCount) => {
      const bubbles = document.querySelectorAll(".answer-bubble");
      if (bubbles.length <= expectedMinCount) return false;
      const last = bubbles[bubbles.length - 1];
      const stillProcessing = last.querySelector('.answer-progress[role="status"]');
      const hasAnswerText = last.querySelector(".answer-text");
      const textarea = document.querySelector(".chat-composer textarea");
      const busy = textarea?.hasAttribute("disabled");
      return !stillProcessing && !!hasAnswerText && !busy;
    },
    beforeCount,
    { timeout: timeoutMs },
  );

  const lastBubble = page.locator(".answer-bubble").last();
  const badge = lastBubble.locator(".answer-progress .badge").first();
  const badgeText = ((await badge.textContent().catch(() => "")) || "").trim();
  const badgeClass = ((await badge.getAttribute("class").catch(() => "")) || "").trim();
  const bubbleClass = ((await lastBubble.getAttribute("class").catch(() => "")) || "").trim();
  const answerText = (await lastBubble.locator(".answer-text").first().innerText()).trim();
  const inlineCitationsCount = await lastBubble.locator(".inline-citation").count();
  const showSourcesBtn = lastBubble.locator("button.show-answer-sources").first();
  const showSourcesCount = await showSourcesBtn.count();
  const formErrors = await page.locator('.form-error[role="alert"]').count();

  let sourceCardsCount = 0;
  if (showSourcesCount > 0) {
    await showSourcesBtn.click();
    await page.locator("details.source-evidence[open]").waitFor({
      state: "visible",
      timeout: 5000,
    });
    sourceCardsCount = await page
      .locator("details.source-evidence .citation-card")
      .count();
  }

  return {
    badgeText,
    badgeClass,
    bubbleClass,
    answerText,
    inlineCitationsCount,
    showSourcesCount,
    sourceCardsCount,
    formErrors,
    latencyMs: Date.now() - started,
  };
}

function assertHealthyAnsweredBubble(turn) {
  assert.equal(turn.formErrors, 0, "Unexpected .form-error alert in chat UI");
  assert.ok(
    !turn.badgeClass.includes("tone-red") &&
      !/lỗi hệ thống|không thể xử lý|system error/i.test(turn.badgeText),
    `Unexpected red error badge: "${turn.badgeText}" (${turn.badgeClass})`,
  );
  assert.ok(
    !turn.badgeClass.includes("tone-amber") &&
      !turn.bubbleClass.includes("fallback-answer") &&
      !/không có nguồn|no source|자료 없음|无来源|कोई स्रोत नहीं/i.test(
        turn.badgeText,
      ),
    `Unexpected yellow insufficient badge: "${turn.badgeText}" (${turn.badgeClass})`,
  );
  assert.ok(
    turn.badgeClass.includes("tone-teal"),
    `Expected teal badge, got "${turn.badgeClass}" (${turn.badgeText})`,
  );
  assert.ok(
    turn.inlineCitationsCount > 0 || turn.showSourcesCount > 0,
    "Expected inline citations or View sources button",
  );
  assert.ok(
    turn.sourceCardsCount > 0,
    "Expected citation cards rendered in source drawer",
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const consoleErrors = [];
  const pageErrors = [];
  const http500Errors = [];
  const results = [];

  const browser = await launchBrowser(opts.headed);
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 960 },
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        http500Errors.push({ status: res.status(), url: res.url() });
      }
    });

    const explicitCookie = resolveCookie(opts.cookie, opts.cookieEnv);
    await authenticateBrowserSession(context, page, opts.baseUrl, explicitCookie);

    // Navigate to "/" and follow authenticated redirect to student chat
    await page.goto(`${opts.baseUrl}/`, { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/sinh-vien/hoi-dap**", { timeout: 30000 });
    await page.locator(".chat-composer textarea").waitFor({ state: "visible" });

    const singleChecks = [
      {
        id: "gap-1-exam-deferral",
        question: "Thủ tục hoãn thi hoặc thi ghép như thế nào?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const norm = normalizeVi(turn.answerText);
          assert.ok(
            /hoan thi/.test(norm) && /thi ghep/.test(norm),
            "Expected both hoãn thi and thi ghép",
          );
        },
      },
      {
        id: "gap-2-capstone-1-and-2",
        question:
          "Lịch bảo vệ đồ án Capstone 1 và 2 chuẩn CMU đợt tháng 12/2026 như thế nào?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const norm = normalizeVi(turn.answerText);
          assert.ok(/\bcapstone\s*1\b/.test(norm), "Missing Capstone 1");
          assert.ok(/\bcapstone\s*2\b/.test(norm), "Missing Capstone 2");
        },
      },
      {
        id: "gap-3-academic-calendar",
        question:
          "Khung kế hoạch học tập năm học 2026-2027 của DTU như thế nào?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const norm = normalizeVi(turn.answerText);
          assert.ok(/2026/.test(norm) && /2027/.test(norm), "Missing 2026-2027");
        },
      },
      {
        id: "gap-4-diploma-process",
        question: "Quy trình nhận bằng tốt nghiệp ở DTU như thế nào?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const norm = normalizeVi(turn.answerText);
          assert.ok(
            /bang tot nghiep|nhan bang/.test(norm),
            "Missing diploma collection steps",
          );
        },
      },
      {
        id: "cat07-grade-scale",
        question:
          "Theo Điều 12 của Quy chế đào tạo trong tài liệu, điểm D và F nằm trong khoảng nào? Nêu rõ phạm vi áp dụng.",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const norm = normalizeVi(turn.answerText);
          assert.ok(
            /4(?:[,.]0{1,2})?\s*(?:den|–|-|toi)\s*5[,.]49/.test(norm),
            "Missing grade D range 4.0-5.49",
          );
          assert.ok(/duoi\s*4/.test(norm), "Missing grade F < 4.0");
        },
      },
      {
        id: "ml-en-tuition",
        question:
          "What is the tuition for K31 Software Engineering, code 102, academic year 2026-2027?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          const d = digitsOnly(turn.answerText);
          assert.ok(d.includes("18160000"), "Missing 18,160,000");
          assert.ok(
            /(?:tuition|semester|credit|fee)/i.test(turn.answerText),
            "Expected English answer",
          );
        },
      },
      {
        id: "ml-ko-exam-deferral",
        question: "DTU에서 시험 연기나 추가·합동 시험 절차는 어떻게 되나요?",
        verify(turn) {
          assertHealthyAnsweredBubble(turn);
          assert.ok(
            countScriptChars(
              turn.answerText,
              /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g,
            ) >= 10,
            "Expected >= 10 Hangul characters",
          );
        },
      },
    ];

    for (const item of singleChecks) {
      const started = Date.now();
      try {
        await startNewChat(page, opts.baseUrl);
        const turn = await askInBrowser(page, item.question, opts.timeoutMs);
        item.verify(turn);
        results.push({
          id: item.id,
          passed: true,
          badgeText: turn.badgeText,
          inlineCitationsCount: turn.inlineCitationsCount,
          sourceCardsCount: turn.sourceCardsCount,
          latencyMs: turn.latencyMs,
        });
        console.log(
          JSON.stringify({ id: item.id, passed: true, latencyMs: turn.latencyMs }),
        );
      } catch (error) {
        results.push({
          id: item.id,
          passed: false,
          error: error instanceof Error ? error.message : String(error),
          latencyMs: Date.now() - started,
        });
        console.log(
          JSON.stringify({
            id: item.id,
            passed: false,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    }

    // Multi-turn context pivot / follow-up check
    const multiStarted = Date.now();
    try {
      await startNewChat(page, opts.baseUrl);
      const t1 = await askInBrowser(
        page,
        "Học phí K31 Công nghệ Phần mềm mã 102 năm học 2026-2027 bao nhiêu?",
        opts.timeoutMs,
      );
      assertHealthyAnsweredBubble(t1);
      assert.ok(digitsOnly(t1.answerText).includes("18160000"));

      const t2 = await askInBrowser(page, "Còn K27 thì sao?", opts.timeoutMs);
      assertHealthyAnsweredBubble(t2);
      const d2 = digitsOnly(t2.answerText);
      assert.ok(d2.includes("11520000") && !d2.includes("18160000"));

      const t3 = await askInBrowser(
        page,
        "Nếu rớt môn thì sao?",
        opts.timeoutMs,
      );
      assertHealthyAnsweredBubble(t3);
      const d3 = digitsOnly(t3.answerText);
      assert.ok(!d3.includes("18160000") && !d3.includes("11520000"));

      results.push({
        id: "ctx-multi-turn-pivot",
        passed: true,
        turns: [t1.latencyMs, t2.latencyMs, t3.latencyMs],
        latencyMs: Date.now() - multiStarted,
      });
      console.log(
        JSON.stringify({
          id: "ctx-multi-turn-pivot",
          passed: true,
          latencyMs: Date.now() - multiStarted,
        }),
      );
    } catch (error) {
      results.push({
        id: "ctx-multi-turn-pivot",
        passed: false,
        error: error instanceof Error ? error.message : String(error),
        latencyMs: Date.now() - multiStarted,
      });
      console.log(
        JSON.stringify({
          id: "ctx-multi-turn-pivot",
          passed: false,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }

    await context.close();
  } finally {
    await browser.close();
  }

  const noBrowserErrors =
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    http500Errors.length === 0;
  const passed = results.every((r) => r.passed) && noBrowserErrors;

  const summary = {
    at: new Date().toISOString(),
    baseUrl: opts.baseUrl,
    passed,
    totalCases: results.length,
    passedCases: results.filter((r) => r.passed).length,
    failedCases: results.filter((r) => !r.passed).length,
    consoleErrorCount: consoleErrors.length,
    pageErrorCount: pageErrors.length,
    http500Count: http500Errors.length,
    consoleErrors,
    pageErrors,
    http500Errors,
    results,
  };

  await mkdir(path.dirname(opts.out), { recursive: true });
  await writeFile(opts.out, JSON.stringify(summary, null, 2));
  console.log(
    JSON.stringify({
      passed: summary.passed,
      passedCases: summary.passedCases,
      totalCases: summary.totalCases,
      consoleErrorCount: summary.consoleErrorCount,
      pageErrorCount: summary.pageErrorCount,
      http500Count: summary.http500Count,
      out: opts.out,
    }),
  );
  if (!summary.passed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
