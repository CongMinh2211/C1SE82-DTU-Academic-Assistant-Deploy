import type { Answer } from "./answer";
import { examQuery, examRowDetails, examRowGroups } from "./exam-query";
import { scopedExamLookup } from "./scoped-exam";
import { normalize } from "./parser";
import { greetingReply, quickConversation } from "./intent";
import { asksCapabilities, capabilitiesReply, isEnglish, isRepair, structuredStudyPlan, conversationRecall, accountNameReply } from "./dialogue";
import type { Turn } from "./dialogue";
import { academicEmailDraft } from "./email-context";
import { asksForPreviousExample, faqExplanationQuestion, substantiveAcademicQuestions, reviewedCohortFollowUp, registrationFormContext, tuitionCatalogueContext, tuitionFollowUp } from "./context";
import { universityDate } from "./date";
import { courseRegistrationFormDetails, registrationFormHtml, starterHtmlPage } from "./form-draft";
import { exactTuitionAnswer, tuitionCatalogueAnswer, tuitionCatalogueLookup } from "./tuition";
import { examDirectoryAnswer, semesterExamOverview } from "./exam-directory";
import { portalAnswer } from "./portal";
import { practicalDirections } from "./practical-directions";
import { campusAnswer } from "./campus";
import { facultyDirectoryAnswer } from "./faculty-directory";
import { mydtuGuideAnswer } from "./mydtu-guide";
import { paymentGuideAnswer } from "./payment-guide";
import { capabilityExplanationLocales, capabilityLocales } from "./reviewed-locales";
import { creditScopeAnswer, reviewedCapstoneDefense, reviewedDtuAnswer, reviewedExamFollowUp, reviewedGradeEmail, reviewedGraduationExamSchedule, reviewedRetake, reviewedThesisCase } from "./reviewed-dtu-answer";
import { lecturerProfileAnswer } from "./lecturer-profile";
import { missingQuestionDetail } from "./clarification";
import { citationFromEvidence } from "./citations";
import { exactExamEvidence, tuitionCatalogueEvidence, type Evidence } from "./retrieve";

export function capabilityAnswer(english: boolean, repairing: boolean): Answer {
  const vi = capabilitiesReply(false, repairing), en = capabilitiesReply(true, repairing);
  return {
    content: english ? en : vi,
    localizedContent: { vi, en, ...capabilityLocales },
    status: "conversation", citations: [], retrieval: [],
    reason: "capabilities", webStatus: "not_needed",
  };
}
export function knownStudyTask(question: string, history: Turn[]): Answer | undefined {
  const studyReply = structuredStudyPlan(question) ?? academicEmailDraft(question, history);
  if (studyReply) return {
    content: studyReply, localizedContent: { vi: studyReply }, status: "conversation", citations: [], retrieval: [],
    reason: "study_support", webStatus: "not_needed",
  };
}

export async function courseExamAnswer(examQuestion: string, web: boolean, signal?: AbortSignal): Promise<Answer> {
  const english = isEnglish(examQuestion);
  const query = examQuery(examQuestion)!;
  if (query.semester || query.year || query.phase || query.weeks || query.elapsed)
    return scopedExamLookup(examQuestion, query, web, signal);
  const examEvidence = await exactExamEvidence(examQuestion, query);
  if (examEvidence.length) {
    const orderedEvidence = [...examEvidence].sort((a, b) =>
      (b.issuedOn || "").localeCompare(a.issuedOn || "") || Number(!!b.url) - Number(!!a.url));
    const source = orderedEvidence[0];
    if (!query.group) {
      const slots = new Map<string, { details: NonNullable<ReturnType<typeof examRowDetails>>; groups: string[]; evidence: Evidence }>();
      for (const evidence of orderedEvidence) {
        const details = examRowDetails(evidence.text);
        const groups = examRowGroups(evidence.text);
        const key = JSON.stringify([details, groups]);
        if (details && groups.length && !slots.has(key)) slots.set(key, { details, groups, evidence });
      }
      const options = [...slots.values()];
      const groups = options.flatMap(option => option.groups);
      if (options.length > 1 && options.length <= 8 && new Set(groups).size === groups.length) {
        return {
          status: "answered", reason: "indexed_exam_schedule", webStatus: "not_needed",
          content: [
            `${query.course} · ${source.title}`,
            ...options.map(({ details, groups }, i) => `• ${english ? "Groups" : "Khối"} ${groups.join(", ")} · ${details.time}, ${details.day} [${i + 1}]`),
            english ? "Match the group in MyDTU to your own class." : "Đối chiếu khối của lớp bạn trên MyDTU để chọn đúng ca thi.",
          ].join("\n\n"),
          citations: options.map((option, i) => citationFromEvidence(option.evidence, String(i + 1))),
          retrieval: options.map(({ evidence }) => ({ chunkId: evidence.chunkId, score: evidence.score })),
        };
      }
      if (options.length > 1) return {
        status: "clarification",
        content: english ? `${query.course} has multiple listings. What is your group and semester?` : `${query.course} có nhiều lịch theo khối. Bạn thuộc khối nào và đang hỏi học kỳ nào?`,
        citations: [citationFromEvidence(source, "1")], retrieval: [], reason: "exam_class_required", webStatus: "not_needed",
      };
    }
    const details = examRowDetails(source.text);
    const signature = JSON.stringify(details);
    if (details && examEvidence.every(item => JSON.stringify(examRowDetails(item.text)) === signature)) {
      const course = details.courseName ? `${query.course} · ${details.courseName}` : query.course;
      const group = query.group ? (english ? `, group ${query.group}` : `, khối ${query.group}`) : "";
      const rooms = details.room && (/\d\s*[-,–/]\s*\d/.test(details.room) || /\b\d{3}\s*,/.test(details.room))
      ? english ? "Multiple rooms in the schedule; check your assigned room in MyDTU" : "Bảng ghi nhiều phòng cho ca này, bạn đối chiếu phòng được xếp trên MyDTU"
      : details.room;
    const place = [rooms, details.location].filter(Boolean).join(" · ");
      return {
        status: "answered", reason: "indexed_exam_schedule", webStatus: "not_needed",
        content: `${course}${group}\n\n${english ? "Exam" : "Thi"}: ${details.time} · ${details.day}${place ? `\n${english ? "Location" : "Địa điểm"}: ${place}` : ""}. [1]\n\n${source.title}`,
        citations: [citationFromEvidence(source, "1")],
        retrieval: [{ chunkId: source.chunkId, score: source.score }],
      };
    }
  }
  return scopedExamLookup(examQuestion, query, web, signal);
}

export async function knownAnswer(question: string, history: Turn[], web: boolean, signal: AbortSignal | undefined,
  accountName: string | undefined, gradeDraftHistory: Turn[], aiAgentActive = false): Promise<Answer | undefined> {
  const quickReply = quickConversation(question);
  if (quickReply) return {
    content: quickReply, status: "conversation", citations: [], retrieval: [],
    reason: "conversational", webStatus: "not_needed",
  };
  const english = isEnglish(question);
  const retake = aiAgentActive ? null : reviewedRetake(question, history);
  if (retake) return retake;
  const faqQuestion = faqExplanationQuestion(question, history);
  if (!aiAgentActive && asksForPreviousExample(question)) {
    const anchor = substantiveAcademicQuestions(history).at(-1);
    const example = anchor && reviewedDtuAnswer(anchor, undefined, "example");
    if (example) return example;
  }
  if (faqQuestion && greetingReply(faqQuestion)) {
    return {
      content: english
        ? "I was saying hello and inviting you to ask about studying at DTU. You can start with tuition, course registration, or help making a study plan."
        : "Lời chào vừa rồi có nghĩa là mình sẵn sàng hỗ trợ bạn học tập và tìm thông tin về DTU. Bạn có thể hỏi về học phí, đăng ký học phần hoặc nhờ mình lập kế hoạch ôn thi.",
      status: "conversation", citations: [], retrieval: [],
      reason: "greeting_explanation", webStatus: "not_needed",
    };
  }
  if (faqQuestion && asksCapabilities(faqQuestion)) {
    return {
      content: capabilityExplanationLocales[english ? "en" : "vi"],
      localizedContent: capabilityExplanationLocales,
      status: "conversation", citations: [], retrieval: [],
      reason: "capabilities_explanation", webStatus: "not_needed",
    };
  }
  if (asksCapabilities(question))
    return capabilityAnswer(english, isRepair(question, history));
  const gradeEmail = reviewedGradeEmail(question, gradeDraftHistory);
  if (gradeEmail) return gradeEmail;
  const study = knownStudyTask(question, history);
  if (study) return study;
  const recalled = conversationRecall(question, history);
  if (recalled) return {status:"conversation",content:recalled,citations:[],retrieval:[],reason:"conversation_recall",webStatus:"not_needed"};
  const nameReply = accountNameReply(question, accountName);
  if (nameReply) return {status:"conversation",content:nameReply,citations:[],retrieval:[],reason:"account_display_name",webStatus:"not_needed"};
  const previousUser = history.findLast(turn => turn.role === "user");
  if (previousUser && asksForPreviousExample(question) && accountNameReply(previousUser.content, undefined)) {
    return {
      status: "conversation", citations: [], retrieval: [], reason: "account_display_name_example", webStatus: "not_needed",
      content: "Ví dụ minh họa: nếu mục tên hiển thị trong hồ sơ ghi **Nguyễn Văn A**, bạn hỏi “Tôi tên gì?” thì mình sẽ đọc tên **Nguyễn Văn A** từ hồ sơ.",
    };
  }
  const creditScope = aiAgentActive || history.length ? null : creditScopeAnswer(question);
  if (creditScope) return creditScope;
  const form = registrationFormContext(question, history);
  if (form === "html" || form === "html-page") return {
    status: "conversation", content: form === "html" ? registrationFormHtml(false) : starterHtmlPage, citations: [], retrieval: [],
    reason: "html_form_draft", webStatus: "not_needed",
  };
  if (form) {
    const source = reviewedDtuAnswer("mẫu đăng ký học phần");
    if (source && form === "course-details") return { ...source, content: courseRegistrationFormDetails };
    if (source) return form === "course-pdf" ? (aiAgentActive ? undefined : source) : {
      ...source, content: registrationFormHtml(true), reason: "html_form_draft",
    };
  }
  const previousAcademicQuestion = substantiveAcademicQuestions(history).at(-1);
  if (!aiAgentActive) {
    const examReview = reviewedExamFollowUp(question, history);
    if (examReview) return examReview;
    const termSchedule = semesterExamOverview(question, previousAcademicQuestion);
    if (termSchedule) return termSchedule;
    const capstoneDefense = reviewedCapstoneDefense(question, history);
    if (capstoneDefense) return capstoneDefense;
    const examSchedule = await reviewedGraduationExamSchedule(question, previousAcademicQuestion);
    if (examSchedule) return examSchedule;
    const thesisCase = reviewedThesisCase(question, previousAcademicQuestion);
    if (thesisCase) return thesisCase;
    if (previousUser && /^nop (?:don |ho so )?o dau[\s?.!]*$/.test(normalize(question).trim())
        && /\b(?:ho so (?:xet )?tot nghiep|bao luu|phuc khao|(?:mau|don) (?:xin )?hoan thi)\b/.test(normalize(previousUser.content))) {
      const procedure = reviewedDtuAnswer(previousUser.content);
      if (procedure?.status === "answered") return procedure;
    }
    const reviewedQuestion = faqQuestion || reviewedCohortFollowUp(question, history) || question;
    const simpleExplanation = faqQuestion && /\b(?:chua hieu|de hieu hon)\b/.test(normalize(question))
      ? reviewedDtuAnswer(reviewedQuestion, undefined, "simple") : null;
    const approvedFaq = simpleExplanation ?? reviewedDtuAnswer(reviewedQuestion, undefined, !!faqQuestion);
    if (approvedFaq) {
      if (!faqQuestion || approvedFaq.reason === "reviewed_dtu_explanation") return approvedFaq;
      const parts = approvedFaq.content.split(/\n+/).map((part) => part.trim()).filter(Boolean);
      return {
        ...approvedFaq,
        content: [
          english ? "Here are the points from the previous answer." : "Mình tách lại câu trả lời trước thành các ý dễ theo dõi.",
          ...parts,
        ].join("\n\n"),
      };
    }
  }
  // Tra danh bạ trước bước hỏi làm rõ để tên hoặc lượt bổ sung tên không bị bỏ qua.
  // Giữ đúng giảng viên ở lượt yêu cầu giải thích, chỉ khi câu trả lời trước có link hồ sơ cá nhân.
  const previousAssistant = [...history].reverse().find(turn => turn.role === "assistant");
  const asksMore = /^(giải thích rõ hơn|tôi chưa hiểu|cho ví dụ cụ thể)/i.test(question.trim());
  const lecturerQuestion = asksMore && previousUser && previousAssistant &&
    /https:\/\/is\.duytan\.edu\.vn\/international-school\/\d+-[a-z0-9-]+/i.test(previousAssistant.content)
      ? previousUser.content : question;
  const lecturer = await lecturerProfileAnswer(lecturerQuestion, web, signal);
  if (lecturer) return lecturer;
  const portal = portalAnswer(question);
  if (portal && (!aiAgentActive || portal.reason === "private_portal_access")) return portal;
  if (!aiAgentActive) {
    const directions = practicalDirections(faqQuestion || question);
    if (directions) return directions;
  }
  const missingDetail = missingQuestionDetail(question, history);
  if (missingDetail) return { status:"clarification", content:missingDetail, citations:[], retrieval:[], reason:"needs_detail", webStatus:"not_needed" };
  const faculty = facultyDirectoryAnswer(question);
  if (faculty) return faculty;
  // Kiểm tra các câu hỏi có hướng dẫn xác định trước; mỗi nhánh phải tự cung cấp nguồn phù hợp.
  const examDirectory = examDirectoryAnswer(question);
  if (examDirectory) return examDirectory;
  const paymentGuide = await paymentGuideAnswer(question);
  if (paymentGuide) return paymentGuide;
  if (!aiAgentActive) {
    const guide = await mydtuGuideAnswer(question);
    if (guide) return guide;
  }
  const campus = campusAnswer(question, history);
  if (campus) return campus;
  // Với câu hỏi tiếp về học phí, dùng tham số người dùng đã nêu trước đó để tìm bảng chính xác.
  const catalogue = english ? null : tuitionCatalogueContext(question, history, universityDate());
  if (catalogue?.catalogue) {
    const { period, cohort } = catalogue.catalogue;
    const evidence = await tuitionCatalogueEvidence(period, cohort);
    signal?.throwIfAborted();
    const answer = tuitionCatalogueAnswer(catalogue.catalogue, evidence);
    if (answer) return answer;
  }
  const structuredQuestion = catalogue?.exact || tuitionCatalogueLookup(question, universityDate()) || tuitionFollowUp(question, history) || question;
  const table = await exactTuitionAnswer(structuredQuestion, english);
  signal?.throwIfAborted();
  if (table) return table;
}
