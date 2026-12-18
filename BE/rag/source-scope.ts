import type { RetrievalDiagnostics } from "@/lib/chat-quality";
import { normalize } from "./parser";
import { questionCohorts, questionMajorCodes } from "./retrieve";
import type { AnswerLanguage } from "./translate-answer";

type ConcreteLanguage = Exclude<AnswerLanguage, "auto">;

const SEMESTER_MAP: Record<string, string> = { i: "1", ii: "2", iii: "3", "1": "1", "2": "2", "3": "3" };
const SEMESTER_RE = /\b(?:hoc\s*k[yi]|hk|(?<!\bdang\s+|\bchu\s+)k[yi]|semester|term)\s*[-.:]?\s*(i{1,3}|[123])\b(?!\s*(?:mon|lop|tin|hoc\s*phan)\b)/g;

export function extractSemesters(value: string): string[] {
  const key = normalize(value);
  return [
    ...new Set(
      [...key.matchAll(SEMESTER_RE)].map((m) => SEMESTER_MAP[m[1]] ?? m[1]),
    ),
  ];
}

export function stripSupersededSemesters(text: string, targetSemester: string): string {
  return text
    .replace(
      /\b(?:học\s*k[ỳì]|hoc\s*k[yi]|hk|(?<!đăng\s+|dang\s+|chữ\s+|chu\s+)k[ỳìyi]|semester|term)\s*[-.:]?\s*(i{1,3}|[123])\b(?!\s*(?:môn|mon|lớp|lop|tín|tin|học\s*phần|hoc\s*phan)\b)/giu,
      (whole) => {
        const sems = extractSemesters(whole);
        return sems.length === 1 && sems[0] !== targetSemester ? "" : whole;
      },
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function graduationRound(value: string) {
  const key = normalize(value);
  if (!/\btot nghiep\b/.test(key)) return undefined;
  const rounds = [...new Set([...key.matchAll(/\b(?:dot|thang) (?:thang )?(0?[1-9]|1[0-2])(?:\s*[/.-]\s*|\s+(?:nam\s+)?)(20\d{2})\b/g)]
    .map(([, month, year]) => `${Number(month)}/${year}`))];
  return rounds.length === 1 ? rounds[0] : undefined;
}

// Only reject an explicitly conflicting title. Generic regulations and guides
// may apply to multiple cohorts or periods even when the title omits them.
export function matchesExplicitDocumentScope(question: string, title: string): boolean {
  const q = normalize(question), t = normalize(title);
  const round = graduationRound(q), sourceRound = graduationRound(t);
  if (round && sourceRound && round !== sourceRound) return false;
  const cohorts = questionCohorts(q), sourceCohorts = questionCohorts(t);
  if (cohorts.length && sourceCohorts.length && !sourceCohorts.some(c => cohorts.includes(c))) return false;
  const requestedTerms = extractSemesters(q), sourceTerms = extractSemesters(t);
  if (requestedTerms.length && sourceTerms.length && !sourceTerms.some(term => requestedTerms.includes(term))) return false;
  // Khi câu hỏi hỏi rõ thông báo nộp học phí theo học kỳ, không cho thông báo đăng ký học phần không nói về học phí thay thế.
  if (/\b(?:thong bao )?(?:nop|dong) hoc phi\b/.test(q) && /\bdang ky hoc phan\b/.test(t) && !/\bhoc phi\b/.test(t)) return false;
  const years = (value: string) => [...new Set([...value.matchAll(/\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/g)].map(m => `${m[1]}-${m[2]}`))];
  const requestedYears = years(q), sourceYears = years(t);
  return !requestedYears.length || !sourceYears.length || sourceYears.some(year => requestedYears.includes(year));
}

export type MissingScopeDetails = {
  scope: string;
  missing: string;
  availableScopes: string[];
  requestedParts: {
    namedDocument?: string;
    semester?: string;
    academicYear?: string;
    round?: string;
    cohort?: string;
    program?: string;
    major?: string;
  };
  pendingTitle?: string;
};

function formatSemesterLabel(semester: string): string {
  return semester === "1" ? "học kỳ I" : semester === "2" ? "học kỳ II" : semester === "3" ? "học kỳ III" : `học kỳ ${semester}`;
}

export function describeMissingScope(
  question: string,
  resolvedQuestion: string,
  diagnostics?: Partial<Pick<RetrievalDiagnostics, "availableScopes" | "unpublishedMatches" | "matchedPublished">> | Partial<RetrievalDiagnostics>,
): MissingScopeDetails | undefined {
  const q = question || "";
  const r = resolvedQuestion || "";
  const combined = `${q}\n${r}`.trim();
  const qNorm = normalize(q);
  const rNorm = normalize(r);

  const numberedDoc = /\b((?:thông báo|quyết định|quy định|công văn|thông tư)\s+(?:số\s+)?\d{2,5}(?:\/[A-Z0-9Đ-]+)?)\b/iu.exec(combined)?.[1]?.trim();
  const namedNoticeKind = !numberedDoc
    ? /\b(thông báo\s+(?:nộp\s+học\s+phí|đóng\s+học\s+phí|học\s+phí|đăng\s+ký\s+(?:học\s+phần|môn\s+học)|xét\s+tốt\s+nghiệp|lịch\s+thi))\b/iu.exec(combined)?.[1]?.trim()
    : undefined;
  const namedDocument = numberedDoc || (namedNoticeKind ? namedNoticeKind.replace(/\s+/g, " ") : undefined);

  const qSemesters = extractSemesters(q);
  const sems = qSemesters.length ? qSemesters : extractSemesters(r);
  const semester = sems.length === 1
    ? formatSemesterLabel(sems[0])
    : sems.length > 1
      ? sems.map(formatSemesterLabel).join(" và ")
      : undefined;

  const yearMatch = /\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/.exec(q) ?? /\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/.exec(r);
  const roundVal = graduationRound(q) || graduationRound(r);
  const round = roundVal ? `đợt tháng ${roundVal}` : undefined;
  const singleYearMatch = !yearMatch && !round
    ? (/\b(?:năm|nam|year|in)\s+(20\d{2})\b/iu.exec(q)?.[1] ?? /\b(?:năm|nam|year|in)\s+(20\d{2})\b/iu.exec(r)?.[1])
    : undefined;
  const academicYear = yearMatch
    ? `năm học ${yearMatch[1]}–${yearMatch[2]}`
    : singleYearMatch
      ? `năm ${singleYearMatch}`
      : undefined;

  const qCohorts = questionCohorts(q);
  const cohorts = qCohorts.length ? qCohorts : questionCohorts(r);
  const intakeYear = /\b(?:khoa tuyen sinh(?:\s+nam)?|tuyen sinh nam|khoa)\s+(20\d{2})\b/.exec(qNorm)?.[1]
    ?? /\b(?:khoa tuyen sinh(?:\s+nam)?|tuyen sinh nam|khoa)\s+(20\d{2})\b/.exec(rNorm)?.[1];
  const cohort = cohorts.length
    ? `khóa ${cohorts.map((c) => `K${c}`).join(", ")}`
    : intakeYear
      ? `khóa ${intakeYear}`
      : undefined;

  const explicitProg = /\b(cmu|psu|pnu|csu|vjj)\b/.exec(qNorm)?.[1]
    ?? (!/\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(qNorm)
      ? /\b(cmu|psu|pnu|csu|vjj)\b/.exec(rNorm)?.[1]
      : undefined);
  const standardProg = /\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(qNorm)
    || (!explicitProg && /\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(rNorm));
  const intlProg = !explicitProg && !standardProg && /\b(?:tien tien|quoc te)\b/.test(`${qNorm} ${rNorm}`);
  const program = explicitProg
    ? `chương trình ${explicitProg.toUpperCase()}`
    : standardProg
      ? "hệ chuẩn"
      : intlProg
        ? "chương trình tiên tiến / quốc tế"
        : undefined;

  const qCodes = questionMajorCodes(q);
  const codes = qCodes.length ? qCodes : questionMajorCodes(r);
  const acronym = /\b(htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/.exec(qNorm)?.[1]
    ?? /\b(htttql|cnpm|ktpm|cntt|qtkd|khmt|attt|mmt|tcnh|logistics)\b/.exec(rNorm)?.[1];
  const namedMajorMatch = /(?<!chuyển\s+|đổi\s+)\b(?:ngành|chuyên ngành)\s+([^\n,;?!.]{2,45})/iu.exec(q.normalize("NFC"))?.[1]
    ?? /(?<!chuyển\s+|đổi\s+)\b(?:ngành|chuyên ngành)\s+([^\n,;?!.]{2,45})/iu.exec(r.normalize("NFC"))?.[1];
  const cleanedMajor = namedMajorMatch
    ?.replace(/\b(?:năm học|học kỳ|học kì|khóa|k\s*\d{2}|chuẩn|chương trình|thì(?:\s+sao)?|bao nhiêu|thế nào|là gì|ở đâu|khi nào|cần|nộp|lấy|gồm|những|nào|ạ|nhé|nha|không|ko)\b.*$/iu, "")
    .trim();
  const major = codes.length
    ? `mã ${codes.map((c) => c.toUpperCase()).join(", ")}`
    : acronym
      ? `ngành ${acronym.toUpperCase()}`
      : cleanedMajor && cleanedMajor.length >= 2 && !/^(?:nào|gì|bao nhiêu)$/iu.test(cleanedMajor)
        ? `ngành ${cleanedMajor}`
        : undefined;

  const periodPart = [semester, academicYear, round].filter(Boolean).join(" ");
  const targetPart = [cohort, program, major].filter(Boolean).join(" ");
  const scope = [namedDocument, periodPart, targetPart].filter(Boolean).join(" · ");

  const availableScopes = [...new Set((diagnostics?.availableScopes ?? []).map((s) => s.trim()).filter(Boolean))].slice(0, 5);
  const pendingTitle = diagnostics?.unpublishedMatches?.[0]?.title?.trim() || undefined;

  if (!scope && !availableScopes.length && !pendingTitle) return undefined;

  const missing = scope
    ? availableScopes.length
      ? `Chưa có tài liệu đã xuất bản cho phạm vi ${scope} (hiện mới có: ${availableScopes.slice(0, 3).join("; ")})`
      : `Chưa có tài liệu đã xuất bản cho phạm vi ${scope}`
    : pendingTitle
      ? `Tài liệu liên quan (${pendingTitle}) chưa được xuất bản`
      : `Nguồn hiện có (${availableScopes.slice(0, 3).join("; ")}) chưa bao phủ phạm vi được hỏi`;

  return {
    scope,
    missing,
    availableScopes,
    requestedParts: {
      ...(namedDocument ? { namedDocument } : {}),
      ...(semester ? { semester } : {}),
      ...(academicYear ? { academicYear } : {}),
      ...(round ? { round } : {}),
      ...(cohort ? { cohort } : {}),
      ...(program ? { program } : {}),
      ...(major ? { major } : {}),
    },
    ...(pendingTitle ? { pendingTitle } : {}),
  };
}

function hasVietnameseDiacritics(value: string): boolean {
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(value);
}

function localizeScopeForReply(scope: string, language: ConcreteLanguage): string {
  if (language === "vi") return scope;
  const cleaned = scope
    .replace(/\bchương trình tiên tiến\s*\/\s*quốc tế\b/giu, "")
    .replace(/\bchương trình\s+(CMU|PSU|PNU|CSU|VJJ)\b/giu, "$1")
    .replace(/\bhệ chuẩn\b/giu, "standard program")
    .replace(/\bkhóa\s+(K\d{2}|20\d{2})\b/giu, "$1")
    .replace(/\bnăm học\s+(20\d{2}[–-]20\d{2})\b/giu, "$1")
    .replace(/\bhọc kỳ\s+(I{1,3}|[123])\b/giu, "Semester $1")
    .replace(/\bngành\s+/giu, "")
    .replace(/\s*·\s*/g, " · ")
    .replace(/^(?:\s*·\s*)+|(?:\s*·\s*)+$/g, "")
    .trim();
  if (!cleaned || hasVietnameseDiacritics(cleaned)) return "";
  return cleaned;
}

export function formatMissingScopeReply(details: MissingScopeDetails, language: ConcreteLanguage): string {
  const scopeLabel = language === "vi"
    ? (details.scope || details.missing)
    : localizeScopeForReply(details.scope || "", language);
  const available = language === "vi" ? details.availableScopes.slice(0, 3).join("; ") : "";
  if (language === "en" || language === "en-GB" || language === "en-AU") {
    return scopeLabel
      ? `I could not find a published document for **${scopeLabel}** in the library.`
      : "I could not find a published document covering this request in the library.";
  }
  if (language === "ko") {
    return scopeLabel
      ? `자료실에서 **${scopeLabel}** 범위에 해당하는 공개 문서를 찾지 못했습니다.`
      : "자료실에서 요청하신 내용에 해당하는 공개 문서를 찾지 못했습니다.";
  }
  if (language === "zh") {
    return scopeLabel
      ? `在已发布的文档库中未找到适用于 **${scopeLabel}** 的资料。`
      : "在已发布的文档库中未找到覆盖您所询问内容的资料。";
  }
  if (language === "hi") {
    return scopeLabel
      ? `पुस्तकालय में **${scopeLabel}** के लिए कोई प्रकाशित दस्तावेज़ नहीं मिला।`
      : "पुस्तकालय में आपके प्रश्न के लिए पर्याप्त प्रकाशित दस्तावेज़ नहीं मिले।";
  }
  if (language === "th") {
    return scopeLabel
      ? `ไม่พบเอกสารที่เผยแพร่แล้วสำหรับขอบเขต **${scopeLabel}** ในคลังข้อมูล`
      : "ไม่พบเอกสารที่เผยแพร่แล้วที่เพียงพอสำหรับคำถามนี้ในคลังข้อมูล";
  }
  if (language === "ja") {
    return scopeLabel
      ? `ライブラリ内で **${scopeLabel}** に該当する公開資料が見つかりませんでした。`
      : "ライブラリ内でご質問に該当する公開資料が見つかりませんでした。";
  }
  if (language === "lo") {
    return scopeLabel
      ? `ບໍ່ພົບເອກະສານທີ່ເຜີຍແຜ່ແລ້ວສຳລັບຂອບເຂດ **${scopeLabel}** ໃນຄັງຂໍ້ມູນ.`
      : "ບໍ່ພົບເອກະສານທີ່ເຜີຍແຜ່ແລ້ວທີ່ພຽງພໍສຳລັບຄຳຖາມນີ້ໃນຄັງຂໍ້ມູນ.";
  }
  return available
    ? `Mình chưa tìm thấy tài liệu đã xuất bản cho phạm vi **${scopeLabel}** trong kho dữ liệu (hiện mới có: ${available}).`
    : `Mình chưa tìm thấy tài liệu đã xuất bản cho phạm vi **${scopeLabel}** trong kho dữ liệu.`;
}
