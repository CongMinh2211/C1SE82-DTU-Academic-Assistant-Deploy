// Backend HTTP độc lập: dùng lại handler nghiệp vụ và kiểm tra quyền tại máy chủ.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { getAuth } from "./auth";
import { googleOAuthConfig } from "./google-config";
import { readConversationShare } from "./share";
import { endpoint } from "./http";
import { readFile } from "node:fs/promises";
import { cloudDatabase, pool } from "./db";

if (cloudDatabase()) {
  for (const file of ["008_faq_proposals.sql", "009_faq_review_queue.sql"]) {
    const migration = await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8");
    await pool().query(migration);
  }
}

const port = Number(process.env.API_PORT || 8001);
const server = createServer(async (incoming, outgoing) => {
  // Hủy thao tác đang chạy khi client đóng kết nối, tránh tiếp tục dùng tài nguyên.
  const controller = new AbortController();
  outgoing.on("close", () => { if (!outgoing.writableEnded) controller.abort(); });
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(incoming.headers)) {
      if (Array.isArray(value)) value.forEach(item => headers.append(key, item));
      else if (value !== undefined) headers.set(key, value);
    }
    const url = new URL(incoming.url || "/", process.env.BETTER_AUTH_URL || "http://localhost:3000");
    const method = incoming.method || "GET";
    // Chuyển luồng Node thành Web Request để giữ nguyên bộ giới hạn upload của handler.
    const request = new Request(url, { method, headers, signal: controller.signal, ...(!["GET", "HEAD"].includes(method) ? { body: Readable.toWeb(incoming), duplex: "half" } : {}) } as RequestInit);
    const response = await endpoint(async () => {
      if (url.pathname === "/api/auth/sign-in/email" && method === "POST") {
        const body = await request.clone().json().catch(() => null) as {email?: string} | null;
        if (["admin.google@duytan.edu.vn", "sinhvien.google@duytan.edu.vn"].includes(body?.email?.trim().toLowerCase() || ""))
          return Response.json({error: "Tài khoản đăng nhập nhanh đã ngừng hỗ trợ."}, {status: 403});
      }
      if (url.pathname.startsWith("/api/auth/")) return getAuth().handler(request);
      if (url.pathname === "/api/public/auth-config") return { googleEnabled: !!googleOAuthConfig(), otpEnabled: process.env.EMAIL_OTP_ENABLED === "true", quickGoogleEnabled: false };
      if (url.pathname.startsWith("/api/public/shares/") && method === "GET") return Response.json(await readConversationShare(decodeURIComponent(url.pathname.slice(19))));
      let route: Record<string, unknown>;
      if (url.pathname.startsWith("/api/app/")) route = await import("./routes/app/[...resource]/route");
      else if (url.pathname === "/api/health") route = await import("./routes/health/route");
      else if (url.pathname === "/api/queues/index") route = await import("./routes/queues/index/route");
      else if (url.pathname === "/api/uploads") route = await import("./routes/uploads/route");
      else if (url.pathname === "/api/cron/purge-trash") route = await import("./routes/cron/purge-trash/route");
      else return Response.json({ error: "Không tìm thấy API." }, { status: 404 });
      const handler = route[method];
      return typeof handler === "function" ? handler(request) : Response.json({ error: "Phương thức không hỗ trợ." }, { status: 405 });
    })(request);
    outgoing.statusCode = response.status;
    response.headers.forEach((value, key) => { if (key !== "set-cookie") outgoing.setHeader(key, value); });
    // Giữ riêng từng Set-Cookie; ghép bằng dấu phẩy sẽ làm hỏng phiên đăng nhập.
    const cookies = response.headers.getSetCookie();
    if (cookies.length) outgoing.setHeader("set-cookie", cookies);
    if (response.body) Readable.fromWeb(response.body as never).pipe(outgoing);
    else outgoing.end();
  } catch {
    if (!outgoing.headersSent) { outgoing.statusCode = 500; outgoing.setHeader("content-type", "application/json"); }
    outgoing.end(JSON.stringify({ error: "Dịch vụ tạm thời không khả dụng." }));
  }
});
server.requestTimeout = 180000;
server.headersTimeout = 30000;
server.listen(port, process.env.API_HOST || "127.0.0.1", () => {
  console.log(`Backend sẵn sàng tại cổng ${port}`);
  import("./quick-google").then((m) => m.ensureAuthTables()).catch(() => {});
  if (process.env.RAILWAY_ENVIRONMENT_ID && process.env.DATABASE_URL) {
    void import("./notifications")
      .then(({ wakeFeedbackMailer }) => wakeFeedbackMailer())
      .catch(() => console.warn("feedback_mailer_start_failed"));
    void import("./rag/backfill-document-indexes")
      .then(({ backfillDocumentIndexes }) => backfillDocumentIndexes())
      .then(outcome => console.info("document_index_backfill", JSON.stringify(outcome)))
      .catch(error => console.error("document_index_backfill_failed", error instanceof Error ? error.name : "unknown"));
    void import("./queries/source-audit")
      .then(({ auditVectorCoverage }) => auditVectorCoverage())
      .then(outcome => console.info("rag_vector_coverage", JSON.stringify(outcome)))
      .catch(error => console.error("rag_vector_coverage_failed", error instanceof Error ? error.name : "unknown"));
    const vectorBackfillLimit = Number(process.env.RAG_VECTOR_BACKFILL_LIMIT || 0);
    if (vectorBackfillLimit) void import("./rag/backfill-vectors")
      .then(({ backfillPublishedVectors }) => backfillPublishedVectors(vectorBackfillLimit))
      .then(outcome => console.info("rag_vector_backfill", JSON.stringify(outcome)))
      .catch(error => console.error("rag_vector_backfill_failed", error instanceof Error ? error.name : "unknown"));
    else if (process.env.RAG_RUN_RETRIEVAL_BENCHMARK === "true") void import("./rag/benchmark-retrieval")
      .then(({ benchmarkPublishedRetrieval }) => benchmarkPublishedRetrieval())
      .then(outcome => console.info("rag_retrieval_benchmark", JSON.stringify(outcome)))
      .catch(error => console.error("rag_retrieval_benchmark_failed", error instanceof Error ? error.name : "unknown"));
  }
  if (process.env.IN_PROCESS_INDEX_WORKER === "true") {
    const tick = async () => {
      try { const { runNextJob } = await import("./knowledge"); await runNextJob(); }
      catch (error) { console.error("index_worker_failed", error instanceof Error ? error.name : "unknown"); }
      setTimeout(tick, 5000).unref();
    };
    void tick();
  }
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => server.close());
