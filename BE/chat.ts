// Mục đích file: Xử lý một lượt chat: xác thực, lưu hội thoại, gọi tra cứu và lưu kết quả cùng trích dẫn.
import { notifyChatFinished, notifyChatProgress } from "./chat-events";
import { z } from "zod";
import { db, row, rows, now, id } from "./db";
import { HttpError, jsonBody, rateLimit, sameOrigin, session } from "./http";

import type { Message } from "@/lib/contracts";
import { attachBankDetails } from "./rag/fee-bank-details";
import { chatTurnTimeoutMs, modelDeadline } from "./rag/model";
import { qualitySnapshot, withChatTiming } from "./rag/chat-timing";
import { diagnoseAnswer, traceDiagnostic, traceWithDiagnostic } from "./answer-diagnostic";
type StoredMessage = Omit<Message, "citations"> & {
  citations_json: string;
  trace_reason: string | null;
};
export async function conversationDetail(
  conversationId: string,
  userId: string,
) {
  // Chỉ tìm hội thoại còn hoạt động của chính người đang đăng nhập.
  const conversation = await row<{
    id: string;
    title: string;
    created_at: string;
    updated_at: string;
  }>(
    "SELECT * FROM conversations WHERE id=? AND user_id=? AND deleted_at IS NULL",
    conversationId,
    userId,
  );
  if (!conversation) throw new HttpError(404, "Không tìm thấy hội thoại.");
  await db().prepare("UPDATE messages SET status='error',content=? WHERE conversation_id=? AND status='processing' AND created_at<?")
    .run("Câu hỏi trước bị gián đoạn. Vui lòng gửi lại.", conversationId, new Date(Date.now() - 150000).toISOString());
  // Khôi phục danh sách citation từ JSON theo đúng thứ tự tin nhắn đã lưu.
  const messages = (
    await rows<StoredMessage>(
      `SELECT m.*, t.latency_ms AS response_ms, t.reason AS trace_reason
       FROM messages m LEFT JOIN traces t ON t.id=m.trace_id AND t.conversation_id=m.conversation_id
       WHERE m.conversation_id=? ORDER BY m.created_at,m.rowid`,
      conversationId,
    )
  ).map(({ citations_json, trace_reason, ...m }) => ({
    ...m,
    citations: JSON.parse(citations_json),
    diagnostic: traceDiagnostic(trace_reason).diagnostic,
  }));
  return { ...conversation, messages };
}
export async function chat(request: Request) {
  // Xác thực người gửi và kiểm tra dữ liệu đầu vào trước khi tạo lượt hỏi.
  sameOrigin(request);
  const { user } = await session(request.headers);
  const input = await jsonBody(
    request,
    z.object({
      question: z.string().trim().min(1).max(2500),
      conversationId: z.string().uuid().optional(),
      requestId: z.string().uuid(),
      useWeb: z.boolean().default(true),
      documentOnly: z.boolean().default(false),
      background: z.boolean().default(false),
      answerLanguage: z.enum(["auto", "vi", "en", "en-GB", "en-AU", "th", "ja", "lo", "hi", "ko", "zh"]).optional(),
    }),
  );
  // requestId giúp thao tác gửi lại không tạo thêm một lượt hỏi trùng lặp.
  const prior = await row<{
    conversation_id: string;
    status: string;
    created_at: string;
  }>(
    "SELECT m.conversation_id,m.status,m.created_at FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=? AND c.user_id=?",
    input.requestId,
    user.id,
  );
  if (prior) {
    // Lần gửi lại lấy trạng thái đã lưu của chính lượt đó.
    if (prior.status === "processing") {
      if (Date.now() - Date.parse(prior.created_at) < 150000)
        return await conversationDetail(prior.conversation_id, user.id);
      await db().prepare("UPDATE messages SET status='error',content=? WHERE id=? AND status='processing'").run("Câu hỏi trước bị gián đoạn. Vui lòng gửi lại.", input.requestId);
      await db().prepare("UPDATE traces SET status='error',reason='interrupted' WHERE id=(SELECT trace_id FROM messages WHERE id=?) AND status='processing'").run(input.requestId);
    }
    return await conversationDetail(prior.conversation_id, user.id);
  }
  // Áp dụng giới hạn theo người dùng sau khi loại các lần gửi lại cùng requestId (miễn giới hạn cho admin).
  if (user.role !== "admin") await rateLimit(`chat:${user.id}`, 40, 3600);
  const conversationId = input.conversationId || id();
  // Chỉ lấy một phần lịch sử của chính người dùng để duy trì ngữ cảnh và giới hạn dữ liệu gửi AI.
  const previous = input.conversationId
    ? (await conversationDetail(conversationId, user.id)).messages
    : [];
  const savedHistory = previous.filter((m) =>
    m.status !== "processing" && m.status !== "error" && m.status !== "partial" && m.diagnostic?.kind !== "partial");
  const history = savedHistory
    .map((m) => ({ role: m.role, content: m.content.slice(0, 3500), citations: m.citations, status: m.status }));
  const gradeDraftHistory = savedHistory.filter((m) => m.role === "user").slice(-16)
    .map((m) => ({ role: "user" as const, content: m.content.slice(0, 3500) }));
  // Lưu câu hỏi và trạng thái đang xử lý trong cùng giao dịch để tránh ghi thiếu lượt chat.
  const traceId = id();
  const duplicateConversationId = await db().transaction(async () => {
    const duplicate = await row<{conversation_id: string}>(
      "SELECT m.conversation_id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=? AND c.user_id=?",
      input.requestId, user.id,
    );
    if (duplicate) return duplicate.conversation_id;
    // Giao dịch khóa thao tác nhận lượt mới trên cả PostgreSQL và SQLite.
    const cutoff = new Date(Date.now() - 150000).toISOString();
    const processing = "FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.role='assistant' AND m.status='processing' AND m.created_at>?";
    if (await row(`SELECT m.id ${processing} AND c.id=? LIMIT 1`, cutoff, conversationId))
      throw new HttpError(409, "Hội thoại này đang xử lý một câu hỏi. Bạn có thể mở hội thoại mới để hỏi việc khác.");
    const maxConcurrent = Math.max(8, Number(process.env.CHAT_MAX_CONCURRENT) || 24);
    if (
      ((
        await row<{
          n: number;
        }>(`SELECT count(*) n ${processing}`, cutoff)
      )?.n || 0) >= maxConcurrent
    )
      throw new HttpError(
        429,
        "Hệ thống đang xử lý nhiều câu hỏi. Vui lòng thử lại sau ít phút.",
      );
    if (((await row<{ n: number }>(`SELECT count(*) n ${processing} AND c.user_id=?`, cutoff, user.id))?.n || 0) >= 2)
      throw new HttpError(429, "Bạn đang xử lý hai hội thoại. Vui lòng đợi một hội thoại hoàn tất.");
    if (!input.conversationId)
      await db()
        .prepare(
          "INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES (?,?,?,?,?)",
        )
        .run(
          conversationId,
          user.id,
          input.question.slice(0, 100),
          now(),
          now(),
        );
    await db()
      .prepare(
        "INSERT INTO messages(id,conversation_id,role,content,status,created_at) VALUES (?,?,'user',?,'saved',?)",
      )
      .run(id(), conversationId, input.question, now());
    await db()
      .prepare(
        "INSERT INTO messages(id,conversation_id,role,status,trace_id,created_at) VALUES (?,?,'assistant','processing',?,?)",
      )
      .run(input.requestId, conversationId, traceId, now());
    await db()
      .prepare(
        "INSERT INTO traces(id,user_id,conversation_id,question,status,created_at) VALUES (?,?,?,?,'processing',?)",
      )
      .run(traceId, user.id, conversationId, input.question, now());
  })();
  if (duplicateConversationId) return conversationDetail(duplicateConversationId, user.id);
  const background = input.background && !process.env.VERCEL;
  const clientSignal = background ? undefined : request.signal;
  const finish = () => withChatTiming(input.requestId, async (timing) => {
    notifyChatProgress(input.requestId, "understanding");
    const started = Date.now();
    const budgetMs = chatTurnTimeoutMs;
    const deadline = modelDeadline(budgetMs, clientSignal);
    let resolvedTargetLanguage: Exclude<import("./rag/translate-answer").AnswerLanguage, "auto"> = "vi";
    try {
      // Dừng xử lý nếu người dùng hủy yêu cầu hoặc vượt thời gian cho phép.
      const runSignal = deadline;
      const { translateAnswer, resolveChatTargetLanguage } = await import("./rag/translate-answer");
      const preference = input.answerLanguage ? undefined : await row<{answer_language: import("./rag/translate-answer").AnswerLanguage}>("SELECT answer_language FROM user_language_preferences WHERE user_id=?", user.id);
      const targetLanguage = resolveChatTargetLanguage(input.answerLanguage, preference?.answer_language, input.question);
      resolvedTargetLanguage = targetLanguage;
      const { answerQuestion } = await import("./rag/answer");
      const rawAnswer = await answerQuestion(
        input.question,
        history,
        input.documentOnly ? false : input.useWeb,
        runSignal,
        input.documentOnly,
        user.name,
        gradeDraftHistory,
        targetLanguage,
      );
      // Bổ sung tài khoản ngân hàng có nguồn và phạm vi học kỳ phù hợp khi cần.
      const answer = input.documentOnly ? rawAnswer : attachBankDetails(input.question, rawAnswer);
      const diagnostic = diagnoseAnswer(answer);
      timing.status = answer.status;
      timing.reason = answer.reason;
      if (answer.validationErrors?.length) {
        const errors = answer.validationErrors.slice(0, 10);
        const recovered = answer.status === "answered";
        if (recovered) timing.recoveredValidationErrors = errors;
        else timing.validationErrors = errors;
      }
      const failedReviewChecks = answer.review?.checks
        ?.filter((c) => !c.supported)
        .slice(0, 5)
        .map((c) => ({ index: c.index, reason: c.reason.slice(0, 180) }));
      if (answer.status !== "answered" && failedReviewChecks?.length) {
        timing.reviewFailed = failedReviewChecks;
      }
      const webNote = "";
      // Dịch dự phòng nếu câu trả lời chưa đúng ngôn ngữ đích; câu trả lời AI đã sinh trực tiếp đúng ngôn ngữ sẽ bỏ qua bước dịch.
      const reviewedTranslation = !webNote && answer.content === rawAnswer.content
        ? answer.localizedContent?.[targetLanguage]
        : undefined;
      const rendered = reviewedTranslation ?? (await translateAnswer(
        answer.content + webNote,
        targetLanguage,
        clientSignal,
        budgetMs - (Date.now() - started),
      )).text;
      notifyChatProgress(input.requestId, "saving");
      const qualityNote = answer.review
        ? `;review:${JSON.stringify({
            attempt: answer.review.attempt,
            complete: answer.review.complete,
            failed: answer.review.checks
              .filter((c) => !c.supported)
              .slice(0, 3)
              .map((c) => ({ index: c.index, reason: c.reason.slice(0, 180) })),
          })}`
        : answer.dialogueReview?.some((c) => !c.allowed)
          ? `;dialogue:${JSON.stringify(answer.dialogueReview.filter((c) => !c.allowed).map((c) => c.reason.slice(0, 180)))}`
          : "";
      await db().transaction(async () => {
        await db()
          .prepare(
            "UPDATE messages SET content=?,status=?,citations_json=? WHERE id=?",
          )
          .run(
            rendered,
            answer.status,
            JSON.stringify(answer.citations),
            input.requestId,
          );
        await db()
          .prepare(
            "UPDATE traces SET status=?,retrieval_json=?,model=?,latency_ms=?,reason=?,quality_json=? WHERE id=?",
          )
          .run(
            answer.status,
            JSON.stringify(answer.retrieval),
            ["approved_faq", "reviewed_dtu_source", "reviewed_dtu_explanation"].includes(answer.reason)
              ? "approved-faq"
              : answer.reason === "structured_tuition"
                ? "source-table"
                : "ai-provider",
            Date.now() - started,
            traceWithDiagnostic(`${answer.reason};web:${answer.webStatus};coverage:${answer.webCoverage || "none"}${qualityNote}${answer.validationErrors?.length ? `;validation:${answer.validationErrors.join(",")}` : ""}`, diagnostic),
            JSON.stringify(qualitySnapshot(timing, { citations: answer.citations.length, verified: !!answer.review?.complete })),
            traceId,
          );
        await db()
          .prepare("UPDATE conversations SET updated_at=? WHERE id=?")
          .run(now(), conversationId);
      })();
      return await conversationDetail(conversationId, user.id);
    } catch {
      timing.reason = clientSignal?.aborted ? "cancelled" : deadline.aborted ? "chat_timeout" : "retrieval_or_provider_failure";
      const errorCopy = {
        cancelled: {
          vi: "Yêu cầu đã dừng trước khi hoàn tất. Bạn có thể gửi lại câu hỏi.",
          en: "The request was stopped before finishing. You can send your question again.",
          "en-GB": "The request was stopped before finishing. You can send your question again.",
          "en-AU": "The request was stopped before finishing. You can send your question again.",
          th: "คำขอถูกหยุดก่อนที่จะเสร็จสมบูรณ์ คุณสามารถส่งคำถามใหม่อีกครั้งได้",
          ja: "完了前にリクエストが停止されました。もう一度ご質問をお送りください。",
          lo: "ຄຳຂໍຖືກຢຸດກ່ອນຈະສຳເລັດ. ທ່ານສາມາດສົ່ງຄຳຖາມໃໝ່ອີກຄັ້ງໄດ້.",
          hi: "पूरा होने से पहले अनुरोध रोक दिया गया। आप अपना प्रश्न फिर से भेज सकते हैं।",
          ko: "완료되기 전에 요청이 중단되었습니다. 질문을 다시 보내주세요.",
          zh: "请求在完成前已停止，您可以重新发送问题。",
        },
        timeout: {
          vi: "Mình chưa kịp xác minh câu trả lời. Bạn có thể thử gửi lại.",
          en: "I ran out of time while verifying the answer. Please try sending your question again.",
          "en-GB": "I ran out of time while verifying the answer. Please try sending your question again.",
          "en-AU": "I ran out of time while verifying the answer. Please try sending your question again.",
          th: "หมดเวลาในการตรวจสอบคำตอบ กรุณาลองส่งคำถามใหม่อีกครั้ง",
          ja: "回答の確認中にタイムアウトしました。もう一度ご質問をお送りください。",
          lo: "ໝົດເວລາໃນການກວດສອບຄຳຕອບ. ກະລຸນາລອງສົ່ງຄຳຖາມໃໝ່ອີກຄັ້ງ.",
          hi: "उत्तर सत्यापित करने का समय समाप्त हो गया। कृपया अपना प्रश्न फिर से भेजें।",
          ko: "답변을 검증하는 데 시간이 초과되었습니다. 질문을 다시 보내주세요.",
          zh: "核验回答超时，请重新发送您的问题。",
        },
        failure: {
          vi: "Không thể xử lý câu hỏi lúc này. Vui lòng thử lại sau.",
          en: "Could not process your question right now. Please try again shortly.",
          "en-GB": "Could not process your question right now. Please try again shortly.",
          "en-AU": "Could not process your question right now. Please try again shortly.",
          th: "ไม่สามารถประมวลผลคำถามได้ในขณะนี้ กรุณาลองใหม่อีกครั้งในภายหลัง",
          ja: "現在ご質問を処理できません。しばらくしてからもう一度お試しください。",
          lo: "ບໍ່ສາມາດປະມວນຜົນຄຳຖາມໄດ້ໃນຂະນະນີ້. ກະລຸນາລອງໃໝ່ພາຍຫຼັງ.",
          hi: "अभी आपका प्रश्न संसाधित नहीं हो सका। कृपया थोड़ी देर बाद पुनः प्रयास करें।",
          ko: "지금은 질문을 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.",
          zh: "暂时无法处理您的问题，请稍后重试。",
        },
      } as const;
      const errorKey = clientSignal?.aborted ? "cancelled" : deadline.aborted ? "timeout" : "failure";
      await db()
        .prepare("UPDATE messages SET content=?,status='error' WHERE id=?")
        .run(errorCopy[errorKey][resolvedTargetLanguage], input.requestId);
      await db()
        .prepare(
          "UPDATE traces SET status='error',reason=?,latency_ms=?,quality_json=? WHERE id=?",
        )
        .run(
          traceWithDiagnostic(timing.reason, { kind: "processing_failed" }),
          Date.now() - started,
          JSON.stringify(qualitySnapshot(timing)),
          traceId,
        );
      return await conversationDetail(conversationId, user.id);
    }
  }, stage => notifyChatProgress(input.requestId, stage));
  const run = finish().finally(() => notifyChatFinished(input.requestId));
  if (!background) return run;
  void run.catch(() => console.error("background_chat_persistence_failed"));
  return conversationDetail(conversationId, user.id);
}
