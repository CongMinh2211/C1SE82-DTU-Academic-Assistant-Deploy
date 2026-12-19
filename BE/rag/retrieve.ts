import { sourceAssessment, webRelevance } from "../web-sources";
import { examQuery, matchesExamRow } from "./exam-query";
// Mục đích file: Truy xuất bằng chứng từ kho dữ liệu, giữ phạm vi và số trang của đoạn được chọn.
import { cloudDatabase, rows } from "../db";
import { isTableExcerpt, normalize, type SourcePage } from "./parser";
import { embedTexts } from "./embeddings";
import { usableForQuestion, sourceValidityAt, vietnamToday } from "./source-validity";
import { EvidenceCache } from "./evidence-cache";
import { universityDate } from "./date";
import { QueryVectorCache } from "./query-vector-cache";
import { vectors, vectorIndex } from "./vectors";
import { documentPages } from "./document-pages";
import { recordRetrievalDiagnostics, timeChatStage } from "./chat-timing";
import { guidePage, hasNewerMydtuGuideForStep, isMydtuGuideTitle } from "./mydtu-guide";
import { extractSemesters, matchesExplicitDocumentScope } from "./source-scope";
export type Evidence = {
  id: string;
  chunkId: string;
  documentId: string;
  revisionId: string;
  title: string;
  version: number;
  page: number;
  pageEnd: number;
  section: string;
  text: string;
  matchedText?: string;
  figureText?: string;
  namedDocument?: boolean;
  scope: string;
  url?: string;
  retrievedAt?: string;
  publishedAt?: string;
  sourceTier?: import("../web-sources").SourceTier;
  assessment?: string;
  discoveredBy?: string;
  score: number;
  mime?: string;
  issuedOn?: string | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  scopeKey?: string | null;
  tableContext?: boolean;
  continuationDir?: "backward" | "forward";
};

function normalizeText(text: string) {
  return normalize(text).replace(/[\u2010-\u2015\u2212]/g, "-");
}

export type TableJoinOptions = {
  allowSectionTransitions?: boolean;
  maxPageSpan?: number;
  maxChars?: number;
};

export function withAdjacentTableRows(
  anchor: Evidence,
  rows: Pick<Evidence, "chunkId" | "revisionId" | "page" | "pageEnd" | "section" | "text">[],
  options: TableJoinOptions = {},
): Evidence[] {
  if (/^\[Sheet .+? \| Hàng \d+\]/m.test(anchor.text)) return [];
  const header = (text: string) => normalizeText(text.split(/\r?\n/).find(line =>
    line.includes("|") && !/^\s*\d+\s*\|/.test(line) && /\p{L}/u.test(line)) ?? "").replace(/\s+/g, " ").trim();
  const tableHeader = header(anchor.text);
  const section = normalizeText(anchor.section).trim();
  if (!tableHeader && !section && !options.allowSectionTransitions) return [];
  const maxPageSpan = options.maxPageSpan ?? 2;
  const maxChars = options.maxChars ?? 12000;
  const pages = new Map<number, typeof rows>();
  let size = 0;
  for (const row of rows) {
    if (row.revisionId !== anchor.revisionId || row.page < anchor.page - 1 || row.page > anchor.pageEnd + maxPageSpan ||
        !isTableExcerpt(row.text)) continue;
    if (!options.allowSectionTransitions && (normalizeText(row.section).trim() !== section ||
        (tableHeader && header(row.text) !== tableHeader))) continue;
    if (size + row.text.length > maxChars) break;
    const page = pages.get(row.page) ?? [];
    page.push(row);
    pages.set(row.page, page);
    size += row.text.length;
  }
  if ((pages.get(anchor.page)?.length ?? 0) < 2 && pages.size < 2) return [];
  if (!pages.has(anchor.page)) return [];
  let first = anchor.page;
  let last = anchor.page;
  while (pages.has(first - 1)) first--;
  while (pages.has(last + 1)) last++;
  return [...pages].filter(([page]) => page >= first && page <= last).map(([page, items]) => ({
    ...anchor, chunkId: items[0].chunkId, page, pageEnd: page, tableContext: true,
    text: [...new Set(items.flatMap(item => item.text.split(/\r?\n/)))].join("\n"),
    matchedText: anchor.text,
  }));
}
// A student's undergraduate year cannot establish applicability of a graduate admissions notice.
export function matchesEducationLevel(question: string, title: string) {
  const q = normalize(question);
  const undergraduate = /\b(?:sinh vien nam (?:thu )?[1-5]|nam (?:thu )?[1-5]|dai hoc chinh quy)\b/.test(q);
  const graduateRequested = /\b(?:thac si|cao hoc|sau dai hoc|tien si|graduate|master|phd)\b/.test(q);
  return !undergraduate || graduateRequested || !/\b(?:thac si|cao hoc|sau dai hoc|tien si|master|phd)\b/.test(normalize(title));
}

export function capstoneLevels(text: string): string[] {
  const cleaned = normalizeText(text.replace(/\bcấp\b/giu, " "));
  const levels = new Set<string>();
  const compound = /\b(?:capstone|cap)[\s_.-]*([12])(?:\s*(?:,|&|\/|-|\b(?:va|and|hoac)\b)\s*(?:(?:capstone|cap)[\s_.-]*)?([12]))?\b/g;
  for (const match of cleaned.matchAll(compound)) {
    const isShortCap = /^cap(?!stone)/.test(match[0]);
    if (isShortCap) {
      const after = cleaned.slice((match.index ?? 0) + match[0].length);
      if (!match[2] && /^\s+(?:bang|giay|chung chi|lai|so|lan|hoc bong)\b/.test(after)
          && !/\b(?:capstone|do an|bao ve|bao cao|hoi dong|cmu)\b/.test(cleaned)) {
        continue;
      }
    }
    levels.add(match[1]);
    if (match[2]) levels.add(match[2]);
  }
  return [...levels];
}

// Khi số học phần đã được nêu, bỏ nguồn chỉ nhắc đến Capstone còn lại.
export function matchesCapstone(question: string, title: string, passage = "") {
  const requested = capstoneLevels(question);
  if (!requested.length) return true;
  const offered = capstoneLevels(title + " " + passage);
  return !offered.length || offered.some(level => requested.includes(level));
}

const queryVectors = new QueryVectorCache();
const retrievalCache = new EvidenceCache<{
  results: Evidence[];
  fetchedPages: { title: string; pages: number[]; revisionId?: string }[];
  availableScopes: string[];
}>();

function collectFetchedPages(
  items: { title: string; revisionId?: string; page: number; pageEnd?: number }[],
  into = new Map<string, { title: string; pages: Set<number>; revisionId?: string }>(),
) {
  for (const item of items) {
    const key = item.revisionId || item.title;
    if (!key) continue;
    const entry = into.get(key) ?? {
      title: item.title,
      pages: new Set<number>(),
      ...(item.revisionId ? { revisionId: item.revisionId } : {}),
    };
    const start = Math.max(1, Math.trunc(item.page || 1));
    const end = Math.max(start, Math.min(start + 20, Math.trunc(item.pageEnd || start)));
    for (let p = start; p <= end; p++) entry.pages.add(p);
    into.set(key, entry);
  }
  return into;
}

function serializeFetchedPages(
  map: Map<string, { title: string; pages: Set<number>; revisionId?: string }>,
): { title: string; pages: number[]; revisionId?: string }[] {
  return [...map.values()]
    .map((entry) => ({
      title: entry.title,
      pages: [...entry.pages].sort((a, b) => a - b),
      ...(entry.revisionId ? { revisionId: entry.revisionId } : {}),
    }))
    .filter((entry) => entry.pages.length > 0);
}
type ChunkRow = {
  id: string;
  document_id: string;
  revision_id: string;
  title: string;
  version: number;
  page: number;
  page_end: number;
  section: string;
  text: string;
  scope: string;
  source_url: string | null;
  mime: string;
  search_text: string;
  issued_on: string | null;
  effective_from: string | null;
  effective_until: string | null;
  scope_key: string | null;
};
function validity(row: Pick<ChunkRow, "issued_on" | "effective_from" | "effective_until" | "scope_key">) {
  return { issuedOn: row.issued_on, effectiveFrom: row.effective_from, effectiveUntil: row.effective_until, scopeKey: row.scope_key };
}
function usable(row: Pick<ChunkRow, "issued_on" | "effective_from" | "effective_until" | "scope_key">, question: string) {
  return usableForQuestion(row, question);
}
// Không chỉ dựa vào active_revision: phiên bản cũng phải thực sự ở trạng thái công bố.
const select = `SELECT c.*,r.title_snapshot title,r.scope_snapshot scope,r.source_url,r.mime,r.version,r.issued_on,r.effective_from,r.effective_until,r.scope_key FROM chunks c JOIN documents d ON d.id=c.document_id JOIN revisions r ON r.id=c.revision_id AND r.document_id=d.id WHERE d.deleted_at IS NULL AND d.active_revision=c.revision_id AND r.status='published'`;
// Nhận diện câu hỏi về học phí, kể cả cách hỏi giá một tín chỉ.
export function tuitionQuestion(question: string) {
  if (/학비|등록금|学费|學費|फीस|ट्यूशन|शिक्षण\s*शुल्क|ค่าเทอม|ค่าเล่าเรียน|学費|授業料|ຄ່າຮຽນ|ຄ່າເທີມ/u.test(question)) return true;
  const text = normalize(question);
  return (
    /hoc phi|khoan phai tra|khoan phai nop|tuition|(?:credit|semester) fee|cost per credit/.test(text) ||
    (/\b(?:1|mot|moi)\s+tin(?:\s+chi)?\b/.test(text) &&
      /\b(?:bao nhieu|gia|phi|tien|cost|price)\b/.test(text) &&
      !/\b(?:gio|tiet|hours?)\b/.test(text))
  );
}
export function questionCohort(question: string) {
  return questionCohorts(question)[0];
}
export function questionCohorts(question: string) {
  return [
    ...new Set(
      [
        ...normalize(question).matchAll(/\bk\s*(\d{2})\b|\bkhoa\s*(\d{2})\b/g),
      ].map((match) => match[1] || match[2]),
    ),
  ];
}
export function questionMajorCodes(question: string) {
  const cleaned = normalize(question).replace(
    /\b(?:(?:chu|nhung|ma)\s+)?(?:khong phai|ko phai|k phai|khong hoc|not)\s+(?:(?:chuan|chuong trinh|he)\s+)?(?:cmu|psu|pnu|csu|vjj)\b/g,
    " ",
  );
  // Bỏ qua mã học phần kiểu CMU-IS 451, CMU-SE 450, MGT 403, CS 466 để không nhầm thành mã chuyên ngành.
  const coursePrefixRe = /(?:^|[\s(,.;:])(?:[a-z]{2,6}-[a-z]{1,5}|(?:se|is|cs|it|mgt|acc|fin|mar|eng|hos|tou|avi|evt|law|med|pha|nur|arc|civ|ele|mec|pos|phi|eco|sta|mat|phy|che|bio))\s+$/i;
  return [
    ...new Set(
      [...cleaned.matchAll(/\b(\d{3})(?:\s*\(([a-z]+)\)|\s+(?:(?:chuan|chuong trinh)\s+)?(cmu|psu|pnu|csu|vjj)\b)?(?![\w(])/g)]
        .filter((match) => {
          const before = cleaned.slice(0, match.index || 0);
          if (coursePrefixRe.test(before)) return false;
          return !/^\s*(?:tin chi|credits?|dong|vnd|ngay|days?|%|hours?)/.test(
            cleaned.slice((match.index || 0) + match[0].length),
          );
        })
        .map((match) => {
          const suffix = (match[2] || match[3] || "").toLowerCase();
          return suffix ? `${match[1]}(${suffix})` : match[1];
        }),
    ),
  ];
}
export function expand(question: string) {
  const text = normalize(question);
  const synonyms: [RegExp, string][] = [
    [/tuition|fees?/g, "hoc phi don gia tin chi hoc ky"],
    [/graduat|diploma|degree/g, "tot nghiep dieu kien"],
    [/register|enrol/g, "dang ky hoc phan"],
    [/grade|score|gpa/g, "diem trung binh tich luy"],
    [/prerequisite/g, "tien quyet"],
    [/withdraw/g, "rut huy bo dang ky"],
    [/english|ielts|toeic/g, "ngoai ngu chung chi"],
    // Bổ sung từ tương đương để tìm được tài liệu tiếng Việt từ câu hỏi tiếng Anh.
    [/\b(?:exam|examination|test)\b/g, "thi kiem tra lich thi"],
    [/\b(?:schedule|timetable)\b/g, "lich hoc lich thi thoi khoa bieu"],
    [/\b(?:pay|payment|transfer|bank|cash)\b/g, "nop thanh toan chuyen khoan ngan hang tien mat"],
    [/\b(?:credit|credits)\b/g, "tin chi"],
    [/\b(?:scholarship|scholarships)\b/g, "hoc bong"],
    [/\b(?:lecturer|lecturers|professor|teacher|faculty)\b/g, "giang vien giang day khoa"],
    [/\b(?:contact|phone|address|office)\b/g, "lien he dien thoai dia chi van phong"],
    [/\b(?:residence|accommodation|off-campus)\b/g, "khai bao ngoai tru noi o"],
    [/\b(?:ktx|ky tuc xa|noi tru|dorm|dormitory|hostel)\b/g, "ky tuc xa ktx noi tru"],
    [/\b(?:evaluation|evaluate|assessment)\b/g, "danh gia khao sat"],
    [/\b(?:conduct|training)\b/g, "ren luyen diem ren luyen"],
    [/\b(?:drl|diem rl|diem ren luyen|danh gia ren luyen|cham ren luyen|xep loai ren luyen)\b/g, "diem ren luyen danh gia ren luyen"],
    [/\b(?:rules|regulations|policy)\b/g, "noi quy quy dinh quy che"],
    [/\b(?:classroom|laboratory|lab)\b/g, "lop hoc phong hoc phong may"],
    [/\b(?:muon phong|dat phong|dang ky phong|co so vat chat|csvc|hoi truong|phong hoi thao|san bai|book(?:ing)? room|auditorium|facilities)\b/g, "muon phong co so vat chat hoi truong su dung phong"],
    [/\b(?:advisor|adviser|co van hoc tap|cvht)\b/g, "co van hoc tap cvht"],
    // Đồng nghĩa thực tế cho hướng dẫn myDTU, Sakai, Zoom và thủ tục sinh viên (tránh chèn từ chung như "sinh vien" hay "tin chi").
    [/\bmic(?:ro)?\b/g, "micro am thanh loa"],
    [/\b(?:dien thoai|smartphone|mobile|ios|android|ung dung|app)\b/g, "dien thoai di dong ung dung mobile"],
    [/\b(?:mail truong|email truong|mail sv|mail sinh vien|email sinh vien|email dtu|mail dtu|dtu\.edu\.vn|tai khoan email|outlook|office 365)\b/g, "email tai khoan dtu"],
    [/\b(?:quen mat khau|quen pass|quen mk|mat mat khau|doi mat khau|cap lai mat khau|khoi phuc mat khau|reset password|forgot password|bi khoa tai khoan|khoa tai khoan)\b/g, "quen mat khau cap lai mat khau tai khoan dang nhap mydtu"],
    [/\b(?:the sinh vien|the sv|mat the|lam lai the|cap lai the|doi the|student (?:id|card)|lost (?:id|card))\b/g, "the sinh vien cap lai lam lai mat the"],
    [/\b(?:nvqs|nghia vu quan su|hoan nghia vu)\b/g, "tam hoan nghia vu quan su giay xac nhan"],
    [/\b(?:giay xac nhan(?: sinh vien)?|xac nhan sinh vien|xac nhan dang hoc)\b/g, "giay xac nhan sinh vien dang hoc"],
    [/\b(?:gdqp|giao duc quoc phong)\b/g, "giao duc quoc phong an ninh gdqp"],
    [/\b(?:gdtc|giao duc the chat)\b/g, "giao duc the chat gdtc"],
    [/\b(?:het khoa|qua khoa|tra no)\b/g, "het khoa"],
    [/\b(?:nop bai|bai tap|assignment)\b/g, "nop bai tap lam bai tap tu luan thu muc drop box dropbox assignments gui bai dinh kem tep bai lam sakai"],
    [/\b(?:dkhp|dkmh|dk\s*hp|dang k[yi] mon|dang k[yi] hoc phan|dang k[yi] tin chi|mo lop|mo hoc phan|mo dang ky|dang k[yi] bo sung)\b/g, "dang ky hoc phan mo lop bo sung"],
    [/\btc\b/g, "tin chi"],
    [/\b(?:rut hoc phan|rut mon|rut bot hoc phan|rut bot mon|huy hoc phan|huy mon|huy lop|bo lop|rut w|diem w|diem r|w\/?r|drop course)\b/g, "rut hoc phan huy bo dang ky diem w diem r"],
    [/\b(?:sakai|lms|e-?learning)\b/g, "sakai lms"],
    [/\b(?:mydtu|my dtu|cong thong tin|tk mydtu|tai khoan mydtu)\b/g, "mydtu tai khoan"],
    [/\b(?:nghi tet|tet nguyen dan|lich nghi|nghi le|nghi he|holidays?|lunar new year|academic calendar)\b/g, "khung ke hoach hoc tap tet nguyen dan nghi le"],
    [/\b(?:khung ke hoach|ke hoach hoc tap|ke hoach nam hoc)\b/g, "khung ke hoach hoc tap nam hoc hoc ky"],
    [/\b(?:xoa diem f|hoc lai|cai thien diem|diem f|rot mon|truot mon|no mon)\b/g, "hoc lai hoc cai thien cai thien diem quy dinh 3197 tinh diem lan hoc cuoi cung diem lan hoc sau cung"],
    [/\b(?:mien thi|mien khao sat|ielts|toeic|vstep|mos|ic3|chuan dau ra)\b/g, "mien khao sat chuan dau ra ngoai ngu tin hoc ke hoach tot nghiep"],
    [/\b(?:xep loai (?:bang )?tot nghiep|ha (?:mot )?(?:bac|muc) xep loai)\b/g, "quy che dao tao quy dinh 3197 thong tu 56 xep loai tot nghiep ha muc"],
    [/\b(?:xet tot nghiep|xet tn|dieu kien tot nghiep|dieu kien tn|cong nhan tot nghiep|tot nghiep som)\b/g, "tot nghiep xet tot nghiep dieu kien cong nhan tot nghiep"],
    [/\b(?:nhan bang|cap bang|trao bang|lay bang|phat bang|le tot nghiep|bang tot nghiep)\b/g, "nhan bang cap bang van bang xet tot nghiep chung chi"],
    [/\b(?:kltn|khoa luan)\b/g, "khoa luan tot nghiep kltn"],
    [/\b(?:datn|do an tot nghiep)\b/g, "do an tot nghiep datn"],
    [/\b(?:tttn|thuc tap tot nghiep)\b/g, "thuc tap tot nghiep"],
    [/\b(?:chuyen truong|chuyen nganh|doi nganh|chuyen chuong trinh|change major)\b/g, "chuyen nganh chuyen truong chuyen chuong trinh quy dinh 3197 dao tao dai hoc don de nghi don xin mau don mau 7.1 mau 7.2"],
    [/\b(?:chuyen lop|doi lop|chuyen nhom lop|doi nhom lop|switch class|change class)\b/g, "chuyen lop doi lop hoc phan don dang ky"],
    [/\b(?:bao luu|tam dung hoc|tam ngung hoc|nghi hoc tam thoi|leave of absence|defer)\b/g, "bao luu nghi hoc tam thoi bao luu ket qua hoc tap mau don de nghi bao luu quy dinh 3197 thong tu 56"],
    [/\b(?:thoi hoc|nghi hoc han|xin nghi hoc|hoc lai sau (?:bao luu|nghi)|quay lai hoc|nhap hoc lai|rut ho so|drop out)\b/g, "thoi hoc xet hoc lai sau thoi gian nghi bao luu mau don"],
    [/\b(?:bang diem|phu luc van bang|giay chung nhan tot nghiep|cap ban sao)\b/g, "don xin bang diem giay chung tot nghiep phu luc van bang"],
    [/\b(?:sai diem|nham diem|sua diem|dieu chinh diem)\b/g, "don de nghi dieu chinh diem qua trinh"],
    [/\b(?:vay von|tin dung sinh vien|ngan hang chinh sach)\b/g, "huong dan vay von tin dung sinh vien giay xac nhan"],
    [/\b(?:hbkkht|hbkk|hoc bong khuyen khich|xet hoc bong|dieu kien hoc bong|xet hb|nhan hb)\b/g, "hoc bong khuyen khich hoc tap"],
    [/\b(?:(?:mien|giam|ho tro)(?:\s+dong)?\s+hoc phi|nghi dinh 238|nghi dinh 81|quyet dinh 1229|tuition (?:waiver|discount|reduction|exemption))\b/g, "mien giam hoc phi nghi dinh 238 quyet dinh 1229"],
    [/\bmien giam\b/g, "mien giam ho tro"],
    [/\b(?:e-?lib|thu vien|muon sach|gia han sach|tra sach)\b/g, "huong dan muon tra gia han sach thu vien elib"],
    [/\b(?:truc tuyen|online)\b/g, "truc tuyen online"],
    [/\b(?:phuc khao|xem lai bai thi|cham lai)\b/g, "phuc khao xem xet lai bai thi kthp trung tam khao thi quyet dinh 300 quy dinh 3197 don de nghi"],
    [/\b(?:vang thi|bo thi)\b/g, "vang thi bo thi ly do chinh dang hoan thi"],
    [/\b(?:bhyt|bao hiem y te)\b/g, "bhyt bao hiem y te thong bao dot thu bhyt"],
    [/\b(?:ngoai tru|khai bao ngoai tru|dang ky ngoai tru|tam tru)\b/g, "ngoai tru khai bao thong tin ngoai tru quy dinh cong tac sinh vien mydtu"],
    [/\b(?:song bang|hoc 2 nganh|hai chuong trinh|canh bao hoc vu|canh bao ket qua hoc tap|buoc thoi hoc|xu ly ket qua hoc tap)\b/g, "hoc cung luc hai chuong trinh canh bao ket qua hoc tap xu ly ket qua hoc tap buoc thoi hoc quy dinh 3197"],
  ];
  const dropCourseDiacritic = /(?:^|[^\p{L}\p{N}])bỏ\s+(?:bớt\s+)?(?:môn|học\s+phần)(?![\p{L}\p{N}])/iu.test(
    question.normalize("NFC"),
  )
    ? "rut hoc phan huy bo dang ky diem w diem r "
    : "";
  return (
    text +
    " " +
    (tuitionQuestion(question) ? "hoc phi don gia tin chi " : "") +
    dropCourseDiacritic +
    synonyms
      .filter(([re]) => re.test(text))
      .map(([, words]) => words)
      .join(" ")
  );
}
const articleHeadings = () => /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+)?(?:Điều|Article)[ \t]+(\d{1,3})[.:][^\r\n]*/giu;

function publishedArticle(pages: SourcePage[], article: string) {
  const segments = pages.map(page => ({ ...page, texts: [...page.text.matchAll(articleHeadings())] }));
  for (const [index, page] of segments.entries()) {
    const heading = page.texts.find(item => item[1] === article);
    if (!heading) continue;
    const parts: string[] = [];
    let last = page.page;
    let closed = false;
    for (const candidate of segments.slice(index, index + 4)) {
      if (candidate.page > last + 1 || isTableExcerpt(candidate.text)) break;
      const start = candidate === page ? heading.index ?? 0 : 0;
      const end = candidate.texts.find(item => candidate !== page || (item.index ?? 0) > start)?.index;
      const text = candidate.text.slice(start, end).trim();
      if (text) { parts.push(text); last = candidate.page; }
      if (end !== undefined) { closed = true; break; }
    }
    const text = parts.join("\n\n");
    if (closed && text && text.length <= 14000) return { text, page: page.page, pageEnd: last, section: heading[0].trim() };
  }
}

export function focusedEvidenceText(source: Evidence, question: string, limit = 2600) {
  const text = source.text;
  // Schedules and other structured rows must retain both column labels and values.
  if (text.length <= limit || isTableExcerpt(text)) return text;
  const anchor = source.matchedText?.trim();
  const headingOnly = anchor === source.section || /^(?:Điều|Article) \d+[.:]/i.test(anchor || "") && !anchor?.includes("\n");
  let position = anchor && !headingOnly ? text.indexOf(anchor) : -1;
  if (position < 0 && anchor && !headingOnly) {
    const prefix = anchor.split(/\r?\n/).find(line => line.trim().length > 20)?.trim().slice(0, 90);
    if (prefix) position = text.indexOf(prefix);
  }
  if (position < 0) {
    const ranked = [...text.matchAll(/[^\r\n]+/g)].map(line => ({ position: line.index ?? 0, score: webRelevance(line[0], question) }));
    ranked.sort((a, b) => b.score - a.score);
    position = ranked[0]?.position ?? 0;
  }
  // Keep the article heading and its qualifications when the match is near the end of a page.
  const headings = [...text.matchAll(articleHeadings())];
  const previous = headings.findLast(heading => (heading.index ?? 0) <= position);
  const next = headings.find(heading => (heading.index ?? 0) > position);
  const sectionStart = previous?.index ?? 0;
  const sectionEnd = next?.index ?? text.length;
  if (sectionEnd - sectionStart <= limit) return text.slice(sectionStart, sectionEnd).trim();
  const anchorLength = Math.min(anchor?.length ?? 300, Math.floor(limit / 2));
  const start = Math.max(sectionStart, Math.min(position - Math.floor(limit / 3), sectionEnd - limit));
  const end = Math.min(sectionEnd, Math.max(start + limit, position + anchorLength));
  if (start === sectionStart && end === sectionEnd) return text.slice(start, end).trim();
  return [start > sectionStart ? "[Đầu đoạn đã lược bớt]" : "", text.slice(start, end).trim(),
    end < sectionEnd ? "[Cuối đoạn đã lược bớt]" : ""].filter(Boolean).join("\n");
}

// Prose clauses often continue across a page or a list. Keep table rows atomic,
// but give the agent whole source pages so a matching heading cannot hide the
// remaining conditions. Citation text is taken verbatim from saved pages.
export function withPageContext(
  anchors: Evidence[],
  pagesByRevision: Map<string, SourcePage[]>,
  requestedArticle?: string | ((anchor: Evidence) => string | undefined),
): Evidence[] {
  const seen = new Set<string>();
  let characters = 0;
  const articles = new Map<string, ReturnType<typeof publishedArticle>>();
  const result: Evidence[] = [];
  for (const anchor of anchors) {
    const article = typeof requestedArticle === "function" ? requestedArticle(anchor) : requestedArticle;
    const tableRow = isTableExcerpt(anchor.text);
    const sourcePages = pagesByRevision.get(anchor.revisionId) || [];
    if (article && !tableRow) {
      const articleKey = anchor.revisionId + ":" + article;
      if (!articles.has(articleKey)) articles.set(articleKey, publishedArticle(sourcePages, article));
      const section = articles.get(articleKey);
      if (section && anchor.page <= section.pageEnd && anchor.pageEnd >= section.page) {
        const key = anchor.revisionId + ":article:" + article;
        if (!seen.has(key)) {
          seen.add(key);
          characters += section.text.length;
          result.push({ ...anchor, ...section, matchedText: section.section });
        }
        continue;
      }
    }
    const pages = sourcePages.filter(
      (p) => p.page >= anchor.page && p.page <= anchor.pageEnd,
    );
    const text = pages.map((p) => p.text).join("\n\n");
    const tuitionTablePage = /\bhoc phi\b/.test(normalizeText(anchor.title)) && pages.some((p) => /^\d+\s*\|/m.test(p.text));
    const expanded =
      !tableRow &&
      text &&
      !tuitionTablePage &&
      text.length <= 14000 &&
      characters + text.length <= 60000;
    const key = expanded
      ? `${anchor.revisionId}:${anchor.page}-${anchor.pageEnd}`
      : anchor.chunkId;
    if (seen.has(key)) continue;
    seen.add(key);
    characters += expanded ? text.length : anchor.text.length;
    result.push(expanded ? { ...anchor, text, matchedText: anchor.text } : anchor);
  }
  return result;
}
// Tìm dòng học phí theo khóa và mã ngành để hạn chế nhầm giữa các chương trình.
export async function exactTuitionEvidence(
  question: string,
): Promise<Evidence[]> {
  const codes = questionMajorCodes(question);
  if (!codes.length) return [];
  const results = tuitionEvidence(await exactTuitionRows(codes), question);
  if (results.length) {
    recordRetrievalDiagnostics({ fetchedPages: serializeFetchedPages(collectFetchedPages(results)) });
  }
  return results;
}

function exactTuitionRows(codes: string[]) {
  const indexed = `c.id IN (SELECT t.chunk_id FROM tuition_table_rows t WHERE t.major_code IN (${codes.map(() => "?").join(",")}))`;
  const legacy = `NOT EXISTS (SELECT 1 FROM tuition_table_rows t WHERE t.revision_id=c.revision_id)
    AND (${codes.map(() => "c.text LIKE ?").join(" OR ")})`;
  return timeChatStage("search", "exact_tuition_sql", () => rows<ChunkRow>(
    `${select} AND ${indexed} UNION ALL ${select} AND ${legacy} ORDER BY id`,
    ...codes, ...codes.map(code => `%| ${code.toUpperCase()} |%`),
  ));
}

export async function tuitionCatalogueEvidence(period: string, cohort?: string, includeAllRows = false) {
  const records = await rows<ChunkRow>(
    `${select} AND r.mime='application/pdf' AND r.title_snapshot LIKE ? AND r.scope_snapshot LIKE ?
       AND (?=1 OR c.page=2 OR (c.page=1 AND r.title_snapshot LIKE '%K27%'))
       ORDER BY c.page, c.id`,
    `%khóa K${cohort || "%"}% - Năm học ${period}`,
    "%đơn vị%",
    includeAllRows ? 1 : 0,
  );
  const results = tuitionEvidence(records, `Học phí năm học ${period}`);
  if (results.length) {
    recordRetrievalDiagnostics({ fetchedPages: serializeFetchedPages(collectFetchedPages(results)) });
  }
  return results;
}

function tuitionEvidence(records: ChunkRow[], question: string): Evidence[] {
  return records.filter(c => usable(c, question)).map((c, i) => ({
    id: `S${i + 1}`,
    chunkId: c.id,
    documentId: c.document_id,
    revisionId: c.revision_id,
    title: c.title,
    version: c.version,
    page: c.page,
    pageEnd: c.page_end,
    section: c.section,
    text: c.text,
    scope: c.scope + (c.effective_from && c.effective_until ? "" : " [Chưa xác minh đầy đủ thời hạn hiệu lực; không khẳng định đang có hiệu lực.]"),
    ...(c.source_url ? { url: c.source_url } : {}),
    score: 1,
    ...validity(c),
  }));
}

// Use ordinary academic equivalents when matching prose in an explicitly named document.
export function documentEvidenceWords(text: string) {
  return normalize(text)
    .replace(/\btruong khac\b/g, "co so dao tao khac")
    .replace(/\bcan cu vao\b/g, "dua tren")
    .replace(/\b(?:si so|sy so|so luong sinh vien)\b/g, "so sinh vien")
    .replace(/\bcong nhan tin chi\b/g, "cong nhan chuyen doi tin chi")
    .replace(/\bcho khoa nao\b/g, "doi voi khoa tuyen sinh");
}

const searchStopWords = new Set(
  "la gi em toi the and can what how cho cua bao nhieu xin minh duoc voi hoac nhu nao o dau hay va khi tai tu den cac nhung nay vay nhe nhi nha sao"
    .split(" "),
);

export const concurrentStudyQuery = /\b(?:hoc (?:cung luc|dong thoi) (?:(?:hai|2) )?(?:nganh|chuong trinh)|hoc them (?:mot )?(?:nganh|chuong trinh)|chuong trinh thu hai|song bang|hai van bang)\b/;
export const concurrentStudyHeading = /^dieu \d+\.\s*hoc (?:cung luc|dong thoi) (?:hai|2) chuong trinh\b/;

function searchTerms(query: string) {
  return [...new Set(query.match(/[a-z0-9]{2,}/g) ?? [])].filter(term => !searchStopWords.has(term)).slice(0, 36);
}

function lexicalCandidates(terms: string[], revisions: string[], limit: 25 | 100, step: string, operator: "OR" | "AND" = "OR") {
  if (!terms.length) return Promise.resolve([]);
  const filter = revisions.map(() => "?").join(",");
  // Filter before LIMIT so unpublished or out-of-scope chunks cannot use up the shortlist.
  const sql = cloudDatabase()
    ? `SELECT f.id FROM chunks_fts f JOIN chunks c ON c.id=f.id,
       websearch_to_tsquery('simple', ?) q
       WHERE f.search_vector @@ q AND c.revision_id IN (${filter})
       ORDER BY ts_rank_cd(f.search_vector,q) DESC LIMIT ${limit}`
    : `SELECT chunks_fts.id FROM chunks_fts JOIN chunks c ON c.id=chunks_fts.id
       WHERE chunks_fts MATCH ? AND c.revision_id IN (${filter})
       ORDER BY bm25(chunks_fts) LIMIT ${limit}`;
  const queryExpr = operator === "AND"
    ? terms.map(term => `"${term}"`).join(" ")
    : terms.map(term => `"${term}"`).join(" OR ");
  return timeChatStage("search", step, () => rows<{ id: string }>(sql, queryExpr, ...revisions));
}

// Kết hợp các cách tìm kiếm để lấy những đoạn nguồn liên quan đến câu hỏi.
function titleWords(text: string) {
  return (normalize(text).match(/[a-z0-9]+/g) || []).join(" ");
}

export type RetrievalMode = "lexical" | "hybrid";

export function retrieve(
  question: string,
  mode: RetrievalMode = process.env.RAG_LEXICAL_ONLY === "true" ? "lexical" : "hybrid",
): Promise<Evidence[]> {
  return timeChatStage("search", "indexed_documents", () => retrieveEvidence(question, mode));
}

export function exactExamEvidence(question: string, exam: NonNullable<ReturnType<typeof examQuery>>): Promise<Evidence[]> {
  return timeChatStage("search", "indexed_exam_rows", async () => {
    const compact = exam.course.replace(" ", "");
    const records = await rows<ChunkRow>(
      select + " AND (UPPER(c.text) LIKE ? OR UPPER(c.text) LIKE ?)", "%" + exam.course + "%", "%" + compact + "%");
    const results: Evidence[] = records.filter(c => usable(c, question) && c.source_url && sourceAssessment(c.source_url).tier === "official" &&
      /\b(?:lich thi|danh sach thi|exam schedule)\b/.test(normalize(c.title)) &&
      !/\b(?:du kien|ban nhap)\b/.test(normalize(c.title)) && matchesExamRow(c.text, exam)).map((c, index) => ({
      id: "E" + (index + 1), chunkId: c.id, documentId: c.document_id,
      revisionId: c.revision_id, title: c.title, version: c.version,
      page: c.page, pageEnd: c.page_end, section: c.section,
      text: c.text, scope: c.scope, score: 1, ...validity(c), url: c.source_url!, sourceTier: "official" as const,
    }));
    if (results.length) {
      recordRetrievalDiagnostics({ fetchedPages: serializeFetchedPages(collectFetchedPages(results)) });
    }
    return results;
  });
}

const titleStopWords = new Set([
  "huong", "dan", "quy", "dinh", "che", "thong", "bao", "tai", "lieu", "cho", "sinh", "vien",
  "dai", "hoc", "duy", "tan", "dtu", "nam", "khoa", "ban", "cua", "ve", "va", "cac", "theo",
  "voi", "trong", "khi", "lam", "sao", "nhu", "the", "nao", "em", "minh", "toi", "khong",
  "duoc", "can", "muon", "xin", "xem", "hoi", "tren", "bang", "nhung", "mot", "hai", "hay",
  "hoac", "nhieu", "file", "pdf", "docx", "xlsx", "link", "trang", "so", "muc", "dieu",
]);
const anchorTitleTerms = new Set([
  "zoom", "sakai", "mydtu", "vietinbank", "mbbank", "bidv", "agribank", "vnpay", "momo",
  "lms", "elearning", "nvqs", "kltn", "datn", "turnitin", "coursera", "outlook", "teams",
  "gdqp", "gdtc", "bhyt",
]);
function extractMonthYears(text: string): Set<string> {
  const out = new Set<string>();
  const re = /\bthang\s+0?(\d{1,2})\s*(?:\/|-|nam\s+)(20\d{2})\b/g;
  for (const m of text.matchAll(re)) {
    const month = Number(m[1]);
    if (month >= 1 && month <= 12) out.add(`${month}-${m[2]}`);
  }
  return out;
}

export function scoreTitleMatch(question: string, title: string): number {
  const qNorm = normalizeText(question);
  const qExpanded = normalizeText(expand(question));
  const tNorm = normalizeText(title);
  if (!qNorm || !tNorm) return 0;
  const qMonthYears = extractMonthYears(qNorm);
  const tMonthYears = extractMonthYears(tNorm);
  let monthYearMatch = false;
  if (qMonthYears.size > 0 && tMonthYears.size > 0) {
    monthYearMatch = [...qMonthYears].some((my) => tMonthYears.has(my));
    // Không ưu tiên tài liệu ghi rõ đợt tháng/năm khác với đợt người dùng hỏi (VD: hỏi tháng 9/2026 không boost tháng 12/2026).
    if (!monthYearMatch) return 0;
  }
  const qSemesters = extractSemesters(qNorm);
  const tSemesters = extractSemesters(tNorm);
  let semesterMatch = false;
  if (qSemesters.length > 0 && tSemesters.length > 0) {
    semesterMatch = tSemesters.some((s) => qSemesters.includes(s));
    if (!semesterMatch) return 0;
  }
  // Khớp chính xác tên đơn vị trong các tài liệu danh bạ nhân sự (VD: "Tra cứu nhân sự – Khoa Y", "Khoa Dược", "Trường Kinh tế & Kinh doanh"),
  // tránh bị rơi từ ngắn 1 ký tự ("y") hoặc stopword ("duoc") hay khác biệt "&" vs "và".
  const unitDirMatch = tNorm.match(/^(?:tra cuu nhan su|danh sach giang vien[^-–:]*|danh ba giang vien|faculty directory)\s*[-–:]\s*(.+)$/);
  if (unitDirMatch && /\b(?:nhan su|giang vien|can bo|lanh dao|truong khoa|bo mon|danh ba|faculty|staff|lecturer|professor|nhung ai)\b/.test(qNorm)) {
    const unitNorm = unitDirMatch[1].replace(/\s*&\s*/g, " va ").replace(/[^a-z0-9]+/g, " ").trim();
    const qClean = qNorm.replace(/\s*&\s*/g, " va ").replace(/[^a-z0-9]+/g, " ").trim();
    if (unitNorm.length >= 5) {
      const escapedUnit = unitNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?:^| )${escapedUnit}(?:$| )`).test(qClean)) return 0.15;
      const shortUnit = unitNorm.replace(/\bva\b/g, "").replace(/\s+/g, " ").trim();
      const shortQ = qClean.replace(/\bva\b/g, "").replace(/\s+/g, " ").trim();
      if (shortUnit.length >= 6 && new RegExp(`(?:^| )${shortUnit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$| )`).test(shortQ)) return 0.14;
    }
  }
  const qTokens = new Set(
    qNorm.split(/[^a-z0-9]+/).filter((token) => (token.length >= 3 || /^k\d{2}$/.test(token)) && !titleStopWords.has(token)),
  );
  const qExpandedTokens = new Set(
    qExpanded.split(/[^a-z0-9]+/).filter((token) => (token.length >= 3 || /^k\d{2}$/.test(token)) && !titleStopWords.has(token)),
  );
  const tTokens = [...new Set(
    tNorm.split(/[^a-z0-9]+/).filter((token) => (token.length >= 3 || /^k\d{2}$/.test(token)) && !titleStopWords.has(token)),
  )];
  if (!qExpandedTokens.size || !tTokens.length) return 0;
  let anchorHits = (monthYearMatch ? 2 : 0) + (semesterMatch ? 1 : 0);
  let directHits = 0;
  let expandedHits = 0;
  for (const token of tTokens) {
    if (qTokens.has(token)) {
      directHits++;
      if (anchorTitleTerms.has(token)) anchorHits++;
    } else if (qExpandedTokens.has(token)) {
      expandedHits++;
      if (anchorTitleTerms.has(token)) anchorHits++;
    }
  }
  let phraseBonus = (monthYearMatch ? 0.055 : 0) + (semesterMatch ? 0.025 : 0);
  for (const phrase of [
    "dang ky", "tai khoan", "su dung", "ngoai tru", "khao sat", "thu vien", "hoc bong",
    "ren luyen", "nghia vu quan su", "tam hoan", "bao hiem", "nop bai",
    "hoan thi", "thi ghep", "ke hoach hoc tap", "nhan bang", "tot nghiep",
    "quy che dao tao", "quy dinh 3197", "thong tu 56",
    "the sinh vien", "cap lai the", "diem ren luyen", "chuyen nganh", "chuyen lop",
    "rut hoc phan", "mien giam", "ky tuc xa", "co so vat chat", "hoi truong",
    "muon phong", "quen mat khau", "tai khoan mydtu",
  ]) {
    const matchedDirect = qNorm.includes(phrase) && tNorm.includes(phrase);
    const matchedExpanded = !matchedDirect && qExpanded.includes(phrase) && tNorm.includes(phrase);
    if (matchedDirect || matchedExpanded) {
      phraseBonus += matchedDirect ? 0.022 : 0.018;
      if ([
        "ngoai tru", "khao sat", "thu vien", "hoc bong", "ren luyen", "nghia vu quan su",
        "bao hiem", "hoan thi", "thi ghep", "ke hoach hoc tap", "quy che dao tao",
        "quy dinh 3197", "thong tu 56", "the sinh vien", "diem ren luyen", "ky tuc xa",
        "co so vat chat", "hoi truong", "quen mat khau",
      ].includes(phrase)) {
        anchorHits++;
      }
    }
  }
  const totalHits = directHits + expandedHits;
  if (anchorHits > 0) {
    return Math.min(monthYearMatch ? 0.16 : 0.11, 0.03 + directHits * 0.015 + expandedHits * 0.008 + phraseBonus);
  }
  if (directHits >= 2 && (directHits >= 3 || directHits / tTokens.length >= 0.25)) {
    return Math.min(0.065, 0.02 + directHits * 0.012 + phraseBonus);
  }
  if (totalHits >= 3 && totalHits / tTokens.length >= 0.5) {
    return Math.min(0.05, 0.018 + totalHits * 0.008 + phraseBonus);
  }
  return 0;
}

async function retrieveEvidence(question: string, mode: RetrievalMode): Promise<Evidence[]> {
  const exam = examQuery(question);
  if (exam) {
    const exact = await exactExamEvidence(question, exam);
    if (exact.length) return exact;
  }

  // Chỉ đưa các phiên bản đang hoạt động vào tập tìm kiếm của sinh viên.
  const allActiveRows = await timeChatStage("search", "active_revisions_sql", () => rows<{
    active_revision: string; document_title: string; revision_title: string;
    issued_on: string | null; effective_from: string | null; effective_until: string | null; scope_key: string | null;
    scope_snapshot: string; source_url: string | null; version: number; has_chunks: boolean | number;
  }>(
    "SELECT d.active_revision,d.title document_title,r.title_snapshot revision_title,r.issued_on,r.effective_from,r.effective_until,r.scope_key,r.scope_snapshot,r.source_url,r.version,EXISTS(SELECT 1 FROM chunks c WHERE c.revision_id=r.id AND c.document_id=d.id) has_chunks FROM documents d JOIN revisions r ON r.id=d.active_revision AND r.document_id=d.id WHERE d.deleted_at IS NULL AND r.status='published'",
  ));
  const todayDate = vietnamToday();
  const hasExplicitYear = /\b20\d{2}\b/.test(question);
  const expiredNamedIds = new Set<string>();
  const filteredReasons: Record<string, number> = {};
  const mismatchedScopeTitles = new Set<string>();
  const mydtuStep = guidePage(question);
  const asksMydtuGuide = Boolean(mydtuStep) || /\b(?:mydtu|my dtu|khai bao ngoai tru|dang ky ngoai tru|danh gia giang vien|khao sat giang vien|danh gia ren luyen|diem ren luyen|cham ren luyen)\b/.test(normalize(question));
  const topicBaseQuestion = question
    .replace(/\b20\d{2}\s*[-–/]\s*20\d{2}\b|\b20\d{2}\b/g, " ")
    .replace(/\b(?:học\s*k[ỳì]|hoc\s*k[yi]|hk|(?<!đăng\s+|dang\s+|chữ\s+|chu\s+)k[ỳìyi])\s*[-.:]?\s*(?:i{1,3}|[123])\b/giu, " ");
  const activeRows: typeof allActiveRows = [];
  const deferredRows: typeof allActiveRows = [];
  for (const r of allActiveRows) {
    if (!r.has_chunks) {
      filteredReasons.published_without_chunks = (filteredReasons.published_without_chunks ?? 0) + 1;
      continue;
    }
    if (usable(r, question)) {
      activeRows.push(r);
      continue;
    }
    deferredRows.push(r);
  }
  const unexpiredActiveRows = activeRows.slice();
  const hasActiveTopicMatch = () =>
    unexpiredActiveRows.some(
      (row) =>
        Math.max(scoreTitleMatch(question, row.document_title), scoreTitleMatch(question, row.revision_title)) >= 0.025,
    );
  for (const r of deferredRows) {
    const validityState = sourceValidityAt(validity(r), todayDate);
    const titleScore = Math.max(scoreTitleMatch(question, r.document_title), scoreTitleMatch(question, r.revision_title));
    const isMydtu = isMydtuGuideTitle(r.revision_title || r.document_title, r.scope_key);
    // Hướng dẫn myDTU bản cũ đã xuất bản vẫn dùng được kèm lưu ý giao diện khi chưa có bản mới hơn phủ cùng thao tác.
    let supersededMydtuGuide = false;
    if (validityState === "expired" && isMydtu && (asksMydtuGuide || titleScore >= 0.02)) {
      const hasNewer = await hasNewerMydtuGuideForStep(question, r.active_revision, mydtuStep?.label, r.scope_key, r.issued_on);
      if (!hasNewer) {
        expiredNamedIds.add(r.active_revision);
        activeRows.push(r);
        continue;
      }
      supersededMydtuGuide = !/\b2021\b/.test(normalize(question));
    }
    // Bảo toàn tài liệu hết hạn chưa có bản mới thay thế (khi câu hỏi không nêu năm cụ thể):
    // - Nếu có scope_key: chỉ chặn khi có tài liệu còn hiệu lực mang cùng scope_key.
    // - Nếu scope_key trống: chỉ giữ khi tiêu đề khớp câu hỏi (>= 0.025) và chưa có tài liệu còn hiệu lực cùng chủ đề.
    if (!supersededMydtuGuide && !hasExplicitYear && validityState === "expired") {
      const canRescue = r.scope_key
        ? !unexpiredActiveRows.some((row) => row.scope_key === r.scope_key)
        : !hasActiveTopicMatch() && titleScore >= 0.025;
      if (canRescue) {
        expiredNamedIds.add(r.active_revision);
        activeRows.push(r);
        continue;
      }
    }
    const baseScore = Math.max(
      scoreTitleMatch(topicBaseQuestion, r.document_title),
      scoreTitleMatch(topicBaseQuestion, r.revision_title),
    );
    if (baseScore >= 0.03) {
      mismatchedScopeTitles.add(r.revision_title || r.document_title);
    }
    filteredReasons.unusable_validity = (filteredReasons.unusable_validity ?? 0) + 1;
  }
  // Kiểm tra tên tài liệu chưa xuất bản / đang chờ duyệt để ghi chẩn đoán cho quản trị (tuyệt đối không lộ nội dung).
  const pendingRows = await timeChatStage("search", "pending_titles_sql", () => rows<{
    document_title: string; revision_title: string; status: string;
  }>(
    "SELECT d.title document_title,r.title_snapshot revision_title,r.status FROM documents d JOIN revisions r ON r.document_id=d.id WHERE d.deleted_at IS NULL AND (d.active_revision IS NULL OR d.active_revision<>r.id) AND r.status IN ('ready','queued','running','failed') AND r.version=(SELECT MAX(version) FROM revisions WHERE document_id=d.id)",
  )).catch(() => []);
  const unpublishedMatches = pendingRows
    .map((item) => ({
      title: item.document_title || item.revision_title,
      status: item.status,
      score: Math.max(scoreTitleMatch(question, item.document_title), scoreTitleMatch(question, item.revision_title)),
    }))
    .filter((item) => item.score >= 0.035)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ title, status }) => ({ title, status }));
  // Nếu không còn phiên bản phù hợp, dừng ngay để không truy vấn toàn bộ kho vector.
  const active = activeRows.map((r) => r.active_revision);
  if (!active.length) {
    recordRetrievalDiagnostics({
      queryCount: 1,
      filteredReasons,
      unpublishedMatches,
      ...(mismatchedScopeTitles.size ? { availableScopes: [...mismatchedScopeTitles].slice(0, 10) } : {}),
    });
    return [];
  }
  // Kiểm tra trạng thái nguồn mỗi lượt; khóa đổi ngay khi duyệt, gỡ hay sửa ngày/phạm vi.
  const fingerprint = activeRows.map(r => [r.active_revision,r.document_title,r.revision_title,r.issued_on,r.effective_from,r.effective_until,r.scope_key,r.scope_snapshot,r.source_url,r.version]).sort((a,b) => String(a[0]).localeCompare(String(b[0])));
  const { results, fetchedPages, availableScopes } = await retrievalCache.get(question.trim().replace(/\s+/g, " "), [mode, universityDate(), fingerprint], async () => {
  // Mở rộng cách diễn đạt và tách khóa/mã ngành nhằm hỗ trợ cả từ khóa lẫn ngữ nghĩa.
  const query = expand(question),
    cohorts = questionCohorts(question),
    majorCodes = questionMajorCodes(question);
  const terms = searchTerms(query);
  // Khi người hỏi ghi nguyên tên nguồn, giữ vài đoạn từ nguồn đó dù tìm toàn kho bị lấn bởi tài liệu dài.
  const normalizedQuestion = ` ${titleWords(question)} `;
  const named = activeRows.map((source) => ({
    revision: source.active_revision,
    name: [source.document_title, source.revision_title].map(titleWords)
      .filter((title) => title.split(" ").length >= 4 && normalizedQuestion.includes(` ${title} `))
      .sort((a, b) => b.length - a.length)[0],
  })).filter((source) => source.name).sort((a, b) => b.name.length - a.name.length).slice(0, 2);
  const namedRevisions = new Set(named.map((source) => source.revision));
  // Nhận diện nguồn theo từ khóa tiêu đề đặc trưng (VD: myDTU, Sakai, hai PDF Zoom) để tìm sâu bên trong tài liệu đó.
  const titleScored = activeRows
    .map((source) => ({
      revision: source.active_revision,
      boost: Math.max(scoreTitleMatch(question, source.document_title), scoreTitleMatch(question, source.revision_title)),
    }))
    .filter((item) => item.boost > 0)
    .sort((a, b) => b.boost - a.boost)
    .slice(0, 6);
  const titleBoostByRevision = new Map(titleScored.map((item) => [item.revision, item.boost]));
  const titleMatchedIds = titleScored.map((item) => item.revision);
  const strictNoise = new Set([
    "thay", "co", "ong", "ba", "anh", "chi", "ban", "giang", "vien", "cua", "cho", "xin", "hoi", "biet",
    "thu", "tuc", "quy", "trinh", "cach", "dtu", "truong",
    "theo", "trong", "neu", "khoang", "tai", "lieu", "nam",
  ]);
  const rawDirectTerms = searchTerms(normalizeText(question));
  const filteredDirectTerms = rawDirectTerms.filter((t) => !strictNoise.has(t));
  const directTerms = filteredDirectTerms.length >= 2 ? filteredDirectTerms : rawDirectTerms;
  const strictTerms = directTerms.slice().sort((a, b) => b.length - a.length).slice(0, 4);
  const lexicalSearch = lexicalCandidates(terms, active, 100, "lexical_sql");
  // Strict AND lookup on the raw question's most specific terms ensures newly uploaded/short
  // documents are never drowned out by long PDFs repeating generic words in the OR top-100.
  const strictLexicalSearch = strictTerms.length >= 2
    ? lexicalCandidates(strictTerms, active, 25, "strict_lexical_sql", "AND")
    : Promise.resolve([]);
  const exactIds = [...new Set(question.match(/\b\d{7,15}\b/g) || [])].slice(0, 2);
  const exactIdSearch = exactIds.length
    ? lexicalCandidates(exactIds, active, 25, "exact_id_sql")
    : Promise.resolve([]);
  const courseCodeStopPrefix = new Set([
    "DOT", "NAM", "KY", "HK", "SO", "QD", "TT", "TB", "CV", "KH", "PHONG", "TOA", "TANG", "TRANG", "DIEU", "KHOAN", "MUC", "MAU",
  ]);
  const exactCourseCodes = [...new Set(
    [...question.toUpperCase().matchAll(/\b((?:(?:CMU|PSU|CSU|PNU|DTU)-)?[A-Z]{2,4})[\s-]+(\d{3})\b/g)]
      .filter((m) => !courseCodeStopPrefix.has(m[1]))
      .map((m) => `${m[1]} ${m[2]}`),
  )].slice(0, 4);
  const exactCourseSearch = exactCourseCodes.length
    ? timeChatStage("search", "exact_course_code_sql", async () => {
        const filter = active.map(() => "?").join(",");
        return Promise.all(
          exactCourseCodes.map((code) => {
            const compact = code.replace(/\s+/g, "");
            const hyphenated = code.replace(/\s+/g, "-");
            return rows<{ id: string }>(
              `SELECT c.id FROM chunks c
               WHERE c.revision_id IN (${filter})
                 AND (UPPER(c.text) LIKE ? OR UPPER(c.text) LIKE ? OR UPPER(c.text) LIKE ?)
               ORDER BY CASE WHEN UPPER(c.text) LIKE ? OR UPPER(c.text) LIKE ? THEN 0 ELSE 1 END, LENGTH(c.text) DESC, c.page, c.rowid
               LIMIT 6`,
              ...active,
              `%${code}%`,
              `%${compact}%`,
              `%${hyphenated}%`,
              `%${code} -%`,
              `%${code}:%`,
            );
          }),
        );
      })
    : Promise.resolve([] as { id: string }[][]);
  const titleScopedSearch = titleMatchedIds.length
    ? lexicalCandidates(terms, titleMatchedIds, 25, "title_scoped_sql")
    : Promise.resolve([]);
  const concurrentStudy = concurrentStudyQuery.test(normalize(question));
  const policySearch = concurrentStudy
    ? lexicalCandidates(["hoc cung luc hai chuong trinh", "chuong trinh thu hai"], active, 25, "policy_phrase_sql")
    : Promise.resolve([]);
  const namedFacets = named.length === 1 ? normalize(question).split(/[?;]+/)
    .map(part => documentEvidenceWords(titleWords(part).replace(named[0].name, "")).trim())
    .filter(part => searchTerms(part).length >= 3).slice(0, 3) : [];
  const scopedSearch = Promise.all(namedFacets.map(facet =>
    lexicalCandidates(searchTerms(facet), [named[0].revision], 25, "named_facets_sql")));
  const semanticSearch = mode === "lexical"
    ? Promise.resolve([])
    : queryVectors
        .get(question.trim().replace(/\s+/g, " "), async () =>
          timeChatStage("search", "query_embedding", async () => (await embedTexts([question], "query"))[0]),
        )
        .then(queryVector => timeChatStage("search", "dense_index", async () =>
          (await vectors()).query({
            indexName: vectorIndex,
            queryVector,
            topK: 100,
            filter: { revisionId: { $in: active } },
          }),
        ));
  const [lexical, strictLexical, exactIdHits, exactCourseHits, titleScoped, semantic, scoped, policy] = await Promise.all([lexicalSearch, strictLexicalSearch, exactIdSearch, exactCourseSearch, titleScopedSearch, semanticSearch.catch(() => []), scopedSearch, policySearch]);
  // Cộng điểm theo thứ hạng; các bộ tìm kiếm đóng góp độc lập vào cùng một chunk.
  const scores = new Map<string, number>();
  lexical.forEach((r, i) => scores.set(r.id, 1 / (40 + i)));
  strictLexical.forEach((r, i) => scores.set(r.id, (scores.get(r.id) || 0) + 1 / (30 + i)));
  const exactIdSet = new Set(exactIdHits.map((r) => r.id));
  exactIdHits.forEach((r, i) => scores.set(r.id, (scores.get(r.id) || 0) + 1 / (10 + i)));
  for (const codeHits of exactCourseHits) {
    codeHits.forEach((r, i) => {
      exactIdSet.add(r.id);
      scores.set(r.id, (scores.get(r.id) || 0) + 0.25 / (1 + i));
    });
  }
  titleScoped.forEach((r, i) => scores.set(r.id, (scores.get(r.id) || 0) + 1 / (45 + i)));
  // Chỉ cộng điểm cho kết quả vector đạt ngưỡng tối thiểu; điểm này không phải xác suất đúng.
  semantic.forEach((r, i) => {
    if (r.score >= 0.66)
      scores.set(r.id, (scores.get(r.id) || 0) + 1 / (40 + i));
  });
  for (const shortlist of scoped)
    shortlist.forEach(({ id }, i) => scores.set(id, Math.max(scores.get(id) || 0, 1 / (70 + i))));
  const policyIds = new Set(policy.map(({ id }) => id));
  for (const id of policyIds) if (!scores.has(id)) scores.set(id, 1 / 70);
  const semanticScores = new Map(semantic.map((r) => [r.id, r.score]));
  const candidates: Evidence[] = [];
  // Ghép điểm hai cách tìm, rồi đọc lại các đoạn thuộc phiên bản đang hoạt động.
  const matchedIds = [...scores.keys()];
  const matched = matchedIds.length
    ? await timeChatStage("search", "candidate_sql", () => rows<ChunkRow>(
        `${select} AND c.id IN (${matchedIds.map(() => "?").join(",")})`,
        ...matchedIds,
      ))
    : [];
  const byId = new Map(matched.map((c) => [c.id, c]));
  const sectionHint = question.split(" — ").slice(1).join(" — ").trim();
  const article = normalize(question).match(/\b(?:dieu|article)\s+(\d+)\b/)?.[1];
  const pageMention = normalize(question).match(/\b(?:trang|page)\s+(\d{1,4})\b/);
  const requestedPage = pageMention ? Number(pageMention[1]) : 0;
  const seedRevisions = [...new Set([...named.map((s) => s.revision), ...titleMatchedIds.slice(0, 2)])];
  const namedChunks = await Promise.all(seedRevisions.map((revision) =>
    rows<ChunkRow>(
      `${select} AND c.revision_id=? ORDER BY CASE WHEN c.page<=? AND c.page_end>=? THEN 0 WHEN c.section=? OR c.section LIKE ? OR c.section LIKE ? OR c.section LIKE ? THEN 1 ELSE 2 END,c.page,c.rowid LIMIT 5`,
      revision, requestedPage, requestedPage, sectionHint, article ? `Điều ${article}.%` : "", article ? `Điều ${article}:%` : "", article ? `Điều ${article} %` : "",
    ),
  ));
  for (const chunks of namedChunks) {
    for (const [index, chunk] of chunks.entries()) {
      byId.set(chunk.id, chunk);
      if (!scores.has(chunk.id)) scores.set(chunk.id, 1 / (100 + index));
    }
  }
  // Tìm riêng dòng có mã ngành chính xác để không bỏ sót khi dòng nằm ngoài top 100.
  // Câu hỏi diễn đạt lại vẫn có thể tìm được mã nếu dữ liệu nguồn thực sự chứa mã đó.
  if (tuitionQuestion(question) && majorCodes.length) {
    const exact = await exactTuitionRows(majorCodes);
    for (const c of exact) {
      byId.set(c.id, c);
      scores.set(c.id, (scores.get(c.id) || 0) + 0.2);
    }
  }
  const today = vietnamToday();
  const bumpFiltered = (reason: string) => {
    filteredReasons[reason] = (filteredReasons[reason] ?? 0) + 1;
  };
  for (const [chunkId, score] of scores) {
    const c = byId.get(chunkId);
    if (!c) continue;
    const isExpiredHistorical = expiredNamedIds.has(c.revision_id);
    if (!usable(c, question) && !isExpiredHistorical) { bumpFiltered("unusable_validity"); continue; }
    if (!matchesEducationLevel(question, c.title)) { bumpFiltered("education_level"); mismatchedScopeTitles.add(c.title); continue; }
    if (!matchesCapstone(question, c.title, c.text)) { bumpFiltered("capstone_mismatch"); mismatchedScopeTitles.add(c.title); continue; }
    const namedSource = namedRevisions.has(c.revision_id);
    const titleBoost = titleBoostByRevision.get(c.revision_id) ?? 0;
    const namedPage = namedSource && c.page <= requestedPage && c.page_end >= requestedPage;
    const titleCohorts = questionCohorts(c.title);
    if (
      tuitionQuestion(question) &&
      cohorts.length &&
      /hoc phi/.test(normalize(c.title)) &&
      titleCohorts.length > 0 &&
      !titleCohorts.some((cohort) => cohorts.includes(cohort))
    ) {
      bumpFiltered("tuition_cohort_mismatch");
      mismatchedScopeTitles.add(c.title);
      continue;
    }
    // Tính từ trùng trên cả tiêu đề, đề mục và nội dung đoạn để câu ngắn như "bật mic Zoom" không bị loại oan,
    // đồng thời giữ lại các đoạn có độ tương đồng ngữ nghĩa cao (đặc biệt khi văn bản diễn đạt khác từ khóa câu hỏi).
    const searchable = normalizeText(`${c.title} ${c.section} ${c.search_text}`);
    const searchableTokens = new Set(searchable.match(/[a-z0-9]+/g) ?? []);
    const lexicalHits = terms.filter((t) => searchableTokens.has(t)).length;
    const minLexicalHits = titleBoost > 0 || terms.length <= 1 ? 1 : 2;
    const semanticScore = semanticScores.get(chunkId) || 0;
    const passesLexicalOrSemantic =
      lexicalHits >= minLexicalHits ||
      (semanticScore >= 0.74 && lexicalHits >= 1) ||
      semanticScore >= 0.77;
    if (!namedSource && !policyIds.has(chunkId) && !exactIdSet.has(chunkId) && !passesLexicalOrSemantic) {
      bumpFiltered("low_lexical_overlap");
      continue;
    }
    const rowCode = c.text
      .split("\n")
      .find((line) => /^\d+\s*\|/.test(line))
      ?.split("|")[2]
      ?.trim();
    if (
      tuitionQuestion(question) &&
      majorCodes.length &&
      rowCode &&
      !majorCodes.includes(rowCode.replace(/\s/g, "").toLowerCase())
    ) {
      bumpFiltered("major_code_mismatch");
      continue;
    }
    // Tăng nhẹ thứ hạng dòng có mã chính xác, nhưng không tự tạo nội dung hay học phí.
    const exactBoost =
      rowCode && majorCodes.includes(rowCode.replace(/\s/g, "").toLowerCase())
        ? 0.1
        : 0;
    const sectionBoost = c.section && scoreTitleMatch(question, c.section) > 0 ? 0.025 : 0;
    candidates.push({
      id: "",
      chunkId: c.id,
      documentId: c.document_id,
      revisionId: c.revision_id,
      title: c.title,
      version: c.version,
      page: c.page,
      pageEnd: c.page_end,
      section: c.section,
      text: c.text,
      scope: c.scope
        + (isExpiredHistorical
          ? (isMydtuGuideTitle(c.title, c.scope_key)
            ? " [Hướng dẫn myDTU bản cũ; chưa có hướng dẫn mới hơn cho thao tác này, giao diện hiện tại có thể đã thay đổi.]"
            : " [Tài liệu đã hết hạn hiệu lực theo ngày ghi nhận; chỉ dùng để tham khảo lịch sử hoặc đối chiếu.]")
          : c.effective_from && c.effective_until
            ? ""
            : " [Chưa xác minh đầy đủ thời hạn hiệu lực; không khẳng định đang có hiệu lực.]"),
      ...(c.source_url ? { url: c.source_url } : {}),
      mime: c.mime,
      namedDocument: namedSource,
      score: score + exactBoost + (!isTableExcerpt(c.text) && !namedPage ? Math.min(0.02, webRelevance(c.text, question) * 0.0008) : 0) + (namedPage ? 0.14 : namedSource ? 0.06 : titleBoost) + sectionBoost
        + (concurrentStudy && concurrentStudyHeading.test(normalize(c.section)) ? 0.08 : 0)
        + (lexicalHits >= 2 && c.mime === "application/pdf" ? 0.004 : 0)
        + (lexicalHits >= 2 && /\b(?:huong dan|quy trinh|thu tuc|cach |lam sao|nhu the nao)\b/.test(normalizeText(question))
          ? (c.mime === "application/pdf" && /\b(?:huong dan|quy trinh|so tay)\b/.test(normalizeText(c.title))
              ? 0.035
              : c.mime !== "application/pdf" && /\.pdf\b|tep dinh kem|file dinh kem/i.test(normalizeText(c.text)) && !/\b(?:buoc\s*1|dang nhap|chon muc)\b/.test(normalizeText(c.text))
                ? -0.02
                : 0)
          : 0)
        + (sourceValidityAt(validity(c), today) === "current" ? 0.006 : 0),
      ...validity(c),
    });
  }
  // Nếu người dùng nêu số điều, ưu tiên đoạn thuộc đúng điều đó trong tập đã tìm được.
  const gradeLetters = [...new Set([...normalizeText(question).matchAll(/\bdiem\s+([a-f])(?:\s*(?:,|va|&|hoac)\s*([a-f]))*\b/g)]
    .flatMap(m => [...m[0].matchAll(/\b([a-f])\b/g)].map(g => g[1])))];
  if (article) {
    const articleRegex = new RegExp(`^dieu ${article}(?:[.: ]|$)`);
    for (const candidate of candidates) {
      if (articleRegex.test(normalizeText(candidate.section))) {
        candidate.score += 0.15;
        if (gradeLetters.length) {
          const bodyNorm = normalizeText(candidate.text);
          const gradeHits = gradeLetters.filter(g => new RegExp(`(?:^|[\\s|:(/])${g}(?:[\\s|:)/]|$)`).test(bodyNorm)).length;
          candidate.score += gradeHits * 0.02;
        }
      }
    }
  }
  // Re-rank the shortlist by continuous cosine similarity. Exact table/article matches
  // keep their larger boosts; a low semantic score cannot erase lexical evidence.
  const semanticBoost = (c: Evidence) => 0.03 * Math.max(0, ((semanticScores.get(c.chunkId) ?? 0) - 0.66) / 0.34);
  // Chỉ ưu tiên bản mới trong các đoạn đã tìm thấy và đang có hiệu lực.
  // Cùng phạm vi không có nghĩa là bản mới chứa mọi nội dung của bản cũ.
  const newest = new Map<string, string>();
  if (!hasExplicitYear) for (const c of candidates) {
    if (!c.scopeKey || !c.issuedOn || sourceValidityAt(c, today) !== "current") continue;
    const old = newest.get(c.scopeKey);
    if (!old || old < c.issuedOn) newest.set(c.scopeKey, c.issuedOn);
  }
  const rankedScore = (c: Evidence) => c.score + semanticBoost(c)
    + (c.scopeKey && c.issuedOn && newest.get(c.scopeKey) === c.issuedOn && sourceValidityAt(c, today) === "current" ? 0.008 : 0);
  const sorted = candidates.sort((a, b) => rankedScore(b) - rankedScore(a));
  const facets = namedFacets.length > 1 && !requestedPage && !article && !tuitionQuestion(question)
    ? namedFacets.flatMap((facet, index) => {
        const ids = new Set(scoped[index].map(item => item.id));
        const ranked = sorted.filter(item => ids.has(item.chunkId) && !isTableExcerpt(item.text))
          .map(item => ({ item, score: webRelevance(documentEvidenceWords(item.text), facet) }))
          .filter(item => item.score >= 5)
          .sort((a, b) => b.score - a.score);
        return ranked.length ? [ranked[0].item] : [];
      })
    : [];
  // A title explicitly requested by the user should survive the global cutoff.
  // All candidates have already passed the validity and applicability checks.
  const namedAnchors = named.flatMap(({ revision }) => {
    const candidate = sorted.find(item => item.revisionId === revision);
    return candidate ? [candidate] : [];
  });
  const dedupCandidates = [...new Map([...facets, ...namedAnchors, ...sorted].map(item => [item.chunkId, item])).values()];
  const distinctCandidateRevs = new Set(dedupCandidates.map(item => item.revisionId)).size;
  const chosen: Evidence[] = [];
  if (distinctCandidateRevs >= 2 && !requestedPage && !article) {
    const revCap = distinctCandidateRevs >= 3 ? 4 : 5;
    const revCounts = new Map<string, number>();
    const chosenSet = new Set<string>();
    for (const item of dedupCandidates) {
      if (chosen.length >= 10) break;
      const count = revCounts.get(item.revisionId) ?? 0;
      if (count >= revCap) continue;
      revCounts.set(item.revisionId, count + 1);
      chosenSet.add(item.chunkId);
      chosen.push(item);
    }
    for (const item of dedupCandidates) {
      if (chosen.length >= 10) break;
      if (!chosenSet.has(item.chunkId)) chosen.push(item);
    }
  } else {
    chosen.push(...dedupCandidates.slice(0, 10));
  }
  // Bổ sung đoạn liền kề khi quy trình/điều khoản vắt qua trang, kể cả tài liệu hướng dẫn không gắn tên đề mục (section='').
  const sectionedAnchors = chosen.filter((item) => item.section && !isTableExcerpt(item.text));
  const plainGuideAnchors = chosen.filter((item) => !item.section && !isTableExcerpt(item.text)).slice(0, 2);
  const anchors = [...new Map([...sectionedAnchors, ...plainGuideAnchors].map((item) => [`${item.revisionId}::${item.pageEnd}`, item])).values()];
  const continuations = anchors.length
    ? await rows<Pick<ChunkRow, "id" | "revision_id" | "page" | "page_end" | "text">>(
        `WITH anchor_pages(revision_id, end_page) AS (
          VALUES ${anchors.map(() => "(CAST(? AS TEXT), CAST(? AS INTEGER))").join(",")}
        )
        SELECT following.id, following.revision_id, following.page, following.page_end, following.text
        FROM anchor_pages a
        JOIN revisions r ON r.id=a.revision_id AND r.status='published'
        JOIN documents d ON d.id=r.document_id AND d.deleted_at IS NULL AND d.active_revision=r.id
        JOIN chunks tail ON tail.id=(
          SELECT c.id FROM chunks c WHERE c.revision_id=r.id AND c.document_id=d.id AND c.page=a.end_page
          ORDER BY c.rowid DESC LIMIT 1
        )
        JOIN chunks following ON following.id=(
          SELECT c.id FROM chunks c WHERE c.revision_id=r.id AND c.document_id=d.id AND c.page=a.end_page + 1
          ORDER BY c.rowid LIMIT 1
        )
        WHERE (tail.section<>'' AND following.section=tail.section)
           OR (tail.section='' AND following.section='' AND length(tail.text)>=120)`,
        ...anchors.flatMap((item) => [item.revisionId, item.pageEnd]),
      )
    : [];
  for (const anchor of anchors) {
    const continuation = continuations.find(
      (item) => item.revision_id === anchor.revisionId && item.page === anchor.pageEnd + 1,
    );
    if (
      continuation &&
      !chosen.some(
        (c) =>
          c.revisionId === continuation.revision_id &&
          c.page === continuation.page,
      )
    )
      chosen.push({
        ...anchor,
        chunkId: continuation.id,
        page: continuation.page,
        pageEnd: continuation.page_end,
        text: continuation.text,
      });
  }
  const articleByAnchor = (item: Evidence) => article || (concurrentStudy && concurrentStudyHeading.test(normalize(item.section))
    ? normalize(item.section).match(/^dieu (\d+)\./)?.[1] : undefined);
  const needsScopeContext = Boolean(article) && /\b(?:pham vi|ap dung|doi tuong|hieu luc)\b/.test(normalizeText(question));
  const scopeAnchor = needsScopeContext
    ? chosen.find((item) => articleByAnchor(item) === article) ?? chosen[0]
    : undefined;
  if (scopeAnchor) {
    const scopeRows = await timeChatStage("search", "article_scope_sql", () => rows<ChunkRow>(
      `${select} AND c.revision_id=?
       AND (c.page<=2 OR c.search_text LIKE '%pham vi dieu chinh%' OR c.search_text LIKE '%doi tuong ap dung%' OR c.search_text LIKE '%hieu luc thi hanh%' OR c.search_text LIKE '%khoa tuyen sinh%')
       ORDER BY CASE WHEN c.page<=2 THEN 0 ELSE 1 END,c.page,c.rowid LIMIT 4`,
      scopeAnchor.revisionId,
    ));
    const scopeItems: Evidence[] = [];
    for (const c of scopeRows) {
      if (chosen.some((item) => item.chunkId === c.id || (item.revisionId === c.revision_id && item.page === c.page))) continue;
      scopeItems.push({
        id: "",
        chunkId: c.id,
        documentId: c.document_id,
        revisionId: c.revision_id,
        title: c.title,
        version: c.version,
        page: c.page,
        pageEnd: c.page_end,
        section: c.section,
        text: c.text,
        scope: scopeAnchor.scope,
        ...(c.source_url ? { url: c.source_url } : {}),
        mime: c.mime,
        namedDocument: scopeAnchor.namedDocument,
        score: Math.max(0.01, scopeAnchor.score - 0.005),
        ...validity(c),
      });
    }
    if (scopeItems.length) {
      const insertAt = Math.min(3, chosen.filter((item) => item.revisionId === scopeAnchor.revisionId).length || 1);
      chosen.splice(insertAt, 0, ...scopeItems.slice(0, 2));
      if (chosen.length > 12) chosen.length = 12;
    }
  }
  const parents = await timeChatStage("search", "parent_pages_sql", () => documentPages(
    chosen.filter(item => !isTableExcerpt(item.text)).map(item => ({
      revisionId: item.revisionId, first: articleByAnchor(item) ? Math.max(1, item.page - 1) : item.page,
      last: articleByAnchor(item) ? item.pageEnd + 3 : item.pageEnd,
    })),
  ));
  const fetchedMap = collectFetchedPages(chosen);
  for (const [revId, revPages] of parents) {
    const title = chosen.find((item) => item.revisionId === revId)?.title ?? "";
    collectFetchedPages(revPages.map((p) => ({ title, revisionId: revId, page: p.page, pageEnd: p.page })), fetchedMap);
  }
  const top = chosen[0];
  const isTuitionPolicyOrNotice = /\b(?:nop|dong|chuyen khoan|so tai khoan|mien giam|hoan tra|hoa don|quyet dinh \d+|thong bao)\b/.test(normalizeText(question));
  const isComparisonQuestion = /\b(?:khac|so sanh|phan biet|khac nhau|khac biet|versus|compare|difference|different)\b/.test(normalizeText(question));
  const distinctChosenRevisions = new Set(chosen.map((item) => item.revisionId)).size;
  const isFormSpecificQuestion = /\b(?:mau don|bieu mau|don de nghi|don xin|chu ky|truong thong tin|dien (?:thong tin|don))\b/.test(normalizeText(question))
    && !/\b(?:3197|thong tu 56|quy che dao tao|quy dinh \d+)\b/.test(normalizeText(question));
  const isFormDocTitle = (title: string) => /\b(?:mau don|bieu mau|don de nghi|don xin)\b/.test(normalizeText(title));
  const questionCoreTerms = searchTerms(question).filter((t) => t.length >= 2 && !/^(?:mau|don|bieu|can|nhung|thong|tin|va|chu|ky|gi|cua|dtu|sinh|vien|lam|thu|tuc)$/.test(t));
  const titleCoreOverlap = (title: string) => {
    const tNorm = normalizeText(title);
    return questionCoreTerms.reduce((sum, term) => sum + (tNorm.includes(term) ? 1 : 0), 0);
  };
  const matchingFormAnchor = isFormSpecificQuestion
    ? chosen
        .filter((item) => isFormDocTitle(item.title))
        .sort((a, b) => titleCoreOverlap(b.title) - titleCoreOverlap(a.title) || b.score - a.score)[0]
    : undefined;
  if (matchingFormAnchor) {
    const matchingForms = chosen
      .filter((item) => isFormDocTitle(item.title))
      .sort((a, b) => titleCoreOverlap(b.title) - titleCoreOverlap(a.title) || b.score - a.score);
    const nonForms = chosen.filter((item) => !isFormDocTitle(item.title));
    chosen.splice(0, chosen.length, ...matchingForms, ...nonForms);
  }
  const dominantAnchor = !(tuitionQuestion(question) && !isTuitionPolicyOrNotice) && !requestedPage && !article && namedFacets.length <= 1 && !exactCourseCodes.length && !(isComparisonQuestion && distinctChosenRevisions >= 2)
    ? matchingFormAnchor
      ?? chosen.find((item) => namedRevisions.has(item.revisionId))
      ?? (top && (titleBoostByRevision.get(top.revisionId) ?? 0) >= 0.045 ? top : undefined)
    : undefined;
  const dominantRevision = dominantAnchor && (
    Boolean(matchingFormAnchor)
    || namedRevisions.has(dominantAnchor.revisionId)
    || (titleBoostByRevision.get(dominantAnchor.revisionId) ?? 0) >= 0.06
    || sorted.slice(0, 5).filter((item) => item.revisionId === dominantAnchor.revisionId).length >= 2
  )
    ? dominantAnchor.revisionId
    : undefined;
  if (dominantRevision && dominantAnchor) {
    const docChunks = await timeChatStage("search", "dominant_doc_chunks", () => rows<ChunkRow>(
      `${select} AND c.revision_id=? ORDER BY c.page, c.rowid LIMIT 250`,
      dominantRevision,
    ));
    collectFetchedPages(
      docChunks.map((c) => ({ title: c.title, revisionId: c.revision_id, page: c.page, pageEnd: c.page_end })),
      fetchedMap,
    );
    const titleNorm = normalizeText(dominantAnchor.title);
    const bodyOnlyTerms = directTerms.filter((t) => !titleNorm.includes(t) && t.length >= 3);
    const narrowRowMatches = bodyOnlyTerms.length && isTableExcerpt(dominantAnchor.text)
      ? docChunks.filter((chunk) => {
          const textNorm = normalizeText(chunk.text);
          return bodyOnlyTerms.every((t) => textNorm.includes(t));
        }).length
      : 0;
    const isNarrowRowLookup = narrowRowMatches > 0 && narrowRowMatches <= 4;
    // Không chạy lấy mẫu toàn văn khi tài liệu lớn bị cắt bởi LIMIT 250 (VD: QĐ 4508 có 1.442 đoạn, TT 56 có 372 đoạn),
    // nhưng vẫn gom đủ các đoạn cho biểu mẫu/thông báo ngắn (3–11 đoạn, VD: Mẫu 7.1) để không mất khối chữ ký cuối trang.
    if (docChunks.length >= 3 && docChunks.length < 250 && !isNarrowRowLookup) {
      const toEvidence = (c: ChunkRow, text = c.text, pageEnd = c.page_end, scoreOffset = 0): Evidence => ({
        id: "",
        chunkId: c.id,
        documentId: c.document_id,
        revisionId: c.revision_id,
        title: c.title,
        version: c.version,
        page: c.page,
        pageEnd,
        section: c.section,
        text,
        scope: dominantAnchor.scope,
        ...(c.source_url ? { url: c.source_url } : {}),
        mime: c.mime,
        namedDocument: dominantAnchor.namedDocument,
        score: Math.max(0.01, dominantAnchor.score - scoreOffset),
        ...validity(c),
      });
      // Group consecutive short table/list rows within the same page & section so 50-65 chunk
      // schedules/calendars fit cleanly inside grounding budgets without truncating later terms.
      const groups: { lead: ChunkRow; pageEnd: number; text: string }[] = [];
      for (const chunk of docChunks) {
        const last = groups.at(-1);
        const canMerge = last
          && last.lead.page === chunk.page
          && normalizeText(last.lead.section) === normalizeText(chunk.section)
          && (isTableExcerpt(chunk.text) || chunk.text.length < 320)
          && last.text.length < 1100
          && last.text.length + chunk.text.length + 2 <= 1600;
        if (canMerge) {
          const mergedLines = [...new Set([...last.text.split(/\r?\n/), ...chunk.text.split(/\r?\n/)])].join("\n");
          if (mergedLines.length <= 1600) {
            last.text = mergedLines;
            last.pageEnd = Math.max(last.pageEnd, chunk.page_end);
            continue;
          }
        }
        groups.push({ lead: chunk, pageEnd: chunk.page_end, text: chunk.text });
      }
      const titleStop = new Set(["cua", "tai", "theo", "nam", "cac", "nhung", "cho", "sinh", "vien", "dai", "hoc", "duy", "tan", "dtu", "truong", "quy", "dinh", "thong", "bao", "huong", "dan", "thu", "tuc", "dieu", "kien", "mau", "don", "la", "gi", "nao", "nhu", "the", "sao", "can", "dung", "nop", "va", "hay", "hoac", "voi", "ve"]);
      const nonTitleTerms = [...new Set(searchTerms(query).filter((t) => t.length >= 2 && !titleNorm.includes(t) && !titleStop.has(t)))];
      const queryNorm = normalizeText(query);
      const priorityHeadings = [
        "nghi hoc tam thoi",
        "bao luu ket qua",
        "bao luu",
        "canh bao ket qua hoc tap",
        "buoc thoi hoc",
        "xu ly ket qua hoc tap",
        "xep loai tot nghiep",
        "xem xet lai bai thi",
        "hoan thi",
        "chuyen nganh",
        "chuyen chuong trinh",
        "chuyen truong",
        "chuyen co so",
        "don chuyen nganh",
        "don chuyen truong",
        "hoc cung luc hai chuong trinh",
        "lam bai tap tu luan",
        "bai tap tu luan",
        "thu muc drop box",
        "drop box",
        "nop bai tap",
        "assignments",
        "assignment",
        "gui bai",
        "dinh kem tep",
        "hoc lai",
        "hoc cai thien",
        "cai thien diem",
        "lan hoc sau cung",
        "diem ren luyen",
        "ket qua ren luyen",
        "xep loai ren luyen",
        "mien khao sat",
        "chuan dau ra",
        "khai bao ngoai tru",
        "ngoai tru",
        "dang ky hoc phan",
      ].filter((phrase) => queryNorm.includes(phrase));
      const groupRelevance = groups.map((g) => {
        const base = webRelevance(g.text + " " + g.lead.section, query);
        if (!nonTitleTerms.length) return base;
        const textNorm = normalizeText(g.text);
        const secNorm = normalizeText(g.lead.section);
        let bodyHits = 0;
        let secHits = 0;
        for (const term of nonTitleTerms) {
          if (textNorm.includes(term)) bodyHits++;
          if (secNorm.includes(term)) secHits++;
        }
        const phraseHeadingBonus = priorityHeadings.some((p) => secNorm.includes(p))
          ? 2.2
          : priorityHeadings.some((p) => textNorm.includes(p))
            ? 1.4
            : 0;
        const articleHeadingBonus = bodyHits > 0 && /(?:^|\n)\s*(?:dieu|chuong)\s+\d+/i.test(textNorm) ? 0.25 : 0;
        return base + (bodyHits / nonTitleTerms.length) * 0.9 + (secHits / nonTitleTerms.length) * 0.7 + articleHeadingBonus + phraseHeadingBonus;
      });
      const topRelevantIndexes = groupRelevance
        .map((rel, idx) => ({ rel, idx }))
        .filter((item) => item.rel > 0)
        .sort((a, b) => b.rel - a.rel || a.idx - b.idx)
        .slice(0, 5)
        .map((item) => item.idx);
      const relevantNeighborhood = new Set<number>(topRelevantIndexes);
      const pickedIndexes = new Set<number>(topRelevantIndexes);
      // Nếu đã chọn một trang trọng tâm của quy chế, kéo thêm trang kế cận để không đứt điều khoản nối trang (VD: trang 29–30–31 hoặc Điều 7 nhiệm vụ CVHT).
      for (const idx of [...topRelevantIndexes]) {
        const p = groups[idx]?.lead.page;
        if (typeof p === "number") {
          const nextIdx = groups.findIndex((g, j) => j > idx && g.lead.page === p + 1);
          if (nextIdx >= 0 && pickedIndexes.size < 8) {
            pickedIndexes.add(nextIdx);
            relevantNeighborhood.add(nextIdx);
          }
          const prevIdx = p > 1 ? groups.findIndex((g, j) => j < idx && g.lead.page === p - 1) : -1;
          if (prevIdx >= 0 && pickedIndexes.size < 9 && nonTitleTerms.length > 0) {
            pickedIndexes.add(prevIdx);
            relevantNeighborhood.add(prevIdx);
          }
        }
      }
      if (groups.length <= 12) {
        groups.forEach((_, idx) => pickedIndexes.add(idx));
      } else {
        pickedIndexes.add(0);
        pickedIndexes.add(groups.length - 1);
        const seenPages = new Set<number>([groups[0].lead.page, groups[groups.length - 1].lead.page]);
        const pageFirstGroup = new Map<number, number>();
        groups.forEach((g, idx) => {
          if (!pageFirstGroup.has(g.lead.page)) pageFirstGroup.set(g.lead.page, idx);
        });
        if (pageFirstGroup.size > 1) {
          const pagesList = [...pageFirstGroup.keys()].sort((a, b) => a - b);
          const remainingPageSlots = Math.max(0, 10 - pickedIndexes.size);
          if (pagesList.length <= 10 || remainingPageSlots <= 1) {
            for (const p of pagesList) {
              if (pickedIndexes.size >= 10) break;
              if (!seenPages.has(p)) {
                seenPages.add(p);
                pickedIndexes.add(pageFirstGroup.get(p)!);
              }
            }
          } else {
            // Lấy mẫu đều toàn bộ số trang thay vì chỉ gom các trang mở đầu 1..4 làm sót các chương giữa (VD: trang 6–9).
            for (let slot = 0; slot < remainingPageSlots && pickedIndexes.size < 10; slot++) {
              const pageIdx = Math.round(((slot + 1) * (pagesList.length - 1)) / (remainingPageSlots + 1));
              const p = pagesList[pageIdx];
              if (p !== undefined && !seenPages.has(p)) {
                seenPages.add(p);
                pickedIndexes.add(pageFirstGroup.get(p)!);
              }
            }
          }
        }
        const seenSections = new Set<string>();
        for (let i = 0; i < groups.length && pickedIndexes.size < 10; i++) {
          const sec = normalizeText(groups[i].lead.section).trim();
          if (sec && !seenSections.has(sec)) {
            seenSections.add(sec);
            pickedIndexes.add(i);
          }
        }
        const targetCount = 12;
        for (let slot = 0; slot < targetCount && pickedIndexes.size < targetCount; slot++) {
          const ideal = Math.round((slot * (groups.length - 1)) / (targetCount - 1));
          const windowStart = Math.max(0, ideal - 1);
          const windowEnd = Math.min(groups.length - 1, ideal + 1);
          let bestIdx = ideal;
          let bestScore = -1;
          for (let j = windowStart; j <= windowEnd; j++) {
            if (pickedIndexes.has(j)) continue;
            const rel = groupRelevance[j];
            if (rel > bestScore) { bestScore = rel; bestIdx = j; }
          }
          pickedIndexes.add(bestIdx);
        }
      }
      const orderedPicked = [...pickedIndexes].sort((a, b) => a - b);
      // Khi câu hỏi nhắm vào một điều khoản/mục cụ thể bên trong quy chế (nonTitleTerms > 0), ưu tiên các đoạn khớp mạnh + trang kế cận lên đầu trước các trang mở đầu 1..3.
      const relevantSet = new Set(topRelevantIndexes);
      const skeletonOrder = nonTitleTerms.length > 0
        ? [
            ...orderedPicked.filter((idx) => relevantNeighborhood.has(idx)),
            ...orderedPicked.filter((idx) => !relevantNeighborhood.has(idx)),
          ]
        : orderedPicked.length > 6
          ? [
              ...orderedPicked.filter((idx, i) => relevantSet.has(idx) || i % 2 === 0),
              ...orderedPicked.filter((idx, i) => !relevantSet.has(idx) && i % 2 === 1),
            ]
          : orderedPicked;
      const sampled = skeletonOrder.map((idx, rank) =>
        toEvidence(groups[idx].lead, groups[idx].text, groups[idx].pageEnd, rank * 0.0001));
      const directDominant = withPageContext(
        chosen.filter((item) => item.revisionId === dominantRevision).slice(0, 4),
        parents,
        articleByAnchor,
      );
      const others = withPageContext(
        chosen.filter((item) => item.revisionId !== dominantRevision).slice(0, 6),
        parents,
        articleByAnchor,
      );
      // Khi tài liệu chính là quy chế Bộ/tổng quát hoặc người dùng hỏi mẫu đơn/cảnh báo học vụ, đưa biểu mẫu & thông báo chuyên biệt của DTU lên đầu cửa sổ chính để không bị cắt mất ngân sách ký tự.
      const dominantIsBroadRegulation = /\b(?:thong tu|bo giao duc|quy che dao tao trinh do dai hoc|quy dinh 3197)\b/.test(titleNorm);
      const wantsFormOrInternal = /\b(?:mau don|don de nghi|don xin|bieu mau|chuyen nganh|chuyen truong|bao luu|nghi hoc tam thoi|phuc khao|xem lai bai thi|cham lai|hoan thi|thi ghep|thu tuc|canh bao|buoc thoi hoc|xu ly ket qua|ngoai tru|khai bao|cong tac sinh vien|bhyt|bao hiem y te)\b/.test(normalizeText(question))
        || dominantIsBroadRegulation;
      const isSpecificFormOrNoticeTitle = (title: string) =>
        /\b(?:mau don|don de nghi|don xin|bieu mau|quyet dinh 300|xu ly ket qua hoc tap|canh bao|buoc thoi hoc|bao luu|chuyen nganh|chuyen truong|xem xet lai bai thi|phuc khao|bao hiem y te|bhyt|ngoai tru|khai bao)\b/.test(normalizeText(title));
      const priorityCandidates = wantsFormOrInternal
        ? others
            .filter((c) => /\b(?:quy dinh 3197|quyet dinh 300|thong tu 56|quy dinh cong tac sinh vien|bao hiem y te|bhyt|xu ly ket qua hoc tap|canh bao|buoc thoi hoc|mau don|don de nghi|don xin|bao luu|nghi hoc tam thoi|chuyen nganh|chuyen truong|xem xet lai bai thi|phuc khao|khao thi)\b/.test(normalizeText(c.title)))
            .sort((a, b) =>
              Number(isSpecificFormOrNoticeTitle(b.title)) - Number(isSpecificFormOrNoticeTitle(a.title))
              || titleCoreOverlap(b.title) - titleCoreOverlap(a.title)
              || b.score - a.score,
            )
        : [];
      const priorityOthers: Evidence[] = [];
      const seenPriorityRevs = new Set<string>();
      for (const item of priorityCandidates) {
        if (!seenPriorityRevs.has(item.revisionId) && priorityOthers.length < 4) {
          seenPriorityRevs.add(item.revisionId);
          priorityOthers.push(item);
        }
      }
      for (const item of priorityCandidates) {
        if (!priorityOthers.includes(item) && priorityOthers.length < 4) priorityOthers.push(item);
      }
      const priorityOtherKeys = new Set(priorityOthers.map((c) => `${c.revisionId}:${c.page}:${c.section}`));
      const remainingOthers = others.filter((c) => !priorityOtherKeys.has(`${c.revisionId}:${c.page}:${c.section}`));
      if (nonTitleTerms.length > 0) {
        const primarySampled = sampled.slice(0, 5);
        const restSampled = sampled.slice(5);
        const frontOrder = dominantIsBroadRegulation && priorityOthers.length
          ? [...priorityOthers, ...primarySampled]
          : [...primarySampled.slice(0, 2), ...priorityOthers, ...primarySampled.slice(2)];
        const seenPrimary = new Set(frontOrder.map((c) => `${c.revisionId}:${c.page}:${c.section}`));
        const dedupDirect = directDominant.filter((c) => !seenPrimary.has(`${c.revisionId}:${c.page}:${c.section}`));
        const seenAll = new Set([...seenPrimary, ...dedupDirect.map((c) => `${c.revisionId}:${c.page}:${c.section}`)]);
        const dedupRest = restSampled.filter((c) => !seenAll.has(`${c.revisionId}:${c.page}:${c.section}`));
        const finalResults = [...frontOrder, ...dedupDirect, ...dedupRest, ...remainingOthers].map((c, i) => ({ ...c, id: `S${i + 1}` }));
        collectFetchedPages(finalResults, fetchedMap);
        const scopes = [...new Set([...mismatchedScopeTitles, ...finalResults.filter((item) => !matchesExplicitDocumentScope(question, item.title)).map((item) => item.title)])].slice(0, 10);
        return { results: finalResults, fetchedPages: serializeFetchedPages(fetchedMap), availableScopes: scopes };
      }
      const seenSampleKeys = new Set(directDominant.map((c) => `${c.revisionId}:${c.page}:${c.section}`));
      const dedupSampled = sampled.filter((c) => !seenSampleKeys.has(`${c.revisionId}:${c.page}:${c.section}`));
      const finalResults = dominantIsBroadRegulation && priorityOthers.length
        ? [...priorityOthers, ...directDominant, ...dedupSampled, ...remainingOthers].map((c, i) => ({ ...c, id: `S${i + 1}` }))
        : [...directDominant, ...priorityOthers, ...dedupSampled, ...remainingOthers].map((c, i) => ({ ...c, id: `S${i + 1}` }));
      collectFetchedPages(finalResults, fetchedMap);
      const scopes = [...new Set([...mismatchedScopeTitles, ...finalResults.filter((item) => !matchesExplicitDocumentScope(question, item.title)).map((item) => item.title)])].slice(0, 10);
      return { results: finalResults, fetchedPages: serializeFetchedPages(fetchedMap), availableScopes: scopes };
    }
  }
  const joinedTable = top && isTableExcerpt(top.text) && (!tuitionQuestion(question) || isTuitionPolicyOrNotice) && !requestedPage
    ? withAdjacentTableRows(top, (await timeChatStage("search", "adjacent_table_rows", () => rows<
        { id: string; revision_id: string; page: number; page_end: number; section: string; text: string }
      >(
        `SELECT c.id,c.revision_id,c.page,c.page_end,c.section,c.text
         FROM chunks c JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
         JOIN revisions r ON r.id=c.revision_id AND r.status='published'
         WHERE c.revision_id=? AND d.deleted_at IS NULL AND c.page BETWEEN ? AND ?
         ORDER BY c.page,c.rowid LIMIT 160`, top.revisionId, Math.max(1, top.page - 1), top.pageEnd + 2,
      ))).map(c => ({ ...c, chunkId: c.id, revisionId: c.revision_id, pageEnd: c.page_end })), { allowSectionTransitions: true, maxPageSpan: 4, maxChars: 14000 })
    : [];
  const evidence = withPageContext(chosen, parents, articleByAnchor);
  const finalResults = [...joinedTable, ...evidence.filter(c => !joinedTable.some(joined =>
    c.revisionId === joined.revisionId && c.page === joined.page && isTableExcerpt(c.text)
    && (joined.page > 1 || normalizeText(c.section) === normalizeText(joined.section) || joined.text.includes(c.text.slice(0, 80)))))].map((c, i) => ({
    ...c,
    id: `S${i + 1}`,
  }));
  collectFetchedPages(joinedTable, fetchedMap);
  collectFetchedPages(finalResults, fetchedMap);
  const scopes = [...new Set([...mismatchedScopeTitles, ...finalResults.filter((item) => !matchesExplicitDocumentScope(question, item.title)).map((item) => item.title)])].slice(0, 10);
  return { results: finalResults, fetchedPages: serializeFetchedPages(fetchedMap), availableScopes: scopes };
  });
  recordRetrievalDiagnostics({
    queryCount: 1,
    matchedPublished: results.slice(0, 6).map((item) => ({
      title: item.title,
      page: item.page,
      ...(item.pageEnd !== item.page ? { pageEnd: item.pageEnd } : {}),
      ...(item.section ? { section: item.section } : {}),
      score: Math.round(item.score * 10000) / 10000,
      ...(item.namedDocument ? { named: true } : {}),
    })),
    fetchedPages,
    filteredReasons,
    unpublishedMatches,
    ...(availableScopes.length ? { availableScopes } : {}),
  });
  return results;
}
