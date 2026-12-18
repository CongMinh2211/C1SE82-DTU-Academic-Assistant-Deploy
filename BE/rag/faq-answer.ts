// Mục đích file: Tìm FAQ đã duyệt trùng câu hỏi hoặc diễn đạt tương đương và trả lời trực tiếp khi nguồn tham chiếu còn hoạt động.
import { expandAcademicShorthand } from "./academic-shorthand";
import { asksForWebEvidence } from "./context";
import { currentlyUsable, usableForQuestion } from "./source-validity";
import { rows } from "../db";
import { normalize } from "./parser";
import type { Answer } from "./answer";
import type { Evidence } from "./retrieve";
import { timeChatStage } from "./chat-timing";

export type ApprovedFaq = {
  aliases?: string[];
  id?: string;
  topic?: string;
  updated_at?: string;
  question: string;
  answer: string;
  chunk_id: string;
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
  issued_on?: string | null; effective_from?: string | null; effective_until?: string | null; scope_key?: string | null;
};

export type FaqIntentKind =
  | "where"
  | "when"
  | "fee"
  | "how"
  | "condition"
  | "yes_no"
  | "what"
  | "contact"
  | "general";

const SEMESTER_RE =
  /\b(?:hoc\s*ky|hk|(?<!\bdang\s+|\bchu\s+)k[yi])\s*[-.:]?\s*(i{1,3}|[123])\b(?!\s*(?:mon|lop|tin|hoc\s*phan)\b)/g;

function normalizeSemesters(text: string) {
  return text.replace(
    SEMESTER_RE,
    (_, term: string) => "hk" + ({ i: "1", ii: "2", iii: "3" }[term] ?? term),
  );
}

function cohortsOf(value: string) {
  return [
    ...new Set(
      [...normalize(value).matchAll(/\bk\s*(\d{2})\b|\bkhoa\s*(\d{2})\b/g)].map(
        (m) => m[1] || m[2],
      ),
    ),
  ];
}

function semestersOf(value: string) {
  const normalized = normalizeSemesters(faqQuestionKey(value));
  return [...new Set([...normalized.matchAll(/\bhk([123])\b/g)].map((m) => m[1]))];
}

function academicYearsOf(value: string) {
  return [
    ...new Set(
      [...normalize(value).matchAll(/\b(20\d{2})\s*[-–/]\s*(20\d{2})\b/g)].map(
        (m) => `${m[1]}-${m[2]}`,
      ),
    ),
  ];
}

function programsOf(value: string) {
  const text = normalize(value);
  const programs = new Set(
    [...text.matchAll(/\b(cmu|psu|pnu|csu|vjj|troy|keuka|bachelor)\b/g)].map((m) => m[1]),
  );
  if (/\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(text))
    programs.add("prog_standard");
  if (/\b(?:chuong trinh|he)\s+(?:tien tien|quoc te)\b/.test(text))
    programs.add("prog_intl");
  return [...programs];
}

function graduationRoundsOf(value: string) {
  const key = normalize(value);
  if (!/\btot nghiep\b/.test(key)) return [];
  return [
    ...new Set(
      [
        ...key.matchAll(
          /\b(?:dot|thang)\s*(?:thang\s*)?(0?[1-9]|1[0-2])(?:\s*[/.-]\s*|\s+(?:nam\s+)?)(20\d{2})\b/g,
        ),
      ].map(([, month, year]) => `${Number(month)}/${year}`),
    ),
  ];
}

function disjointNonEmpty(a: string[], b: string[]) {
  return a.length > 0 && b.length > 0 && !a.some((item) => b.includes(item));
}

// Chỉ ghép câu hỏi trùng sau khi chuẩn hóa dấu câu; không đoán ý cho FAQ khác.
export function faqQuestionKey(value: string) {
  // Bỏ dấu và chuyển chữ thường, sau đó thay dấu câu bằng khoảng trắng để so khớp ổn định.
  return normalize(value)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalFaqPhrase(value: string) {
  const expanded = expandAcademicShorthand(value);
  let text = faqQuestionKey(expanded);
  if (!text) return "";

  text = normalizeSemesters(text)
    .replace(/\bk\s+(\d{2})\b/g, "k$1")
    .replace(/\bkhoa\s+(\d{2})\b/g, "k$1")
    .replace(/\bdkhp\b/g, "dang ky hoc phan")
    .replace(/\b(dong|nop|tien|muc|thu)\s+hp\b/g, "$1 hoc phi")
    .replace(/\b(huy|rut|bo|mon)\s+hp\b/g, "$1 hoc phan")
    .replace(/\bdk\s+(?=(?:mon|tin chi|tc|hoc phan|thi|bao ve|khoa luan|datn|kltn)\b)/g, "dang ky ")
    .replace(/\bdk\s+(?=xet\b)/g, "dieu kien ")
    .replace(/\bkltn\b/g, "khoa luan tot nghiep")
    .replace(/\bdatn\b/g, "do an tot nghiep")
    .replace(/\b(\d+)\s*tc\b/g, "$1 tin chi")
    .replace(/\b(so|du|thieu|dang ky|toi da|toi thieu)\s+tc\b/g, "$1 tin chi")
    .replace(/\bsv\b/g, "sinh vien")
    .replace(/\bgv\b/g, "giang vien")
    .replace(/\bctdt\b/g, "chuong trinh dao tao")
    .replace(/\bcdr\b/g, "chuan dau ra")
    .replace(/\btkb\b/g, "thoi khoa bieu")
    .replace(/\bbhyt\b/g, "bao hiem y te")
    .replace(/\bktx\b/g, "ky tuc xa")
    .replace(/\bdrl\b/g, "diem ren luyen")
    .replace(/\bhbkkht\b/g, "hoc bong khuyen khich hoc tap")
    .replace(/\bkthp\b/g, "ket thuc hoc phan")
    .replace(/\bpk\b/g, "phuc khao")
    .replace(/\bcntt\b/g, "cong nghe thong tin")
    .replace(/\bcnpm\b/g, "cong nghe phan mem")
    .replace(/\bktpm\b/g, "ky thuat phan mem")
    .replace(/\bhtttql\b/g, "he thong thong tin quan ly")
    .replace(/\bqtkd\b/g, "quan tri kinh doanh")
    .replace(/\battt\b/g, "an toan thong tin")
    .replace(/\bkhmt\b/g, "khoa hoc may tinh")
    .replace(/\btcnh\b/g, "tai chinh ngan hang")
    .replace(/\bntn\b/g, "nhu the nao")
    .replace(/\bbn\b/g, "bao nhieu")
    .replace(/\bko\b/g, "khong")
    .replace(/\bdc\b/g, "duoc")
    .replace(/\bduoc\s+k\b/g, "duoc khong")
    .replace(/\bvs\b/g, "voi")
    .replace(/\bdang ki\b/g, "dang ky")
    .replace(/\bdong hoc phi\b/g, "nop hoc phi")
    .replace(/\b(?:o )?cho nao\b|\btai dau\b|\bvao dau\b/g, "o dau")
    .replace(/\bbao gio\b|\bluc nao\b/g, "khi nao")
    .replace(/\blam sao\b|\bthi sao\b|(?<!nhu )\bthe nao\b/g, "nhu the nao");

  let prev = "";
  while (prev !== text) {
    prev = text;
    text = text
      .replace(/^(?:ad|admin|ban|thay co|anh chi)\s+oi\s+/g, "")
      .replace(
        /^(?:cho\s+(?:em|minh|toi)\s+hoi(?:\s+chut)?|cho\s+hoi(?:\s+chut)?|(?:em|minh|toi)\s+(?:muon|xin|can)\s+hoi(?:\s+ve)?|xin\s+hoi(?:\s+ve)?|vui\s+long\s+cho\s+biet|cho\s+(?:em|minh|toi)\s+biet)\s+/g,
        "",
      )
      .replace(
        /\s+(?:a|nhe|nha|nhi|voi|vay|ak|di|giup\s+(?:em|minh|toi)|cam\s+on|thanks|thank\s+you)$/g,
        "",
      )
      .replace(/\s+/g, " ")
      .trim();
  }
  return text;
}

export function faqIntentKind(value: string): FaqIntentKind {
  const phrase = canonicalFaqPhrase(value);
  if (!phrase) return "general";
  if (/\b(?:email|so dien thoai|sdt|hotline|lien he)\b/.test(phrase)) return "contact";
  if (/\b(?:o dau|tren trang nao|cong nao|kenh nao|phong nao|muc nao|noi nao|link nao|duong dan)\b/.test(phrase))
    return "where";
  if (
    /\b(?:khi nao|ngay nao|thoi gian nao|moc thoi gian|thoi han|han chot|han nop|han dang ky|den ngay nao|tu ngay nao)\b/.test(
      phrase,
    ) ||
    /\b(?:moc|han)\b.*\b(?:la khi nao|khi nao)\b/.test(phrase)
  )
    return "when";
  if (
    /\b(?:bao nhieu tien|muc hoc phi|gia (?:mot|1) tin chi|don gia|le phi|tien hoc phi|hoc phi .* bao nhieu|bao nhieu .* hoc phi|phi .* bao nhieu)\b/.test(
      phrase,
    )
  )
    return "fee";
  if (/\b(?:dieu kien|tieu chuan|yeu cau|can gi|can nhung gi|can chuan bi|ho so gom|giay to gi)\b/.test(phrase))
    return "condition";
  if (
    /\b(?:co duoc|duoc khong|co phai|phai khong|dung khong|co bi|bi khong|co can|can khong|co tinh|tinh khong|co anh huong|co mien|duoc mien|co hoan|co bao luu|duoc bao luu)\b/.test(
      phrase,
    ) ||
    /^(?:co|duoc)\b.*\bkhong$/.test(phrase)
  )
    return "yes_no";
  if (/\b(?:nhu the nao|the nao|cach nao|cach thuc|cach|quy trinh|thu tuc|cac buoc|huong dan)\b/.test(phrase))
    return "how";
  if (/\b(?:la gi|gom nhung gi|gom gi|bao gom|bao nhieu|gi|nao)\b/.test(phrase)) return "what";
  return "general";
}

export function faqScopeKey(value: string) {
  const scope = normalizeSemesters(faqQuestionKey(value))
    .replace(/\bk\s+(\d{2})\b/g, "k$1")
    .replace(/\bkhoa\s+(\d{2})\b/g, "k$1");
  const ignoredCoursePrefixes = new Set([
    "qd",
    "tb",
    "nd",
    "tt",
    "cv",
    "nam",
    "so",
    "trang",
    "muc",
    "dieu",
    "khoan",
    "dot",
    "thang",
    "ngay",
    "luot",
  ]);
  const courseCodes = [
    ...scope.matchAll(/\b(?:cmu\s+)?([a-z]{2,4})\s*-?\s*(\d{3})\b/g),
  ]
    .filter((m) => !ignoredCoursePrefixes.has(m[1]))
    .map((m) => `${m[1]}-${m[2]}`);
  const progTokens: string[] = [];
  if (/\b(?:he chuan|chuong trinh chuan|dai tra|chuong trinh thuong)\b/.test(scope))
    progTokens.push("prog_standard");
  if (/\b(?:chuong trinh|he)\s+(?:tien tien|quoc te)\b/.test(scope))
    progTokens.push("prog_intl");
  const tokens = [
    ...new Set([
      ...(scope.match(/\b(?:k\d{2}|hk[123]|\d+|cmu|psu|pnu|csu|vjj|troy|keuka|bachelor)\b/g) ?? []),
      ...courseCodes,
      ...progTokens,
    ]),
  ].sort();
  if (/\bbao ve\b/.test(scope)) tokens.push("defense");
  if (/\bcong nhan tot nghiep\b/.test(scope)) tokens.push("recognition");
  return tokens.join(" ");
}

export function compatibleFaqSourceScope(
  item: Pick<ApprovedFaq, "question" | "title" | "scope">,
  question: string,
) {
  const sourceText = `${item.title || ""} ${item.scope || ""}`.trim();
  for (const target of [item.question, sourceText]) {
    if (!target) continue;
    if (disjointNonEmpty(cohortsOf(question), cohortsOf(target))) return false;
    if (disjointNonEmpty(semestersOf(question), semestersOf(target))) return false;
    if (disjointNonEmpty(academicYearsOf(question), academicYearsOf(target))) return false;
    if (disjointNonEmpty(programsOf(question), programsOf(target))) return false;
    if (disjointNonEmpty(graduationRoundsOf(question), graduationRoundsOf(target))) return false;
  }
  return true;
}

const FAQ_STOP_WORDS = new Set([
  "la",
  "gi",
  "nao",
  "o",
  "dau",
  "khi",
  "bao",
  "gio",
  "luc",
  "nhu",
  "the",
  "cho",
  "em",
  "minh",
  "toi",
  "hoi",
  "a",
  "nhe",
  "nha",
  "cua",
  "ve",
  "va",
  "voi",
  "thi",
  "de",
  "co",
  "duoc",
  "khong",
  "bi",
  "phai",
  "tai",
  "tren",
  "tu",
  "den",
  "trong",
  "cac",
  "nhung",
  "mot",
  "nhieu",
  "sao",
  "can",
  "dtu",
  "sinh",
  "vien",
]);

const CRITICAL_MODIFIER_PHRASES = [
  "chua",
  "quen",
  "vang",
  "huy",
  "rut",
  "bo",
  "xoa",
  "mien",
  "hoan",
  "tre",
  "muon",
  "qua han",
  "phat",
  "thieu",
  "rot",
  "truot",
  "toi da",
  "toi thieu",
  "bao luu",
  "thoi hoc",
  "chuyen nganh",
  "chuyen truong",
  "phuc khao",
  "hoc bong",
  "hoc dong thoi",
  "canh bao",
  "buoc thoi hoc",
  "ngoai tru",
  "ky tuc xa",
  "bao ve",
  "cong nhan",
  "hoc lai",
  "cai thien",
  "diem f",
  "diem w",
  "diem r",
  "tien quyet",
  "chua co diem",
  "online",
  "truc tuyen",
  "truc tiep",
  "ban sao",
  "hoc phi",
  "tin chi",
  "lich thi",
  "bang diem",
  "giay xac nhan",
];

function clauseBodyWithoutTrailingYesNo(phrase: string) {
  return phrase.replace(/(?:\s+(?:dung|phai|hay))?\s+khong$/, "");
}

function hasModifierConflict(a: string, b: string) {
  if (/\bkhong\b/.test(clauseBodyWithoutTrailingYesNo(a)) !== /\bkhong\b/.test(clauseBodyWithoutTrailingYesNo(b))) {
    return true;
  }
  const paddedA = ` ${a} `;
  const paddedB = ` ${b} `;
  for (const mod of CRITICAL_MODIFIER_PHRASES) {
    const inA = paddedA.includes(` ${mod} `);
    const inB = paddedB.includes(` ${mod} `);
    if (inA !== inB) return true;
  }
  const numsA = [...new Set(a.match(/\b\d+\b/g) ?? [])].sort().join(" ");
  const numsB = [...new Set(b.match(/\b\d+\b/g) ?? [])].sort().join(" ");
  return numsA !== numsB;
}

function contentTokens(canonical: string) {
  return new Set(
    canonical
      .split(" ")
      .filter((token) => token.length >= 2 && !FAQ_STOP_WORDS.has(token)),
  );
}

function matchesParaphrasePhrase(candidate: string, question: string) {
  const qCanonical = canonicalFaqPhrase(question);
  const cCanonical = canonicalFaqPhrase(candidate);
  if (!qCanonical || !cCanonical) return false;
  if (qCanonical === cCanonical) return true;
  if (faqIntentKind(question) !== faqIntentKind(candidate)) return false;
  if (hasModifierConflict(qCanonical, cCanonical)) return false;
  const qTokens = contentTokens(qCanonical);
  const cTokens = contentTokens(cCanonical);
  if (!qTokens.size || !cTokens.size) return false;
  const overlap = [...qTokens].filter((token) => cTokens.has(token)).length;
  const maxRatio = overlap / Math.max(qTokens.size, cTokens.size);
  const minRatio = overlap / Math.min(qTokens.size, cTokens.size);
  return overlap >= 2 && maxRatio >= 0.65 && minRatio >= 0.75;
}

export function matchesFaqQuestion(item: ApprovedFaq, question: string) {
  const key = faqQuestionKey(question);
  if (!key) return false;
  if (!compatibleFaqSourceScope(item, question)) return false;
  const itemScope = faqScopeKey(item.question);
  if (itemScope !== faqScopeKey(question)) return false;

  if (faqQuestionKey(item.question) === key) return true;
  if (matchesParaphrasePhrase(item.question, question)) return true;

  const validAliases = (item.aliases ?? []).filter(
    (alias) => faqScopeKey(alias) === itemScope,
  );
  return validAliases.some(
    (alias) =>
      faqQuestionKey(alias) === key || matchesParaphrasePhrase(alias, question),
  );
}

export function faqEvidence(question: string, candidates: ApprovedFaq[]): Evidence[] {
  const key = faqQuestionKey(question);
  if (!key) return [];
  const exact = candidates.filter((item) => matchesFaqQuestion(item, question) && item.text.trim());
  const matches = exact.length === 1
    ? exact
    : (() => {
        const qTokens = new Set(key.split(" ").filter((t) => t.length >= 2));
        if (qTokens.size < 2) return [];
        return candidates
          .map((item) => {
            const fTokens = faqQuestionKey(item.question).split(" ").filter((t) => t.length >= 2);
            const overlap = fTokens.filter((t) => qTokens.has(t)).length;
            const ratio = fTokens.length ? overlap / Math.max(fTokens.length, qTokens.size) : 0;
            return { item, overlap, ratio };
          })
          .filter((row) => row.item.text.trim() && row.overlap >= 3 && row.ratio >= 0.55)
          .sort((a, b) => b.ratio - a.ratio || b.overlap - a.overlap)
          .slice(0, 2)
          .map((row) => row.item);
      })();
  return matches.map((source, index) => ({
    id: `F${index + 1}`,
    chunkId: source.chunk_id,
    documentId: source.document_id,
    revisionId: source.revision_id,
    title: source.title,
    version: source.version,
    page: source.page,
    pageEnd: source.page_end,
    section: source.section,
    text: source.text,
    scope: source.scope,
    score: 0.055,
    ...(source.source_url ? { url: source.source_url } : {}),
    ...(source.issued_on ? { issuedOn: source.issued_on } : {}),
    ...(source.effective_from ? { effectiveFrom: source.effective_from } : {}),
    ...(source.effective_until ? { effectiveUntil: source.effective_until } : {}),
    ...(source.scope_key ? { scopeKey: source.scope_key } : {}),
  }));
}

export function approvedFaqAnswer(
  question: string,
  candidates: ApprovedFaq[],
): Answer | null {
  // Câu rỗng không thể dùng để xác định FAQ.
  const key = faqQuestionKey(question);
  if (!key) return null;
  // So khớp chính xác hoặc diễn đạt tương đương cùng phạm vi và ý định; không chọn khi trùng mơ hồ.
  const matches = candidates.filter(
    (item) => matchesFaqQuestion(item, question),
  );
  // Hai câu trả lời khác nhau cho cùng câu hỏi cần được kiểm tra, không chọn ngẫu nhiên.
  if (
    matches.length !== 1 ||
    !matches[0].answer.trim() ||
    !matches[0].text.trim()
  )
    return null;
  // Trả nguyên câu trả lời đã duyệt và gắn đoạn nguồn thay vì gọi mô hình.
  const source = matches[0];
  return {
    content: `${source.answer.trim()} [1]`,
    status: "answered",
    reason: "approved_faq",
    webStatus: "not_needed",
    retrieval: [],
    citations: [
      {
        id: "1",
        chunkId: source.chunk_id,
        documentId: source.document_id,
        revisionId: source.revision_id,
        title: source.title,
        version: source.version,
        page: source.page,
        pageEnd: source.page_end,
        section: source.section,
        quote: source.text,
        scope: source.scope,
        ...(source.issued_on ? { issuedOn: source.issued_on } : {}),
        ...(source.effective_from ? { effectiveFrom: source.effective_from } : {}),
        ...(source.effective_until ? { effectiveUntil: source.effective_until } : {}),
        ...(source.source_url ? { url: source.source_url } : {}),
      },
    ],
  };
}

// A question card can remain useful when its published FAQ is a historical example.
export function currentFaqAnswer(question: string, candidates: ApprovedFaq[], today: string): Answer | null {
  const matches = candidates.filter((item) => matchesFaqQuestion(item, question));
  if (matches.length !== 1) return null;
  const match = matches[0];
  if (asksForWebEvidence(question) || !usableForQuestion(match, question)) return null;
  const rounds = [...normalize(match.title + "\n" + match.scope + "\n" + match.answer.slice(0, 220))
    .matchAll(/\bdot (?:thang )?(0?[1-9]|1[0-2])[ /-]+(20\d{2})\b/g)];
  const scope = normalize(question);
  if (rounds.some(([, month, year]) => {
    const explicitlyRequested = new RegExp(`\\b(?:thang )?0?${Number(month)}[ /-]+${year}\\b`).test(scope);
    return !explicitlyRequested && `${year}-${month.padStart(2, "0")}` !== today.slice(0, 7);
  })) return null;
  return approvedFaqAnswer(question, candidates);
}

export async function eligibleFaqs() {
  // Chỉ lấy FAQ đã công bố có đoạn nguồn thuộc phiên bản tài liệu hiện đang hoạt động.
  const candidates =
    await rows<ApprovedFaq>(`SELECT f.id,f.question,f.answer,f.topic,f.updated_at,c.id chunk_id,c.document_id,c.revision_id,
    c.page,c.page_end,c.section,c.text,r.title_snapshot title,r.scope_snapshot scope,r.version,r.source_url,r.issued_on,r.effective_from,r.effective_until,r.scope_key
    FROM faqs f JOIN chunks c ON c.id=f.source_chunk JOIN revisions r ON r.id=c.revision_id
    JOIN documents d ON d.id=c.document_id AND d.active_revision=c.revision_id
    WHERE f.status='published' AND d.deleted_at IS NULL AND r.status='published' ORDER BY f.updated_at DESC`);
  if (!candidates.length) return [];
  const aliases = Map.groupBy(await rows<{ faq_id: string; phrase: string }>(
    "SELECT a.faq_id,a.phrase FROM faq_aliases a JOIN faqs f ON f.id=a.faq_id WHERE f.status='published'",
  ), item => item.faq_id);
  for (const source of candidates)
    source.aliases = aliases.get(source.id!)?.map(item => item.phrase);
  const liveSources = await rows<Pick<ApprovedFaq, "issued_on" | "effective_from" | "effective_until" | "scope_key">>(
    "SELECT r.issued_on,r.effective_from,r.effective_until,r.scope_key FROM revisions r JOIN documents d ON d.active_revision=r.id AND r.document_id=d.id WHERE d.deleted_at IS NULL AND r.status='published' AND r.scope_key IS NOT NULL",
  );
  const newest = new Map<string, string>();
  for (const source of liveSources) {
    if (!source.scope_key || !source.issued_on || !source.effective_from || !source.effective_until || !currentlyUsable(source)) continue;
    if ((newest.get(source.scope_key) || "") < source.issued_on) newest.set(source.scope_key, source.issued_on);
  }
  const grouped = Map.groupBy(candidates, (source) => faqQuestionKey(source.question));
  return candidates.filter((source) => {
    const key = faqQuestionKey(source.question);
    if (
      !key ||
      grouped.get(key)?.length !== 1 ||
      !source.answer.trim() ||
      !source.text.trim() ||
      !usableForQuestion(source, source.question) ||
      !compatibleFaqSourceScope(source, source.question)
    )
      return false;
    if ((!source.effective_from || !source.effective_until) && asksForWebEvidence(source.question)) return false;
    if (/\b20\d{2}\b/.test(source.question) || !source.scope_key) return true;
    const newer = newest.get(source.scope_key);
    return !newer || (!!source.issued_on && source.issued_on >= newer);
  });
}

export function lookupApprovedFaq(question: string) {
  return timeChatStage("search", "approved_faq", () => findApprovedFaq(question));
}

async function findApprovedFaq(question: string) {
  return approvedFaqAnswer(question, await eligibleFaqs());
}

// Only questions backed by a published FAQ and its active revision may guide retrieval.
export function reviewedQuestionExamples(question: string, candidates: Awaited<ReturnType<typeof eligibleFaqs>>) {
  const words = (value: string) => new Set(faqQuestionKey(value).split(" ").filter(w => w.length >= 3));
  const query = words(question);
  return candidates.map(item => {
    const tokens = words(item.question);
    const overlap = [...tokens].filter(t => query.has(t)).length;
    return { question: item.question, score: overlap >= 2 ? overlap / Math.sqrt(query.size * tokens.size) : 0 };
  }).filter(c => c.score >= 0.35).sort((a,b) => b.score - a.score).slice(0, 3).map(c => c.question.slice(0, 250));
}
