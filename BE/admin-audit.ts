// Mục đích file: Đọc và phân trang nhật ký thao tác quản trị để theo dõi thay đổi hệ thống.
import { db, rows, row, audit } from "./db";
import { HttpError } from "./http";
import { diagnosticKinds, type AnswerDiagnosticKind } from "@/lib/answer-diagnostic";
import type { ChatQualityTrace } from "@/lib/chat-quality";
import { buildFailureDiagnosis, traceDiagnostic } from "./answer-diagnostic";

function parseQualityJson(raw: string | null | undefined): Partial<ChatQualityTrace> | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Partial<ChatQualityTrace>;
  } catch {
    return undefined;
  }
}

function parseRetrievalItems(raw: string | null | undefined): { chunkId: string; score?: number }[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is { chunkId: string; score?: unknown } =>
        Boolean(item) && typeof item === "object" && typeof (item as { chunkId?: unknown }).chunkId === "string")
      .map((item) => ({
        chunkId: item.chunkId,
        ...(typeof item.score === "number" && Number.isFinite(item.score) ? { score: item.score } : {}),
      }));
  } catch {
    return [];
  }
}

function summarizeTraceQuality(parsed: Partial<ChatQualityTrace> | undefined) {
  if (!parsed) return undefined;
  const spans = Array.isArray(parsed.spans) ? parsed.spans : [];
  const usage = Array.isArray(parsed.usage) ? parsed.usage : [];
  const sumStage = (stage: "search" | "ai" | "verify") =>
    Math.round(spans.filter((s) => s.stage === stage).reduce((acc, s) => acc + (Number(s.ms) || 0), 0));
  const inputTokens = usage.reduce((acc, u) => acc + (typeof u.inputTokens === "number" ? u.inputTokens : 0), 0);
  const outputTokens = usage.reduce((acc, u) => acc + (typeof u.outputTokens === "number" ? u.outputTokens : 0), 0);
  return {
    searchMs: sumStage("search"),
    aiMs: sumStage("ai"),
    verifyMs: sumStage("verify"),
    ...(parsed.suspectedStage ? { suspectedStage: parsed.suspectedStage } : {}),
    ...(parsed.retrievalDiagnostics?.outcome ? { retrievalOutcome: parsed.retrievalDiagnostics.outcome } : {}),
    matchedDocs: parsed.retrievalDiagnostics?.matchedPublished?.length ?? 0,
    inputTokens,
    outputTokens,
  };
}
export async function reviewAnswer(traceId: string, actorId: string) {
  // Không trả câu trả lời nếu hội thoại gốc đã được người dùng xóa.
  const result = await row<{
    answer: string;
    status: string;
    citations_json: string;
    reason: string | null;
  }>(
    "SELECT m.content AS answer, m.status, m.citations_json, t.reason FROM traces t JOIN conversations c ON c.id=t.conversation_id JOIN messages m ON m.trace_id=t.id AND m.role='assistant' WHERE t.id=? AND c.deleted_at IS NULL",
    traceId,
  );
  if (!result)
    throw new HttpError(404, "Không tìm thấy câu trả lời còn khả dụng.");
  // Không ghi lại nội dung hỏi đáp trong nhật ký truy cập.
  await audit(actorId, "question.answer_viewed", traceId);
  return {
    answer: result.answer,
    status: result.status,
    citations: JSON.parse(result.citations_json || "[]"),
    diagnostic: traceDiagnostic(result.reason).diagnostic,
  };
}

const editableTraceStatuses = new Set([
  "answered",
  "insufficient",
  "clarification",
  "conversation",
  "error",
]);

export async function updateAuditTrace(
  traceId: string,
  actorId: string,
  input: { question?: string; status?: string; answer?: string },
) {
  const existing = await row<{ id: string; question: string; status: string }>(
    "SELECT t.id, t.question, t.status FROM traces t JOIN conversations c ON c.id=t.conversation_id WHERE t.id=? AND c.deleted_at IS NULL",
    traceId,
  );
  if (!existing) throw new HttpError(404, "Không tìm thấy mục lịch sử hỏi đáp.");
  if (input.status !== undefined && !editableTraceStatuses.has(input.status)) {
    throw new HttpError(400, "Trạng thái hỏi đáp không hợp lệ.");
  }
  const nextQuestion = input.question !== undefined ? input.question.trim() : existing.question;
  if (!nextQuestion) throw new HttpError(400, "Câu hỏi không được để trống.");
  const nextStatus = input.status ?? existing.status;
  const changedFields: string[] = [];
  if (input.question !== undefined && nextQuestion !== existing.question) changedFields.push("question");
  if (input.status !== undefined && nextStatus !== existing.status) changedFields.push("status");
  if (input.answer !== undefined) changedFields.push("answer");

  await db().transaction(async () => {
    if (input.question !== undefined || input.status !== undefined) {
      await db()
        .prepare("UPDATE traces SET question=?, status=? WHERE id=?")
        .run(nextQuestion, nextStatus, traceId);
    }
    if (input.answer !== undefined || input.status !== undefined) {
      const assistantMessage = await row<{ id: string; content: string; status: string }>(
        "SELECT id, content, status FROM messages WHERE trace_id=? AND role='assistant' LIMIT 1",
        traceId,
      );
      if (assistantMessage) {
        await db()
          .prepare("UPDATE messages SET content=?, status=? WHERE id=?")
          .run(
            input.answer !== undefined ? input.answer : assistantMessage.content,
            input.status ?? assistantMessage.status,
            assistantMessage.id,
          );
      }
    }
    await audit(actorId, "question.updated", traceId, { fields: changedFields });
  })();

  return { ok: true, id: traceId, question: nextQuestion, status: nextStatus };
}

export async function deleteAuditTrace(traceId: string, actorId: string) {
  const existing = await row<{ id: string }>("SELECT id FROM traces WHERE id=?", traceId);
  if (!existing) throw new HttpError(404, "Không tìm thấy mục lịch sử hỏi đáp.");
  await db().transaction(async () => {
    await db().prepare("DELETE FROM messages WHERE trace_id=?").run(traceId);
    await db().prepare("DELETE FROM traces WHERE id=?").run(traceId);
    await audit(actorId, "question.deleted", traceId);
  })();
  return { ok: true };
}
export async function adminAuditPage(params: URLSearchParams) {
  // Chỉ cho phép hai dạng nhật ký và kiểm tra giới hạn trang, từ khóa, trạng thái.
  const view = params.get("view");
  if (view !== "questions" && view !== "events")
    throw new HttpError(400, "Chế độ nhật ký chưa hợp lệ.");
  const page = Number(params.get("page") || 1),
    q = (params.get("q") || "").trim(),
    status = params.get("status") || "";
  const diagnostic = params.get("diagnostic") || "";
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 100000 ||
    q.length > 200 ||
    (diagnostic !== "" && diagnostic !== "unclassified" && !diagnosticKinds.includes(diagnostic as AnswerDiagnosticKind)) ||
    (status &&
      ![
        "answered",
        "conversation",
        "insufficient",
        "clarification",
        "error",
        "processing",
      ].includes(status))
  )
    throw new HttpError(400, "Bộ lọc nhật ký chưa hợp lệ.");
  // Tên bảng và cột chọn từ giá trị cố định; dữ liệu lọc truyền qua tham số SQL.
  const table = view === "questions" ? "traces" : "audit",
    column = view === "questions" ? "question" : "action",
    clauses: string[] = [],
    values: (string | number | null)[] = [];
  // Không đưa câu hỏi của hội thoại đã xóa vào danh sách quản trị.
  if (view === "questions")
    clauses.push(
      "EXISTS (SELECT 1 FROM conversations c WHERE c.id=traces.conversation_id AND c.deleted_at IS NULL)",
    );
  if (q) {
    clauses.push(`(LOWER(${column}) LIKE ? OR LOWER(id) LIKE ?)`);
    values.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`);
  }
  if (status && view === "questions") {
    clauses.push("status=?");
    values.push(status);
  }
  if (diagnostic && view === "questions") {
    if (diagnostic === "unclassified") {
      clauses.push("COALESCE(reason,'') NOT LIKE 'diag:%' AND status IN ('insufficient','clarification','error')");
    } else {
      clauses.push("reason LIKE ? ESCAPE '!'");
      values.push(`diag:${diagnostic.replaceAll("_", "!_")}:%`);
    }
  }
  const where = clauses.length ? ` WHERE ${clauses.join(" AND ")}` : "";
  // Đếm trước để điều chỉnh trang khi bộ lọc làm giảm số kết quả.
  const total =
    (
      await row<{ n: number }>(
        `SELECT count(*) n FROM ${table}${where}`,
        ...values,
      )
    )?.n || 0;
  const pageSize = 20,
    current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const fields =
    view === "questions"
      ? "id,question,status,model,latency_ms,reason,quality_json,retrieval_json,created_at"
      : "*,(SELECT name FROM user WHERE id=audit.actor_id) actor_name";
  const records = await rows<{
    id: string;
    question?: string;
    status?: string;
    model?: string | null;
    latency_ms?: number | null;
    reason?: string | null;
    quality_json?: string | null;
    retrieval_json?: string | null;
    created_at?: string;
  }>(
    `SELECT ${fields} FROM ${table}${where} ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?`,
    ...values,
    pageSize,
    (current - 1) * pageSize,
  );
  if (view === "events") {
    return {
      view,
      page: current,
      pageSize,
      total,
      traces: [],
      events: records,
    };
  }

  const parsedRecords = records.map((record) => {
    const quality = parseQualityJson(record.quality_json);
    const needsFallback =
      !["answered", "conversation", "processing"].includes(record.status || "") &&
      !quality?.retrievalDiagnostics?.matchedPublished?.length;
    const retrievalItems = needsFallback ? parseRetrievalItems(record.retrieval_json) : [];
    return { record, quality, retrievalItems };
  });

  const fallbackChunkIds = [
    ...new Set(parsedRecords.flatMap((entry) => entry.retrievalItems.map((item) => item.chunkId))),
  ];
  const chunkMeta = new Map<string, { title: string; page: number; pageEnd: number }>();
  for (let i = 0; i < fallbackChunkIds.length; i += 200) {
    const batch = fallbackChunkIds.slice(i, i + 200);
    const placeholders = batch.map(() => "?").join(",");
    const chunkRows = await rows<{ chunk_id: string; page: number; page_end: number; title: string }>(
      `SELECT c.id AS chunk_id, c.page, c.page_end,
              COALESCE(NULLIF(r.title_snapshot, ''), d.title) AS title
       FROM chunks c
       JOIN revisions r ON r.id = c.revision_id
       LEFT JOIN documents d ON d.id = c.document_id
       WHERE c.id IN (${placeholders})
         AND r.status = 'published'
         AND (d.id IS NULL OR d.deleted_at IS NULL)`,
      ...batch,
    );
    for (const r of chunkRows) {
      chunkMeta.set(r.chunk_id, {
        title: r.title,
        page: Number(r.page),
        pageEnd: Number(r.page_end),
      });
    }
  }

  return {
    view,
    page: current,
    pageSize,
    total,
    traces: parsedRecords.map(({ record, quality, retrievalItems }) => {
      const reason = record.reason;
      const rest = {
        id: record.id,
        question: record.question,
        status: record.status,
        model: record.model,
        latency_ms: record.latency_ms,
        created_at: record.created_at,
      };
      const fallbackByTitle = new Map<string, { title: string; pages: Set<number>; score?: number }>();
      for (const item of retrievalItems) {
        const meta = chunkMeta.get(item.chunkId);
        if (!meta) continue;
        const existing = fallbackByTitle.get(meta.title) ?? { title: meta.title, pages: new Set<number>() };
        const end = meta.pageEnd >= meta.page ? Math.min(meta.pageEnd, meta.page + 40) : meta.page;
        for (let p = meta.page; p <= end; p++) {
          if (Number.isInteger(p) && p > 0) existing.pages.add(p);
        }
        if (item.score !== undefined) {
          existing.score = existing.score === undefined ? item.score : Math.max(existing.score, item.score);
        }
        fallbackByTitle.set(meta.title, existing);
      }
      const retrievedFallback = [...fallbackByTitle.values()].map((entry) => ({
        title: entry.title,
        pages: [...entry.pages].sort((a, b) => a - b),
        ...(entry.score !== undefined ? { score: entry.score } : {}),
      }));
      const stageSummary = summarizeTraceQuality(quality);
      const failureDiagnosis = buildFailureDiagnosis({
        status: record.status || "",
        rawReason: reason,
        latencyMs: record.latency_ms,
        quality,
        retrievedFallback,
      });
      return {
        ...rest,
        ...traceDiagnostic(reason),
        ...(stageSummary ? { stageSummary } : {}),
        ...(failureDiagnosis ? { failureDiagnosis } : {}),
      };
    }),
    events: [],
  };
}
