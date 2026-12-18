import { isPreferredSource } from "./source-preference";
import { currentlyUsable, sourceValidityAt, vietnamToday } from "./source-validity";
// Mục đích file: Ánh xạ một số câu hỏi myDTU tới trang PDF đã đối chiếu và tạo trích dẫn tương ứng.
import { row, rows } from "../db";
import { normalize } from "./parser";
import { isEnglish } from "./dialogue";
import { recordRetrievalDiagnostics } from "./chat-timing";
import type { Answer } from "./answer";
import type { Evidence } from "./retrieve";

// Transcribed from the screenshot in this edition of the training office PDF.
const registrationFigure = {
  sha256: "d1363edab387872a172252ef7369063f91db3c636dcd54a7ecb755d24b7f398c",
  page: 27,
  text: "Đăng ký Lớp — DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG",
};

export function knownFigureText(sha256: string | null | undefined, page: number): string | undefined {
  if (!sha256) return undefined;
  return page === registrationFigure.page && sha256.toLowerCase() === registrationFigure.sha256
    ? registrationFigure.text
    : undefined;
}

// Các trang được đối chiếu với PDF gốc, không gán trang nếu nguồn chưa xuất bản.
export function guidePage(question: string) {
  // Chuẩn hóa chữ có dấu để nhận diện các cách gõ tương tự của sinh viên.
  const q = normalize(question);
  // Ánh xạ câu hỏi tiếng Anh về đúng trang đã kiểm chứng, giữ tên menu như trên myDTU.
  if (isEnglish(question)) {
    if (/\b(?:off-campus|off campus|residence|accommodation)\b/.test(q) && /\b(?:declare|declaration|register|registration|report|how|where)\b/.test(q))
      return { page: 41, label: "off-campus residence declaration", tip: "1. Sign in to myDTU.\n2. Open Cố vấn học tập → Khai báo Ngoại trú.\n3. Select the academic year and semester, then choose Khai Báo Ngoại Trú. [1]\n\nThe guide does not show the remaining form steps; check the screen or ask your academic advisor." };
    if (/\b(?:lecturer|teacher|professor|faculty)\b/.test(q) && /\b(?:evaluate|evaluation|survey|feedback|assessment)\b/.test(q))
      return { page: 42, label: "lecturer evaluation", tip: "1. Sign in to myDTU.\n2. Open Đánh giá → Đánh giá Giảng viên.\n3. Select the academic year and semester to see the lecturers and evaluation status. [1]\n\nThe guide does not show every submission step; follow the instructions on screen." };
    if (/\b(?:conduct|training)\b/.test(q) && /\b(?:evaluate|evaluation|assessment|score|points)\b/.test(q))
      return { page: 40, label: "conduct assessment", tip: "1. Sign in to myDTU.\n2. Open Cố vấn học tập → Đánh giá Rèn luyện.\n3. Review the assessment. [1]\n\nThe guide does not show all submission steps; contact your academic advisor if the assessment is closed." };
    if (/\b(?:mydtu|my dtu)\b/.test(q)) {
      if (/\b(?:register|enrol|enroll|registration)\b/.test(q) && /\b(?:course|courses|class|classes|subject|subjects)\b/.test(q)) return { page: 24, endPage: 27, label: "course registration", tip: "1. Sign in to myDTU.\n2. Open Học tập → Đăng ký môn học. [1]\n3. Select the academic year and semester, choose an available class, enter the verification code and register as shown on the following pages. [2]" };
      if (/\b(?:class schedule|class timetable)\b/.test(q)) return { page: 16, label: "class schedule", tip: "Sign in to myDTU and open Lịch học to view the daily, weekly or monthly schedule." };
      if (/\b(?:grades|transcript|grade report)\b/.test(q)) return { page: 31, label: "grades", tip: "Open Học tập → Bảng điểm to view grades by semester." };
      if (/\b(?:tuition|fees|payment history|invoice)\b/.test(q)) return { page: 45, label: "tuition", tip: "Open Học phí, then choose Hóa đơn học phí or Lịch sử thanh toán." };
      if (/\b(?:personal information|profile)\b/.test(q)) return { page: 9, label: "personal information", tip: "Open Thông tin cá nhân to view or update the information available to you." };
    }
  }
  // Ba thao tác này thường được gọi tên trực tiếp, không nhất thiết kèm tên myDTU.
  const how =
    /\b(?:cach|huong dan|the nao|lam sao|o dau|nhu the nao|lam gi|sao|truy cap|menu nao|muc nao|coi|mydtu|my dtu)\b/.test(
      q,
    ) ||
    /^(?:khai bao ngoai tru|dang ky ngoai tru|danh gia giang vien|khao sat giang vien|danh gia ren luyen|cham ren luyen)(?:\s+(?:nam(?: hoc)?\s+)?20\d{2}(?:\s*[-–/]\s*20\d{2})?)?[?.! ]*$/.test(
      q.trim(),
    );
  if (how && /\b(?:khai bao ngoai tru|dang ky ngoai tru)\b/.test(q))
    return {
      page: 41,
      label: "khai báo ngoại trú",
      tip: "1. Đăng nhập myDTU.\n2. Mở Cố vấn học tập → Khai báo Ngoại trú.\n3. Trong hình hướng dẫn, chọn năm học và học kỳ, sau đó chọn Khai Báo Ngoại Trú. [1]\n\nẢnh không thể hiện các bước sau khi mở biểu mẫu; hãy kiểm tra hướng dẫn trên màn hình hoặc hỏi cố vấn học tập.",
    };
  if (how && /\b(?:danh gia giang vien|khao sat giang vien)\b/.test(q))
    return {
      page: 42,
      label: "đánh giá giảng viên",
      tip: "1. Đăng nhập myDTU.\n2. Mở Đánh giá → Đánh giá Giảng viên.\n3. Chọn năm học và học kỳ để xem danh sách giảng viên và trạng thái đánh giá. [1]\n\nTài liệu không thể hiện rõ toàn bộ bước gửi phiếu; hãy xem hướng dẫn trên hệ thống.",
    };
  if (how && /\b(?:danh gia ren luyen|diem ren luyen|cham ren luyen)\b/.test(q))
    return {
      page: 40,
      label: "đánh giá rèn luyện",
      tip: "1. Đăng nhập myDTU.\n2. Mở Cố vấn học tập → Đánh giá Rèn luyện.\n3. Xem bảng đánh giá. Hình minh họa có thể hiển thị ‘Chưa được phép/Đã hết hạn Đánh giá’. [1]\n\nTài liệu không nêu đầy đủ cách điền và gửi; nếu mục chưa mở hoặc đã hết hạn, hỏi cố vấn học tập.",
    };
  // Các mục còn lại yêu cầu nhắc đến myDTU để giảm nhầm lẫn với quy trình khác.
  if (!/\b(?:mydtu|my dtu)\b/.test(q)) return null;
  if (/\b(?:dang ky mon|dang ky hoc phan)\b/.test(q))
    return {
      page: 24,
      label: "đăng ký môn học",
      tip: "1. Đăng nhập myDTU.\n2. Vào Học tập → Đăng ký môn học. [1]\n3. Chọn năm học và học kỳ, tìm lớp đang mở và bấm Chọn. Nhập mã xác nhận rồi bấm Đăng ký theo hướng dẫn ở các trang tiếp theo. [2]",
      endPage: 27,
    };
  if (/\b(?:lich hoc|thoi khoa bieu)\b/.test(q))
    return {
      page: 16,
      label: "xem lịch học",
      tip: "1. Đăng nhập myDTU.\n2. Vào mục Lịch học để xem theo ngày, tuần hoặc tháng.",
    };
  if (/\b(?:bang diem|xem diem|coi diem)\b/.test(q))
    return {
      page: 31,
      label: "xem bảng điểm",
      tip: "Trong mục Học tập, chọn Bảng điểm để xem điểm theo học kỳ.",
    };
  if (/\b(?:hoc phi|lich su thanh toan|hoa don)\b/.test(q))
    return {
      page: 45,
      label: "xem học phí",
      tip: "Vào mục Học phí và chọn Hóa đơn học phí hoặc Lịch sử thanh toán theo nhu cầu.",
    };
  if (/\b(?:thong tin ca nhan|ho so ca nhan)\b/.test(q))
    return {
      page: 9,
      label: "thông tin cá nhân",
      tip: "Vào mục Thông tin cá nhân để xem hoặc cập nhật các thông tin được phép.",
    };
  return null;
}

export function isMydtuGuideTitle(title?: string | null, scopeKey?: string | null): boolean {
  if (scopeKey === "mydtu-guide") return true;
  const norm = normalize(title || "");
  return /\bmydtu\b/.test(norm) && /\bhuong dan\b/.test(norm);
}

const STEP_OPERATION_PHRASES: Record<string, string[]> = {
  "khai báo ngoại trú": ["khai bao ngoai tru", "dang ky ngoai tru", "ngoai tru"],
  "off-campus residence declaration": ["khai bao ngoai tru", "dang ky ngoai tru", "ngoai tru"],
  "đánh giá giảng viên": ["danh gia giang vien", "khao sat giang vien"],
  "lecturer evaluation": ["danh gia giang vien", "khao sat giang vien"],
  "đánh giá rèn luyện": ["danh gia ren luyen", "diem ren luyen", "cham ren luyen"],
  "conduct assessment": ["danh gia ren luyen", "diem ren luyen", "cham ren luyen"],
  "đăng ký môn học": ["dang ky mon hoc", "dang ky hoc phan", "dang ky lop"],
  "course registration": ["dang ky mon hoc", "dang ky hoc phan", "dang ky lop"],
  "xem lịch học": ["lich hoc", "thoi khoa bieu"],
  "class schedule": ["lich hoc", "thoi khoa bieu"],
  "xem bảng điểm": ["bang diem", "xem diem"],
  "grades": ["bang diem", "xem diem"],
  "xem học phí": ["hoa don hoc phi", "lich su thanh toan", "xem hoc phi"],
  "tuition": ["hoa don hoc phi", "lich su thanh toan", "xem hoc phi"],
  "thông tin cá nhân": ["thong tin ca nhan", "ho so ca nhan"],
  "personal information": ["thong tin ca nhan", "ho so ca nhan"],
};

function operationPhrasesForGuide(question: string, stepLabel?: string): string[] {
  const fromLabel = stepLabel ? STEP_OPERATION_PHRASES[stepLabel] : undefined;
  if (fromLabel) return fromLabel;
  const detected = guidePage(question)?.label;
  if (detected && STEP_OPERATION_PHRASES[detected]) return STEP_OPERATION_PHRASES[detected];
  const stop = new Set(["mydtu", "dtu", "huong", "dan", "sinh", "vien", "nam", "hoc", "ky", "ki", "tren", "trong", "cua", "cho", "lam", "sao", "nhu", "the", "nao", "o", "dau", "can", "muon", "xem", "cach", "muc", "menu"]);
  const tokens = (normalize(question).match(/[a-z]{3,}/g) ?? []).filter((t) => !stop.has(t));
  return [...new Set(tokens)].slice(0, 5);
}

export async function hasNewerMydtuGuideForStep(
  question: string,
  olderRevisionId: string,
  stepLabel?: string,
  scopeKey?: string | null,
  olderIssuedOn?: string | null,
): Promise<boolean> {
  const phrases = operationPhrasesForGuide(question, stepLabel);
  const newerGuides = await rows<{
    revision_id: string;
    issued_on?: string | null;
    effective_from?: string | null;
    effective_until?: string | null;
    scope_key?: string | null;
  }>(
    `SELECT r.id revision_id,r.issued_on,r.effective_from,r.effective_until,r.scope_key
     FROM revisions r JOIN documents d ON d.active_revision=r.id AND r.document_id=d.id
     WHERE d.deleted_at IS NULL AND r.status='published' AND r.id<>?
       AND ((? IS NOT NULL AND r.scope_key=?) OR LOWER(r.title_snapshot) LIKE '%mydtu%')`,
    olderRevisionId,
    scopeKey ?? null,
    scopeKey ?? null,
  );
  const usableNewerIds = newerGuides
    .filter((rev) => currentlyUsable(rev) && (!olderIssuedOn || !rev.issued_on || rev.issued_on > olderIssuedOn))
    .map((rev) => rev.revision_id);
  if (usableNewerIds.length) {
    if (!phrases.length) return true;
    const newerChunks = await rows<{ section: string; text: string; search_text: string }>(
      `SELECT section,text,search_text FROM chunks WHERE revision_id IN (${usableNewerIds.map(() => "?").join(",")})`,
      ...usableNewerIds,
    );
    if (newerChunks.some((chunk) => {
      const text = normalize(`${chunk.section} ${chunk.text} ${chunk.search_text}`);
      return phrases.some((phrase) => text.includes(phrase));
    })) {
      return true;
    }
  }
  if (!phrases.length) return false;
  const conflictCandidates = await rows<{
    text: string;
    section: string;
    issued_on?: string | null;
    effective_from?: string | null;
    effective_until?: string | null;
    scope_key?: string | null;
  }>(
    `SELECT c.section,c.text,r.issued_on,r.effective_from,r.effective_until,r.scope_key
     FROM chunks c JOIN revisions r ON r.id=c.revision_id JOIN documents d ON d.active_revision=r.id AND r.document_id=d.id
     WHERE d.deleted_at IS NULL AND r.status='published' AND r.id<>?
       AND LOWER(c.search_text) LIKE '%mydtu%'`,
    olderRevisionId,
  );
  return conflictCandidates.some((chunk) => {
    if (!currentlyUsable(chunk)) return false;
    if (olderIssuedOn && chunk.issued_on && chunk.issued_on <= olderIssuedOn) return false;
    const norm = normalize(`${chunk.section} ${chunk.text}`);
    return phrases.some((phrase) => norm.includes(phrase)) &&
      /\b(?:khong con ap dung|ngung su dung|ngung ap dung|khong con su dung|da thay the|chuyen sang cong|thay the huong dan|huy bo chuc nang)\b/.test(norm);
  });
}

export async function mydtuGuideEvidence(question: string): Promise<Evidence[]> {
  const target = guidePage(question);
  if (!target) return [];
  const key = normalize(question);
  const explicitlyHistorical = /\b2021\b/.test(key) && /\bmy ?dtu\b/.test(key);
  // A historical guide can still provide interface steps; its dated scope below
  // prevents it from being presented as verified current UI or current policy.
  const source = await row<{
    id: string;
    document_id: string;
    revision_id: string;
    page: number;
    page_end: number;
    section: string;
    text: string;
    title: string;
    scope: string;
    version: number;
    issued_on?: string | null;
    effective_from?: string | null;
    effective_until?: string | null;
    scope_key?: string | null;
    sha256: string;
  }>(
    `SELECT c.id,c.document_id,c.revision_id,c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.issued_on,r.effective_from,r.effective_until,r.scope_key,r.sha256 FROM chunks c JOIN revisions r ON r.id=c.revision_id JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id WHERE d.deleted_at IS NULL AND r.status='published' AND r.title_snapshot=? AND c.page=? ORDER BY length(c.text) DESC LIMIT 1`,
    "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
    target.page,
  );
  if (!source) return [];
  const validityState = sourceValidityAt(
    { issuedOn: source.issued_on, effectiveFrom: source.effective_from, effectiveUntil: source.effective_until, scopeKey: source.scope_key },
    vietnamToday(),
  );
  if (validityState === "future") return [];
  const supersededCheckNeeded =
    validityState === "expired" ||
    (!explicitlyHistorical && Boolean(source.scope_key) && Boolean(source.issued_on) && Boolean(source.effective_from) && Boolean(source.effective_until) && !(await isPreferredSource(source, question)));
  if (supersededCheckNeeded && (await hasNewerMydtuGuideForStep(question, source.revision_id, target.label, source.scope_key, source.issued_on))) {
    return [];
  }
  const results: Evidence[] = [{
    id: "M1",
    chunkId: source.id,
    documentId: source.document_id,
    revisionId: source.revision_id,
    title: source.title,
    mime: "application/pdf",
    version: source.version,
    page: source.page,
    pageEnd: source.page_end,
    section: source.section,
    text: source.text,
    scope: `${source.scope} [Hướng dẫn năm 2021; giao diện hiện tại có thể đã thay đổi, chưa xác nhận các thao tác vẫn giống hệt.]`,
    score: 0.06,
    ...(source.issued_on ? { issuedOn: source.issued_on } : {}),
    ...(source.effective_from ? { effectiveFrom: source.effective_from } : {}),
    ...(source.effective_until ? { effectiveUntil: source.effective_until } : {}),
    ...(source.scope_key ? { scopeKey: source.scope_key } : {}),
  }];
  if ("endPage" in target && target.endPage) {
    const pages = await rows<typeof source>(
      `SELECT c.id,c.document_id,c.revision_id,c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.issued_on,r.effective_from,r.effective_until,r.scope_key,r.sha256 FROM chunks c JOIN revisions r ON r.id=c.revision_id JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id WHERE d.deleted_at IS NULL AND r.status='published' AND r.id=? AND c.page>? AND c.page<=? ORDER BY c.page,length(c.text) DESC`,
      source.revision_id, source.page, target.endPage,
    );
    const seenPages = new Set<number>();
    for (const next of pages) {
      if (seenPages.has(next.page)) continue;
      seenPages.add(next.page);
      const figureText = knownFigureText(next.sha256, next.page);
      results.push({
        id: `M${next.page}`,
        chunkId: next.id,
        documentId: next.document_id,
        revisionId: next.revision_id,
        title: next.title,
        mime: "application/pdf",
        version: next.version,
        page: next.page,
        pageEnd: next.page,
        section: next.section,
        text: figureText ? next.text + "\n\n[Chữ trong hình đã đối chiếu]\n" + figureText : next.text,
        figureText,
        scope: `${next.scope} [Hướng dẫn năm 2021; giao diện hiện tại có thể đã thay đổi, chưa xác nhận các thao tác vẫn giống hệt.]`,
        score: 0.055,
        ...(next.issued_on ? { issuedOn: next.issued_on } : {}),
        ...(next.effective_from ? { effectiveFrom: next.effective_from } : {}),
        ...(next.effective_until ? { effectiveUntil: next.effective_until } : {}),
        ...(next.scope_key ? { scopeKey: next.scope_key } : {}),
      });
    }
  }
  recordRetrievalDiagnostics({
    fetchedPages: [{
      title: source.title,
      pages: results.map(item => item.page),
      revisionId: source.revision_id,
    }],
  });
  return results;
}

export async function mydtuGuideAnswer(
  question: string,
): Promise<Answer | null> {
  // Nếu câu hỏi không thuộc các mục đã đối chiếu, để đường truy xuất tổng quát xử lý.
  const target = guidePage(question);
  if (!target) return null;
  const key = normalize(question);
  const explicitlyHistorical = /\b2021\b/.test(key) && /\bmy ?dtu\b/.test(key);
  // A guide without an effective period supports its own contents, not a promised current procedure.
  if (!explicitlyHistorical && /\b(?:hien nay|moi nhat|hien tai|today|current|latest|20(?!21)\d{2})\b/.test(key)) return null;
  // Tìm đoạn thuộc đúng trang và phiên bản PDF đang công bố, không dùng bản nháp.
  const source = await row<{
    id: string;
    document_id: string;
    revision_id: string;
    page: number;
    page_end: number;
    section: string;
    text: string;
    title: string;
    scope: string;
    version: number;
    issued_on?:string|null; effective_from?:string|null; effective_until?:string|null; scope_key?:string|null;
  }>(
    `SELECT c.id,c.document_id,c.revision_id,c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.issued_on,r.effective_from,r.effective_until,r.scope_key FROM chunks c JOIN revisions r ON r.id=c.revision_id JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id WHERE d.deleted_at IS NULL AND r.status='published' AND r.title_snapshot=? AND c.page=? ORDER BY length(c.text) DESC LIMIT 1`,
    "Hướng dẫn sử dụng myDTU cho sinh viên - 2021",
    target.page,
  );
  if (!source) return null;
  const validityState = sourceValidityAt(
    { issuedOn: source.issued_on, effectiveFrom: source.effective_from, effectiveUntil: source.effective_until, scopeKey: source.scope_key },
    vietnamToday(),
  );
  if (validityState === "future") return null;
  if (
    (validityState === "expired" || (!explicitlyHistorical && Boolean(source.scope_key) && !(await isPreferredSource(source, question)))) &&
    (await hasNewerMydtuGuideForStep(question, source.revision_id, target.label, source.scope_key, source.issued_on))
  ) {
    return null;
  }
  // Tạo trích dẫn để giao diện mở đúng trang tài liệu gốc.
  const refs = [
    {
      id: "1",
      chunkId: source.id,
      documentId: source.document_id,
      revisionId: source.revision_id,
      title: source.title,
      version: source.version,
      page: source.page,
      pageEnd: source.page_end,
      section: source.section,
      quote: source.text,
      scope: source.scope,
    },
  ];
  if ("endPage" in target && target.endPage) {
    // Một số quy trình trải qua nhiều trang; thêm trích dẫn cho phần tiếp theo.
    const next = await row<typeof source>(
      `SELECT c.id,c.document_id,c.revision_id,c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.issued_on,r.effective_from,r.effective_until,r.scope_key FROM chunks c JOIN revisions r ON r.id=c.revision_id JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id WHERE d.deleted_at IS NULL AND r.status='published' AND r.id=? AND c.page=? ORDER BY length(c.text) DESC LIMIT 1`,
      source.revision_id,
      25,
    );
    if (!next) return null;
    refs.push({
      id: "2",
      chunkId: next.id,
      documentId: next.document_id,
      revisionId: next.revision_id,
      title: next.title,
      version: next.version,
      page: next.page,
      pageEnd: target.endPage,
      section: next.section,
      quote: next.text,
      scope: next.scope,
    });
  }
  const tip = /\[1\]/.test(target.tip) ? target.tip : `${target.tip} [1]`;
  return {
    status: "answered",
    reason: "mydtu_guide_page",
    webStatus: "not_needed",
    retrieval: [],
    content: isEnglish(question) ? `According to the 2021 myDTU guide:\n${tip}\n\nThe ${target.label} section starts on page ${source.page}. The current interface may have changed.` : `Theo tài liệu myDTU năm 2021:\n${tip}\n\nMục ${target.label} được minh họa từ trang ${source.page}. Giao diện hiện nay có thể đã thay đổi.`,
    citations: refs,
  };
}
