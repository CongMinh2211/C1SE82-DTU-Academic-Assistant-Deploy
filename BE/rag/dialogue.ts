// Mục đích file: Nhận diện cách hỏi và các trường hợp hội thoại; hạn chế trộn yêu cầu soạn thảo với tra cứu.
import { normalize } from "./parser";
import type { Citation } from "@/lib/contracts";
import { reviewedIntent } from "./reviewed-locales";
import { canonicalSourceKey } from "./citations";

export type Turn = { role: "user" | "assistant"; content: string; citations?: Citation[]; status?: string };

const nonSubstantiveAssistantReply = /^(?:Mình chưa kiểm chứng|Mình chưa tìm thấy|Mình chưa có đủ căn cứ|Mình tìm được điều khoản liên quan nhưng chưa đủ căn cứ|Dịch vụ AI|I could not verify|I could not find|I do not have enough)/i;

export function hasSubstantiveCitedReply(turn: Turn): boolean {
  if (turn.role !== "assistant" || !(turn.citations?.length)) return false;
  if (/^(?:nguồn (?:mình |tôi )?(?:đã dùng|sử dụng)|sources? (?:used|for))/iu.test(turn.content.trim())) return false;
  if (turn.status === "answered") return true;
  return turn.status === "insufficient" && !nonSubstantiveAssistantReply.test(turn.content.trim());
}

export function isSourceLookupTurn(text: string) {
  const key = normalize(text).replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:(?:cho (?:em|minh|toi) )?(?:xin |xem |mo |dan |lay tu )?)?(?:(?:link )?nguon|link|trich dan|duong dan)(?: do| nay| vua roi| tren)?(?: (?:o )?trang (?:nao|may|bao nhieu)| o dau| dau| nao| nay| do| vay| a| ban| nhe| giup minh| giup em| giup toi)*$|^(?:lay tu |thong tin nay tu )?(?:nguon|tai lieu) nao(?: vay| a| ban)?$/.test(key);
}

// Source lists and failed follow-ups are not the substantive answer the user
// wants explained. Keep the original question attached to that answer.
export function priorSubstantiveQuestion(history: Turn[]): Turn | undefined {
  for (let i = history.length - 1; i >= 0; i--) {
    if (!hasSubstantiveCitedReply(history[i])) continue;
    for (let j = i - 1; j >= 0; j--) {
      const turn = history[j];
      if (turn.role === "user" && !previousAnswerIntent(turn.content) && !chatOverview(turn.content) &&
          !isSourceLookupTurn(turn.content) &&
          !/^(?:nguồn|trích dẫn|tài liệu|link)\b/iu.test(turn.content.trim())) return turn;
    }
  }
  return undefined;
}

// Chỉ nhắc đúng lượt người dùng đã gửi trong hội thoại hiện tại, không đoán lịch sử khác.
export function conversationRecall(question: string, history: Turn[]): string | null {
  const q = normalize(question).replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
  if (!/^(?:(?:toi|minh|em) )?(?:vua hoi gi|da hoi gi|hoi gi truoc do|hoi cau gi truoc do)$/.test(q)) return null;
  const previous = [...history].reverse().find(turn => turn.role === "user")?.content.trim();
  return previous ? `Trong cuộc hội thoại này, câu bạn vừa hỏi là: “${previous}”.` : "Trong cuộc hội thoại này bạn chưa hỏi câu nào trước đó.";
}

function normalizedIntentKey(question: string) {
  return normalize(question)
    .replace(/['’]/g, "")
    .replace(/[?!.;,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:vay |the )/, "")
    .replace(/ (?:a|nhe|nha|voi|di)$/, "");
}

export function previousAnswerIntent(question: string): "explanation" | "example" | null {
  const key = normalizedIntentKey(question);
  if (
    /^(?:(?:cho|lay)(?: minh| toi| em)?(?: xin)?(?: mot| 1)? )?(?:vi du|vd)(?: minh hoa| cu the| de hieu| di)*(?: (?:cho|ve|theo) (?:cau tra loi|phan|noi dung) (?:vua roi|tren)(?: ghi ro do la vi du va khong bia quy dinh)?)?$/.test(key) ||
    /^(?:(?:can you |please )?(?:give|show)(?: me)? )?(?:an? )?examples?(?: (?:of|for) (?:that|it|the previous answer|your answer))?(?: please)?$/.test(key)
  ) return "example";
  // A short reference to the previous explanation carries no new topic of its own.
  const genericWords = new Set([
    "giai", "thich", "explain", "dieu", "kien", "quan", "trong", "ro", "hon",
    "ky", "ki", "lai", "them", "cu", "the", "de", "hieu", "don", "gian", "ngan", "gon",
    "sau", "chi", "tiet", "phan", "noi", "dung", "do", "nay", "hay",
    "va", "cho", "giup", "minh", "em", "toi", "ban", "xin", "nguon", "trich", "dan",
    "voi", "nhe", "nha", "di", "a", "cau", "tra", "loi", "vua", "roi", "tren",
    "it", "that", "again", "more", "further", "detail", "details", "in",
    "simply", "simpler", "simple", "easier", "easily", "plain", "language", "terms",
    "clearly", "thoroughly", "please", "can", "you", "previous", "answer", "reply",
    "response", "your", "the", "so", "understand", "to", "for", "me",
  ]);
  const words = key.split(" ").filter(Boolean);
  const genericExplanation = /^(?:giai thich|explain)\b/.test(key)
    && words.length <= 16
    && words.every(word => genericWords.has(word));
  if (
    genericExplanation ||
    reviewedIntent(question) === "explanation" ||
    /^(?:giai thich(?: (?:ro|ky|ki|chi tiet|sau|cu the|de hieu|don gian|ngan gon))? hon(?: cau tra loi vua roi)?(?: va giu dung nguon neu co)?|giai thich (?:lai|them)|(?:(?:noi|phan tich|trinh bay)(?: cho(?: minh| toi| em))? )?(?:ro|ky|ki|chi tiet|cu the|sau)(?: hon)?(?: duoc khong| giup(?: minh| toi| em)?)?|(?:toi |minh |em )?(?:chua|khong|ko|k) hieu(?: lam| ro| het)?(?: (?:cau tra loi|phan|noi dung|y)(?: vua roi| tren| nay| do)?)?(?: (?:hay |giup )?(?:giai thich|noi)(?: lai)?(?: cho)?(?: (?:de hieu|don gian|ngan gon|ro))?(?: hon)?)?(?: duoc khong)?|(?:noi|trinh bay)(?: lai)?(?: cho)?(?: (?:de hieu|don gian|ngan gon))?(?: hon)?(?: duoc khong)?|kho hieu(?: qua)?(?: giai thich(?: lai| de hieu hon)?)?|(?:please )?explain (?:it|that|further|more|again)|(?:i )?(?:dont|didnt|still dont|cannot|cant) understand(?: (?:that|it|this|the previous answer|your answer))?(?: please)?|(?:im confused|not clear|too complicated|make it simpler|simpler explanation|easier to understand)(?: please)?|(?:(?:please |can you )?(?:elaborate|go deeper|be more specific|give more details?)|more details?(?: please)?)(?: on (?:that|it|the previous answer))?)$/.test(key)
  ) return "explanation";
  return null;
}

export function explanationMode(question: string): "deepen" | "simplify" | null {
  if (previousAnswerIntent(question) !== "explanation") return null;
  const trimmed = question.normalize("NFC").trim();
  const key = normalizedIntentKey(question);
  if (
    /\b(?:chua hieu|khong hieu|ko hieu|k hieu|kho hieu|de hieu|don gian|ngan gon|dont understand|didnt understand|cannot understand|cant understand|confused|not clear|complicated|simpler|simply|easier|plain)\b/.test(key) ||
    /(?:आसान शब्दों|더 쉽게|更简单)/.test(trimmed)
  ) {
    return "simplify";
  }
  if (
    /\b(?:ro|ky|ki|chi tiet|cu the|sau|them|more|further|detail|details|elaborate|deeper|specific|thoroughly|clearly)\b/.test(key) ||
    /(?:विस्तार|자세히|详细)/.test(trimmed)
  ) {
    return "deepen";
  }
  return "simplify";
}

export function chatOverview(question: string) {
  const q = normalize(question).replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
  const refersToChat = /\b(?:doan chat|cuoc chat|cuoc hoi thoai|hoi thoai|noi dung (?:da|vua) (?:trao doi|noi)|doan tren|phan tren|cau tra loi (?:vua roi|tren)|(?:this|our|the) (?:chat|conversation)|(?:the|your) (?:above|previous) (?:answer|message|reply))\b/.test(q);
  const summary = /^(?:(?:hay|giup|ban|vui long|please) )*(?:tom tat|summari[sz]e|summary)\b/.test(q);
  const explain = /^(?:(?:hay|giup|ban|vui long|please) )*(?:giai thich|explain)\b/.test(q);
  const compactSummary = /^(?:(?:hay|giup|ban|vui long|please) )*(?:tom tat|summari[sz]e|summary)(?: (?:lai|ngan gon|giup|cho|minh|toi|em|di|nhe|nha|a|voi|it|that|briefly|the|this|our|chat|conversation)){0,6}$/.test(q);
  if (summary && (refersToChat || compactSummary)) return "summary";
  if (previousAnswerIntent(question)) return null;
  return explain && refersToChat ? "explanation" : null;
}

export function summarizesPreviousSteps(question: string) {
  const key = normalize(question);
  return /^(?:(?:hay|giup|vui long|please) )*(?:tom tat|summari[sz]e|rut gon)\b/.test(key) &&
    /\b(?:cac buoc|quy trinh|thu tuc|(?:the|those) steps)\b/.test(key) &&
    /\b(?:vua (?:noi|trao doi|huong dan)|tren|vua roi|above|previous|just discussed)\b/.test(key);
}

export function previousStepsSummary(history: Turn[]) {
  const replies = history.slice(-12).filter(turn => hasSubstantiveCitedReply(turn) &&
    /\b(?:buoc|tiep theo|dau tien|sau khi|sau do|step|then|first)\b/.test(normalize(turn.content)));
  const latest = replies.at(-1);
  if (!latest) return null;
  const revisionKey = (citation: Citation) => citation.documentId === "web" ? citation.url : citation.revisionId;
  const revisions = new Set(latest.citations?.map(revisionKey));
  // A short next-step reply may follow the complete workflow. Keep that workflow
  // only when its citations belong to the same documents and lead into the reply.
  const candidates = replies.filter(turn => turn.citations?.every(c => revisions.has(revisionKey(c))));
  const count = (turn: Turn) => turn.content.split(/\n+/).filter(line => /\[\d+\]/.test(line)).length;
  const best = candidates.reduce((current, reply) =>
    reply.status === "answered" && count(reply) > count(current) ? reply : current, latest);
  const citations: Citation[] = [];
  const blocks = best.content.split(/\n+/).flatMap(line => {
    const match = [...line.matchAll(/\[(\d+)\]/g)];
    if (!match.length) return [];
    const body = line.replace(/^(?:[-•*]\s*|\d+\.\s*)/, "")
      .replace(/^(?:bước|step)\s+\d+\s*[:.\-–]\s*/iu, "").trim();
    const rawBody = body.replace(/\[(\d+)\]/g, (_marker, id: string) => {
      const source = best.citations?.find(citation => citation.id === id);
      if (!source) return "";
      const key = canonicalSourceKey(source);
      const existing = citations.find(c => canonicalSourceKey(c) === key && c.page === source.page);
      if (existing) return `[${existing.id}]`;
      const next = String(citations.length + 1);
      citations.push({ ...source, id: next });
      return `[${next}]`;
    });
    return [rawBody.replace(/(\[\d+\])(?:\s*\1)+/g, "$1")];
  });
  if (!blocks.length || !citations.length) return null;
  const heading = best.status === "insufficient" ? "Các bước mình đã xác minh được" : "Tóm tắt các bước";
  return { content: heading + "\n\n" + blocks.map((block, i) => `${i + 1}. ${block}`).join("\n"), citations };
}

// Giữ các ý đã trả lời, bỏ lượt hỏi lại cùng chủ đề và phần thông báo lỗi.
export function conversationSummary(question: string, history: Turn[]): { content: string; citations: Citation[] } | null {
  const overview = chatOverview(question);
  if (!overview) return null;
  const explain = overview === "explanation";
  const clean = (text: string) => text.replace(/\[\d+\]/g, "").trim();
  const exchanges = new Map<string, { question: string; answer: Turn }>();
  let current: string | undefined;
  const excludedAssistantPrefix = /^(?:Tóm tắt nội dung|Giải thích đoạn chat|Chưa có nội dung đã trả lời|Cuộc trò chuyện này chưa có các bước|Câu trả lời đó không sử dụng tài liệu|Nguồn (?:mình |tôi )?(?:đã dùng|sử dụng)|Mình đang gặp lỗi|Mình chưa kịp|Mình chưa xác minh|Mình tìm được các đoạn nguồn|Dịch vụ AI tạm thời)/i;
  for (const turn of history) {
    if (turn.role === "user") {
      current = chatOverview(turn.content) || previousAnswerIntent(turn.content) || isSourceLookupTurn(turn.content) ? undefined : turn.content;
    } else if (current && turn.content.trim() && ((!["insufficient", "error", "clarification", "processing"].includes(turn.status ?? "") || hasSubstantiveCitedReply(turn))) &&
        !excludedAssistantPrefix.test(turn.content.trim())) {
      const key = normalize(current).replace(/[?!.,]+/g, " ").trim();
      exchanges.delete(key);
      exchanges.set(key, { question: current, answer: turn });
      current = undefined;
    }
  }
  if (!exchanges.size) {
    let lastUser: Turn | undefined;
    for (let i = 0; i < history.length; i++) {
      const turn = history[i];
      if (turn.role === "user") {
        lastUser = turn;
        continue;
      }
      if (
        turn.status === "conversation" &&
        turn.content.trim() &&
        !excludedAssistantPrefix.test(turn.content.trim()) &&
        (!lastUser || (!previousAnswerIntent(lastUser.content) && !chatOverview(lastUser.content) && !isSourceLookupTurn(lastUser.content)))
      ) {
        const label = lastUser?.content.trim() || "Nội dung đã trao đổi";
        const key = `${normalize(label).replace(/[?!.,]+/g, " ").trim()}::${i}`;
        exchanges.set(key, { question: label, answer: turn });
      }
      lastUser = undefined;
    }
  }
  const citations: Citation[] = [];
  if (!exchanges.size) return { content: "Chưa có nội dung đã trả lời để tóm lược trong cuộc hội thoại này.", citations };
  const exchangeList = [...exchanges.values()].slice(explain ? -1 : -5);
  const points = exchangeList.map(({ question, answer }) => {
    const text = answer.content.split(/\n+/).map(line => line.trim()).filter(Boolean).join("\n");
    const limit = explain ? 900 : exchangeList.length <= 2 ? 750 : 480;
    let excerpt: string;
    if (text.length <= limit) {
      excerpt = text;
    } else {
      const extended = text.slice(0, limit + 240);
      const sentenceEnds = [...extended.matchAll(/[.!?](?:\s*\[\d+\])*(?=\s|$)|\n/g)];
      const atOrAfterLimit = sentenceEnds.find(m => (m.index ?? 0) >= limit * 0.65);
      const beforeLimit = sentenceEnds.filter(m => (m.index ?? 0) <= limit).at(-1);
      const chosenEnd = atOrAfterLimit ?? beforeLimit;
      if (chosenEnd?.index !== undefined) {
        excerpt = extended.slice(0, chosenEnd.index + chosenEnd[0].length).trim();
      } else {
        const prefix = text.slice(0, limit);
        const lastClause = [...prefix.matchAll(/[;:]\s/g)].at(-1);
        excerpt = lastClause?.index && lastClause.index >= limit * 0.5
          ? prefix.slice(0, lastClause.index).trimEnd() + "."
          : prefix.replace(/\s+\S*$/, "").replace(/\[\d*$/, "").trimEnd() + "…";
      }
    }
    const details = excerpt.replace(/\[(\d+)\]/g, (_, localId: string) => {
        const source = answer.citations?.find(citation => citation.id === localId);
        if (!source) return "";
        const key = canonicalSourceKey(source);
        const existing = citations.find(citation => canonicalSourceKey(citation) === key && citation.page === source.page);
        if (existing) return `[${existing.id}]`;
        const id = String(citations.length + 1);
        citations.push({ ...source, id });
        return `[${id}]`;
      }).replace(/(\[\d+\])(?:\s*\1)+/g, "$1");
    return `• ${clean(question).slice(0, 100)}${details ? "\n  " + details : ""}`;
  });
  return { content: `${explain ? "Giải thích đoạn chat vừa rồi" : "Tóm tắt nội dung đã trao đổi gần đây"}\n\n${points.join("\n\n")}`, citations };
}

export function accountNameReply(question: string, accountName: string | undefined): string | null {
  const q = normalize(question).replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
  if (!/^(?:toi|minh|em) (?:ten (?:la )?gi|la ai)$/.test(q)) return null;
  return accountName?.trim() ? `Tên hiển thị trong tài khoản của bạn là ${accountName.trim()}.` : "Tài khoản hiện chưa có tên hiển thị.";
}

// Hỏi địa chỉ email là tra cứu; chỉ soạn thư khi người dùng yêu cầu viết thư.
export function asksForContact(question: string) {
  const q = normalize(question);
  return (
    /\b(?:email|e-mail|mail|dia chi email)\b/.test(q) &&
    !/\b(?:soan|viet|gui|draft|write|compose)\b/.test(q)
  );
}

export function obviousStudyTask(question: string, history: Turn[]) {
  const q = normalize(question);
  if (
    /\b(?:soan|viet|draft|write)\b[\s\S]*\b(?:e-?mail|gmail|mail|thu|tin nhan|loi nhan|zalo|sms|chat message)\b/.test(q) &&
    !/\b(?:trich nguon|citation|sources?|theo quy dinh|according to|policy|quy dinh)\b/.test(
      q,
    )
  )
    return true;
  const task = q.replace(
    /khong (?:can )?quy doi(?: he 4)?|khong phai (?:gpa )?chinh thuc|not (?:an? )?official (?:gpa)?|without (?:conversion|converting)/g,
    "",
  );
  if (
    /\b(?:hoc phi|tuition|quy dinh|chinh sach|chinh thuc|quy doi|official|policy|rules?|deadline|han nop|dieu kien|grade conversion|dang ky|registration|tot nghiep|graduation|khi nao|when|ngay thi|exam date|hoan thi|thi ghep|bao luu|thoi hoc|chuyen truong|phuc khao|mien giam|bhyt|nvqs|rot mon|hoc lai|canh bao hoc vu|tre han|nop tre|nop muon|bi phat)\b/.test(
      task,
    )
  )
    return false;
  if (
    /\b(?:on thi|on tap|revision|revise|study plan|luyen tap)\b/.test(task) &&
    /\b(?:lap|len|giup|cho|give|make|create|plan|help)\b/.test(task)
  )
    return true;
  if (
    /\d/.test(task) &&
    /\b(?:trung binh|weighted average|average)\b/.test(task) &&
    /\b(?:tinh|calculate|compute|them)\b/.test(task)
  )
    return true;
  if (
    /them mon|add.*course/i.test(task) &&
    /\d/.test(task) &&
    history.some(
      (t) =>
        t.role === "user" &&
        /trung binh|weighted average/.test(normalize(t.content)),
    )
  )
    return true;
  if (
    /rut|dieu chinh|adapt|change|shorten|extend/.test(task) &&
    /\b(?:ngay|phut|days?|minutes?|hours?)\b/.test(task) &&
    history.some(
      (t) =>
        t.role === "user" &&
        /on thi|on tap|revision|study/.test(normalize(t.content)),
    )
  )
    return true;
  return (
    /sap thi|stressed|overwhelmed/.test(task) &&
    /bat dau tu dau|begin|start|phut|minutes?/.test(task)
  );
}

export function introducesUncitedValues(reply: string, question: string) {
  const values = (text: string) =>
    [
      ...normalize(text).matchAll(
        /\b\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}\b|\b\d[\d.,]*\s*(?:dong|vnd|usd)\b/g,
      ),
    ].map((match) => match[0].replace(/[.,\s]/g, ""));
  const supplied = new Set(values(question));
  return values(reply).some((value) => !supplied.has(value));
}

export function isEnglish(question: string) {
  const text = question.trim();
  // Nhận diện câu tiếng Anh có chứa tên riêng tiếng Việt mà không bỏ dấu tên.
  if (/\b(?:where|what|when|how|which|could|would|should|can (?:i|we|you|he|she|they|someone|students?)|please|tell me)\b/i.test(text)) return true;
  if (
    /\b(?:ban|minh|em|toi|hoc|giup|cam on|xin chao|tin chi|duoc|khoa|nam hoc|cho biet|diem|ma (?:mon|hp|hoc phan)|kq pk|co can|can (?:ghi|gui|nop|dinh kem|chuan bi)|nop don|nop o dau)\b/.test(
      normalize(text),
    )
  )
    return false;
  return (
    !/[àáạảãâăèéẹẻẽêìíịỉĩòóọỏõôơùúụủũưỳýỵỷỹđ]/i.test(text) &&
    /\b(what|how|when|where|is|are|tuition|graduation|please|my|help|do|thanks|hello|hi|give|explain|have|study|revise|exam|timetable|schedule|grades|scholarship|lecturer|professor|fees|payment|courses|campus|understand|summarize|summarise|summary|conversation|elaborate|simpler|simply|confused|example|details?)\b/i.test(
      text,
    )
  );
}

// These are the application's own features, not institutional facts. Keeping
// them in one place prevents the model from promising integrations we lack.
export function capabilitiesReply(english: boolean, repairing = false) {
  if (english)
    return `${repairing ? "You're right — here's a concrete answer.\n\n" : ""}I can help you with:
• Academic information: find and explain tuition tables, course registration notices and graduation requirements, with sources and their applicable period.
• DTU information: search the public web, compare relevant sources and cite what I find. You don't need to send a link.
• Study support: break down a task, make a study plan, explain text you provide, or draft an email to ask for help.
• Follow-up questions: keep the context, explain an answer more simply, and distinguish what is confirmed from what still needs checking.

For example: “What is the tuition for K31, programme code 102, in 2026–2027?” or “Help me plan seven days of revision.”

I can't access your private myDTU grades or submit university procedures for you. Which task would you like to start with?`;
  return `${repairing ? "Bạn nói đúng, mình trả lời cụ thể nhé.\n\n" : ""}Mình có thể giúp bạn:
• Tra cứu học vụ: tìm và giải thích học phí, đăng ký học phần, điều kiện tốt nghiệp; kèm nguồn và thời điểm áp dụng.
• Tìm thông tin về DTU: tự tìm trên toàn web, đối chiếu nguồn liên quan và trích dẫn. Bạn không cần gửi link.
• Hỗ trợ việc học: chia nhỏ bài tập, lập kế hoạch ôn thi, giải thích nội dung bạn cung cấp hoặc soạn email nhờ hỗ trợ.
• Hỏi tiếp theo ngữ cảnh: giải thích dễ hiểu hơn, làm rõ điều kiện và phân biệt thông tin đã xác nhận với phần còn thiếu.

Bạn có thể thử: “Học phí K31 mã 102 năm 2026–2027 bao nhiêu?” hoặc “Giúp mình lên lịch ôn thi trong 7 ngày.”

Mình chưa truy cập được điểm/hồ sơ riêng trên myDTU hay thực hiện thủ tục thay bạn. Bạn muốn bắt đầu với việc nào?`;
}

export function asksGeneralHelp(question: string) {
  const text = normalize(question).replace(/[!?.,;:…]/g, " ").replace(/\s+/g, " ").trim();
  return /^(?:(?:ban|tro ly) (?:giup |ho tro )?)?(?:giai dap|tu van|ho tro)(?: (?:giup|cho))?(?: (?:minh|em|sinh vien))? (?:thac mac|hoc vu)(?: (?:chung|voi|nhe|a))?$/.test(text);
}

export function asksCapabilities(question: string) {
  if (reviewedIntent(question) === "capabilities") return true;
  const text = normalize(question)
    .replace(/[!?.,;:…]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:minh|toi|em) moi dung lan dau /, "");
  // Only a complete meta question can take this fast path. A greeting followed
  // by a tuition/deadline question must still go through grounded lookup.
  return (
    /^(?:(?:xin chao|chao ban|hi|hello) )?(?:(?:ban|bot|tro ly|minh|em|toi|o day) )?(?:co the )?(?:(?:lam|giup|ho tro|tra loi)(?: (?:minh|em|toi|ban|sinh vien))? (?:duoc )?(?:nhung )?(?:gi|viec gi|dieu gi)|giup ich gi|co (?:nhung )?(?:chuc nang|tinh nang) gi)(?: (?:vay|nhi|nhe|a|ha|o day|cho sinh vien|dang hoi ma))*$/.test(
      text,
    ) ||
    asksGeneralHelp(question) ||
    /^(?:what (?:can|could) you (?:do|help (?:me )?with)|how can you help(?: me)?|what are your (?:capabilities|features))(?: please)?$/.test(
      text,
    )
  );
}

export function isRepair(question: string, history: Turn[]) {
  return (
    history.length > 0 &&
    /chua tra loi|dang hoi ma|hoi lai|tra loi cu the|vong vo|lap lai|you didn.t answer|be specific/i.test(
      normalize(question),
    )
  );
}

// Các lịch ôn đơn giản có thể trả ngay bằng bài thực hành gợi ý, không cần tra quy định.
export function structuredStudyPlan(question: string) {
  const q = normalize(question).replace(/[,.!?]+/g, " ").replace(/\s+/g, " ").trim();
  const match = q.match(/^(?:giup (?:minh|em|toi) )?(?:lap |len )(?:lich|ke hoach) on (?:tap|thi) (sql|cau truc du lieu) (?:trong )?([2-7]) ngay (?:moi ngay (\d{2,3}) phut|(\d{2,3}) phut moi ngay)$/);
  if (!match) return null;
  const sql = match[1] === "sql";
  const days = Number(match[2]), minutes = Number(match[3] || match[4]);
  if (minutes < 15 || minutes > 180) return null;
  const review = Math.floor(minutes / 5);
  const practice = minutes - 2 * review;
  const tasks = sql ? [
    "SELECT và WHERE. Dùng bảng SinhVien để lọc theo lớp, tìm tên theo mẫu rồi sắp xếp kết quả.",
    "JOIN. Ghép bảng SinhVien và DangKy, sau đó dùng LEFT JOIN để tìm sinh viên chưa đăng ký môn nào.",
    "GROUP BY và HAVING. Đếm số sinh viên theo từng lớp rồi lọc các lớp có từ 10 sinh viên.",
    "Truy vấn con. Tìm sinh viên có điểm cao hơn điểm trung bình của lớp.",
    "CTE. Tách bước tính điểm trung bình và bước lọc kết quả thành hai phần dễ kiểm tra.",
    "Ôn lỗi thường gặp. Tạo dữ liệu có NULL và hàng trùng, rồi thử so sánh kết quả của JOIN và COUNT.",
    "Bài tổng hợp. Tự viết một báo cáo theo lớp, có tổng số sinh viên và số người đã đăng ký môn.",
  ] : [
    "Mảng và danh sách liên kết. Cài đặt thêm, xóa, tìm phần tử rồi so sánh độ phức tạp.",
    "Stack và queue. Làm bài kiểm tra ngoặc hợp lệ và mô phỏng hàng đợi theo thứ tự đến.",
    "Cây tìm kiếm nhị phân. Cài đặt chèn và tìm, sau đó kiểm tra kết quả duyệt theo thứ tự.",
    "Bảng băm. Đếm tần suất phần tử rồi xử lý trùng khóa.",
    "Heap. Dùng hàng đợi ưu tiên tìm các phần tử lớn nhất.",
    "Đồ thị. Biểu diễn danh sách kề rồi thử BFS và DFS.",
    "Bài tổng hợp. Chọn cấu trúc cho một bài toán và giải thích chi phí thời gian, bộ nhớ.",
  ];
  return [
    "Lịch ôn " + (sql ? "SQL" : "cấu trúc dữ liệu") + " gợi ý trong " + days + " ngày, mỗi ngày " + minutes + " phút.",
    ...tasks.slice(0, days).map((task, index) => "Ngày " + (index + 1) + " · " + task),
    sql
      ? `Mỗi buổi dành ${review} phút xem lại cú pháp, ${practice} phút tự viết truy vấn và ${review} phút chạy thử, ghi lại lỗi.`
      : `Mỗi buổi dành ${review} phút ôn lại, ${practice} phút tự làm bài và ${review} phút chạy thử, ghi lại lỗi.`,
  ].join("\n\n");
}

export function dialogueFallback(question: string, english: boolean) {
  if (/\b(gpa|mydtu|diem ca nhan|ho so ca nhan)\b/.test(normalize(question)))
    return english
      ? "I can't access your private myDTU record. If you share the grades and credits you want to use (without a password or student ID), I can help calculate a credit-weighted average."
      : "Mình chưa truy cập được hồ sơ riêng trên myDTU. Bạn có thể gửi điểm và số tín chỉ cần tính (không gửi mật khẩu hay mã sinh viên), mình sẽ giúp tính trung bình có trọng số và giải thích cách tính.";
  return english
    ? "I'm having trouble preparing a useful reply right now. Please try sending the question again; I can help with academic information, DTU web research or a concrete study task."
    : "Mình đang gặp lỗi khi chuẩn bị câu trả lời. Bạn thử gửi lại nhé; mình có thể tra cứu học vụ, tìm thông tin DTU trên web hoặc hỗ trợ một việc học cụ thể.";
}
