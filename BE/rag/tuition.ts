// Mục đích file: Nhận diện điều kiện tra bảng học phí và trả đúng giá trị theo khóa, mã ngành và năm học.
import { normalize } from "./parser";
import {
  exactTuitionEvidence,
  questionCohorts,
  questionMajorCodes,
  tuitionCatalogueEvidence,
  tuitionQuestion,
  type Evidence,
} from "./retrieve";
import { isEnglish } from "./dialogue";
import { citationFromEvidence } from "./citations";
import { retrieveCuratedSources } from "./curated-sources";
import { tuitionFollowUp } from "./context";
import { extractSemesters } from "./source-scope";
import type { Turn } from "./dialogue";
import type { Answer } from "./answer";

const official2026Tables: Readonly<Record<string, string>> = {
  "27": "set-duytan/639202204811369433-2961.hp-k2720262027.pdf",
  "28": "set-duytan/639202204822914575-2961.hp-k2820262027.pdf",
  "29": "cmp-duytan/639201529348748991-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k29-nam-hoc-20262027.pdf",
  "30": "cmp-duytan/639201530022789032-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k30-nam-hoc-20262027.pdf",
  "31": "cmp-duytan/639201531496816994-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k31-nam-hoc-20262027.pdf",
};

const feeLabels = {
  vi: { cohort: "Khóa", code: "mã", year: "Năm học", semester: "Học phí học kỳ", credit: "Đơn giá tín chỉ", note: "Ghi chú trong bảng", currency: "đồng", blank: "chưa ghi trong bảng gốc" },
  en: { cohort: "Cohort", code: "code", year: "Academic year", semester: "Per semester", credit: "Per credit", note: "Table note", currency: "VND", blank: "not specified in the original table" },
  ko: { cohort: "입학 기수", code: "전공 코드", year: "학년도", semester: "학기당 등록금", credit: "학점당 금액", note: "표의 비고 (원문)", currency: "VND", blank: "원본 표에 기재되지 않음" },
  zh: { cohort: "入学届别", code: "专业代码", year: "学年", semester: "每学期学费", credit: "每学分费用", note: "表格备注（原文）", currency: "越南盾", blank: "原表未注明" },
  hi: { cohort: "बैच", code: "कोड", year: "शैक्षणिक वर्ष", semester: "प्रति सेमेस्टर फीस", credit: "प्रति क्रेडिट शुल्क", note: "तालिका की टिप्पणी (मूल पाठ)", currency: "VND", blank: "मूल तालिका में दर्ज नहीं है" },
};

function tuitionCitation(source: Evidence, id: string, cohort: string, period: string) {
  const path = period === "2026-2027" ? official2026Tables[cohort] : undefined;
  const citation = citationFromEvidence(source, id);
  return !citation.url && path
    ? { ...citation, url: `https://files01.duytan.edu.vn/svruploads/${path}` }
    : citation;
}

export function tuitionCatalogueAnswer(
  scope: { period: string; cohort?: string; all: boolean },
  evidence: Evidence[],
): Answer | null {
  const sources = new Map<string, Evidence>();
  const revisions = new Map<string, string>();
  for (const source of evidence) {
    if (!/\bdon vi\s*:?\s*dong\b/.test(normalize(source.scope))) continue;
    const cohort = normalize(source.title).match(/\bkhoa k(\d{2})\b/)?.[1];
    if (!cohort || (scope.cohort && cohort !== scope.cohort)) continue;
    if (revisions.has(cohort) && revisions.get(cohort) !== source.revisionId) return null;
    revisions.set(cohort, source.revisionId);
    const matchesTable = source.page === 2 && /^\d+\s*\|/m.test(source.text);
    const matchesDecision = /ban hanh muc thu hoc phi/i.test(normalize(source.text));
    if (!sources.has(cohort) && (matchesTable || (!scope.cohort && !scope.all && matchesDecision)))
      sources.set(cohort, source);
  }
  if (scope.cohort ? sources.size !== 1 : sources.size !== 5) return null;
  const ordered = [...sources.entries()].sort(([a], [b]) => a.localeCompare(b));
  const tableLinks = ordered.map(([cohort], i) => `**K${cohort}** [${i + 1}]`).join(" · ");
  const intro = scope.cohort
    ? `Bảng học phí toàn bộ chuyên ngành **khóa K${scope.cohort} năm học ${scope.period}** nằm trong phụ lục PDF [1].`
    : `Đại học Duy Tân công bố bảng học phí **năm học ${scope.period}** riêng cho từng khóa. Mở bảng tương ứng với khóa của bạn: ${tableLinks}.`;
  return {
    status: "answered",
    content: `${intro}\n\nTra theo **mã chuyên ngành** để phân biệt các chương trình. Trong bảng, đọc riêng cột **đơn giá tín chỉ** và **mức học phí/học kỳ** (đồng).${scope.all ? "" : " Nếu muốn mình đọc giúp một dòng cụ thể, bạn gửi mã hoặc tên chuyên ngành."}`,
    citations: ordered.map(([cohort, source], i) => tuitionCitation(source, String(i + 1), cohort, scope.period)),
    retrieval: ordered.map(([, source]) => ({ chunkId: source.chunkId, score: source.score })),
    reason: "structured_tuition_catalogue",
    webStatus: "not_needed",
  };
}

export function tuitionCatalogueLookup(question: string, today: string): string | null {
  if (today < "2026-08-21" || today >= "2027-08-01") return null;
  const q = normalize(question).trim().replace(/[?.!]+$/, "");
  // Chỉ nhắm các tên đã đối chiếu với mã trong bảng, giữ năm và khóa rõ trong kết quả.
  if (/^(?:muc )?hoc phi (?:cua )?k29 (?:nganh )?he thong thong tin quan ly$/.test(q))
    return "Học phí khóa K29 mã 410(CMU) năm học 2026-2027";
  if (/^hoc phi (?:chuan )?cmu (?:nganh )?(?:cong nghe )?phan mem$/.test(q))
    return "Học phí khóa K27, K28, K29, K30 và K31 mã 102(CMU) năm học 2026-2027";
  if (/^(?:1|mot) tin(?: chi)? digital marketing (?:la )?bao nhieu$/.test(q))
    return "Học phí khóa K28, K29, K30 và K31 mã 402 năm học 2026-2027";
  return null;
}

function tuitionRequestScope(question: string) {
  const q = normalize(question),
    cohorts = questionCohorts(question),
    period = q
      .match(/20\d{2}\s*[-–/]\s*20\d{2}/)?.[0]
      .replace(/\s/g, "")
      .replace(/[–/]/g, "-");
  if (
    !tuitionQuestion(question) ||
    !cohorts.length ||
    !period ||
    extractSemesters(question).length > 0
  )
    return null;
  if (
    /\b(?:soan|viet|email|mail|draft|write|ke hoach|plan|giai thich|explain)\b/.test(
      q,
    ) ||
    /\btheo\s+(?!(?:bang|bieu|tai lieu|du lieu|file|tep)\b)|\baccording to\b/.test(
      q,
    )
  )
    return null;
  // Only reporting exact table values is deterministic. Deadlines, discounts,
  // penalties, calculations, web verification and mixed topics need reasoning.
  if (
    /\b(?:phat|tre|cham|mien|giam|hoc bong|hoan|no|han|khi nao|chinh sach|dieu kien|quy trinh|cach|dang ky|tot nghiep|dia chi|co so|tru so|hieu truong|thanh lap|tinh|tong|uoc tinh|web|website|internet|bao chi|moi nhat|hien nay|hien tai|bao gom|bao ham|le phi|bao hiem|dich vu|ngoai ra|dong thoi|bao luu|thoi khoa bieu|thong bao|nop|chuyen khoan|tai khoan|fine|late|penalty|discount|scholarship|deadline|calculate|total|refund|registration|graduation|when|latest|current|today|includes?|additional|also)\b/.test(
      q,
    ) ||
    /\bdong hoc phi\b/.test(q)
  )
    return null;
  return { cohorts, period };
}
export function tuitionLookupSpec(question: string) {
  const scope = tuitionRequestScope(question), codes = questionMajorCodes(question);
  return scope && codes.length && scope.cohorts.length * codes.length <= 8 ? { ...scope, codes } : null;
}

export function tuitionTableAnswer(
  question: string,
  evidence: Evidence[],
  replyInEnglish?: boolean,
): Answer | null {
  const spec = tuitionLookupSpec(question);
  if (!spec) return null;
  const matches: { cohort: string; source: Evidence; cells: string[] }[] = [];
  for (const cohort of spec.cohorts)
    for (const code of spec.codes) {
      const candidates = evidence.flatMap((source) => {
        if (
          source.documentId === "web" ||
          !/\bdon vi\s*:?\s*dong\b/.test(normalize(source.scope)) ||
          !new RegExp(`\\bk${cohort}\\b`).test(normalize(source.title)) ||
          !normalize(source.title + " " + source.scope)
            .replace(/–/g, "-")
            .includes(spec.period) ||
          !/Don gia tin chi|don gia tin chi/.test(normalize(source.text)) ||
          !/muc hoc phi\/hoc ky/.test(normalize(source.text))
        )
          return [];
        const line = source.text
          .split("\n")
          .find((line) => /^\d+\s*\|/.test(line));
        if (!line) return [];
        const cells = line.split("|").map((cell) => cell.trim());
        if (
          cells[2]?.replace(/\s/g, "").toLowerCase() !== code ||
          cells.length < 5
        )
          return [];
        if (
          ![cells[3], cells[4]].every(
            (value) => !value || /^\d[\d,.]*$/.test(value),
          )
        )
          return [];
        return [{ source, cells }];
      });
      if (!candidates.length) return null;
      // Conflicting duplicates never get resolved by choosing the first row.
      if (
        new Set(candidates.map((c) => JSON.stringify(c.cells.slice(3)))).size >
        1
      )
        return null;
      matches.push({ cohort, ...candidates[0] });
    }
  const english = replyInEnglish ?? isEnglish(question);
  const citations = matches.map((m, i) =>
    tuitionCitation(m.source, String(i + 1), m.cohort, spec.period),
  );
  const render = (labels: (typeof feeLabels)[keyof typeof feeLabels]) => {
    const amount = (value: string) => value
      ? `${/^\d{1,3}(?:,\d{3})+$/.test(value) ? value.replaceAll(",", ".") : value} ${labels.currency}`
      : labels.blank;
    return matches.map(({ cohort, cells }, i) => {
      const note = cells.slice(5).filter(Boolean).join(" | ");
      return [
        `${labels.cohort} K${cohort} · ${cells[1]} (${labels.code} ${cells[2]})`,
        `${labels.year} ${spec.period}:`,
        `• ${labels.semester}: ${amount(cells[4])}.`,
        `• ${labels.credit}: ${amount(cells[3])}.${note ? `\n${labels.note}: ${note}` : ""} [${i + 1}]`,
      ].join("\n");
    }).join("\n\n");
  };
  return {
    status: "answered",
    content: render(english ? feeLabels.en : feeLabels.vi),
    localizedContent: {
      ko: render(feeLabels.ko),
      zh: render(feeLabels.zh),
      hi: render(feeLabels.hi),
    },
    citations,
    retrieval: matches.map((m) => ({ chunkId: m.source.chunkId, score: 1 })),
    reason: "structured_tuition",
    webStatus: "not_needed",
  };
}

export async function exactTuitionAnswer(question: string, replyInEnglish: boolean) {
  if (!tuitionLookupSpec(question)) return null;
  return tuitionTableAnswer(question, await exactTuitionEvidence(question), replyInEnglish);
}

// Resolve a major from the applicable table itself; names and program variants may change by cohort.
export async function namedTuitionAnswer(question: string, replyInEnglish: boolean) {
  const scope = tuitionRequestScope(question);
  if (!scope || scope.cohorts.length !== 1 || questionMajorCodes(question).length) return null;
  const { cohorts, period } = scope;
  const key = normalize(question);
  const program = key.match(/\b(cmu|psu|pnu|vjj)\b/)?.[1];
  const words = (value: string) => normalize(value).replace(/[^a-z0-9]+/g, " ").trim();
  const prompt = " " + words(question) + " ";
  const table = await tuitionCatalogueEvidence(period, cohorts[0], true);
  const candidates = table.flatMap(source => {
    const line = source.text.split("\n").find(text => /^\d+\s*\|/.test(text));
    if (!line) return [];
    const [, name, code] = line.split("|").map(part => part.trim());
    if (!name || !code || !/^\d{3}(?:\s*\([a-z0-9]+\))?$/i.test(code)) return [];
    const full = words(name.replace(/\([^()]*\)/g, " "));
    const base = full.replace(/\b(?:(?:chuan|chuong trinh) )?(?:cmu|psu|pnu|vjj)\b/g, "").replace(/\s+/g, " ").trim();
    if (!base || base.length < 5 || !prompt.includes(" " + base + " ")) return [];
    const variant = normalize(code + " " + name).match(/\b(cmu|psu|pnu|vjj)\b/)?.[1];
    if (program && variant !== program) return [];
    return [{ source, code, length: base.length }];
  });
  const max = Math.max(0, ...candidates.map(candidate => candidate.length));
  const matches = candidates.filter(candidate => candidate.length === max);
  const codes = [...new Set(matches.map(candidate => candidate.code))];
  // Ambiguous programmes and conflicting rates stay with the normal evidence path.
  return codes.length === 1 ? tuitionTableAnswer(question + " mã " + codes[0], matches.map(candidate => candidate.source), replyInEnglish) : null;
}

const referencePeriod = "2026-2027";

function feeWords(value: string) {
  const multilingual = value
    .replace(/소프트웨어\s*공학|软件工程|सॉफ्टवेयर\s*इंजीनियरिंग|ソフトウェア工学|วิศวกรรมซอฟต์แวร์|ວິສະວະກຳຊອບແວ/gu, " phan mem ")
    .replace(/컴퓨터\s*(?:과학|공학)|计算机科学|कंप्यूटर\s*साइंस|コンピュータサイエンス|情報科学|วิทยาการคอมพิวเตอร์|ວິທະຍາສາດຄອມພິວເຕີ/gu, " khoa hoc may tinh ")
    .replace(/정보\s*기술|信息技术|सूचना\s*प्रौद्योगिकी|情報技術|เทคโนโลยีสารสนเทศ|ເຕັກໂນໂລຊີຂໍ້ມູນຂ່າວສານ/gu, " cong nghe thong tin ")
    .replace(/경영학|工商管理|व्यवसाय\s*प्रशासन|経営学|บริหารธุรกิจ|ບໍລິຫານທຸລະກິດ/gu, " quan tri kinh doanh ")
    .replace(/인공지능|人工智能|人工知能|ปัญญาประดิษฐ์|ປັນຍາປະດິດ/gu, " tri tue nhan tao ")
    .replace(/데이터\s*사이언스|数据科学|データサイエンス|วิทยาการข้อมูล|ວິທະຍາສາດຂໍ້ມູນ/gu, " khoa hoc du lieu ")
    .replace(/정보\s*보안|网络安全|信息安全|情報セキュリティ|ความมั่นคงปลอดภัยสารสนเทศ|ຄວາມປອດໄພຂໍ້ມູນ/gu, " an toan thong tin ")
    .replace(/관광|旅游|観光|การท่องเที่ยว|ການທ່ອງທ່ຽວ/gu, " du lich ")
    .replace(/회계|会计|会計|การบัญชี|ການບັນຊີ/gu, " ke toan ")
    .replace(/건축|建筑|建築|สถาปัตยกรรม|ສະຖາປັດຕະຍະກຳ/gu, " kien truc ");
  return normalize(multilingual)
    .replace(/\bsoftware engineering\b/g, "phan mem")
    .replace(/\bcomputer science\b/g, "khoa hoc may tinh")
    .replace(/\binformation technology\b/g, "cong nghe thong tin")
    .replace(/\bbusiness administration\b/g, "quan tri kinh doanh")
    .replace(/\bartificial intelligence\b/g, "tri tue nhan tao")
    .replace(/\bdata science\b/g, "khoa hoc du lieu")
    .replace(/\b(?:information security|cybersecurity)\b/g, "an toan thong tin")
    .replace(/\btourism\b/g, "du lich")
    .replace(/\baccounting\b/g, "ke toan")
    .replace(/\barchitecture\b/g, "kien truc")
    .replace(/\bcntt\b/g, "cong nghe thong tin")
    .replace(/\bqtkd\b/g, "quan tri kinh doanh")
    .replace(/\bhtttql\b/g, "he thong thong tin quan ly")
    .replace(/\b(?:ktpm|cnpm)\b/g, "phan mem")
    .replace(/\b(?:ky thuat|cong nghe) phan mem\b/g, "phan mem")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function parseClaimedAmount(q: string): { value: number; unit: "credit" | "semester" } | undefined {
  if (!/\b(?:dung khong|phai khong|co phai|khang dinh|xac nhan|is it|correct|right)\b/.test(q)) return undefined;
  const match = q.match(/\b(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|ngan|dong|vnd)\b(?:\s*(?:\/|mot|1|moi)?\s*(hoc ky|hoc ki|ky|ki|hk|tin chi|tin))?/);
  if (!match) return undefined;
  const rawNum = match[1];
  const scaleWord = match[2];
  let value: number;
  if (scaleWord === "trieu" || scaleWord === "tr") {
    value = Math.round(Number(rawNum.replace(",", ".")) * 1_000_000);
  } else if (scaleWord === "nghin" || scaleWord === "ngan") {
    value = Math.round(Number(rawNum.replace(",", ".")) * 1_000);
  } else {
    value = Number(rawNum.replace(/[.,]/g, ""));
  }
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const unitWord = match[3] || "";
  const unit: "credit" | "semester" = /tin/.test(unitWord) || (!unitWord && /\btin chi\b/.test(q) && !/\b(?:hoc ky|hoc ki|mot ky|moi ky|1 ky)\b/.test(q))
    ? "credit"
    : "semester";
  return { value, unit };
}

export function currentTuitionScope(question: string, today: string) {
  if (today < "2026-08-21" || today >= "2027-08-01" || !tuitionQuestion(question) || questionMajorCodes(question).length) return null;
  const q = normalize(question);
  if (extractSemesters(question).length > 0 || /\bthong bao\b/.test(q)) return null;
  const period = q.match(/\b20\d{2}\s*[-–/]\s*20\d{2}\b/)?.[0]?.replace(/\s/g, "").replace(/[–/]/g, "-");
  if ((period && period !== referencePeriod) || (!period && /\b20\d{2}\b/.test(q))) return null;
  const claimedAmount = parseClaimedAmount(q);
  const cleaned = q
    .replace(/\bcau hoi tiep theo\b.*$/i, " ")
    .replace(/\bhoc phi\s+dang ky(?:\s+nhap hoc)?\b/g, "hoc phi")
    .replace(/\bnam\s+(?=20\d{2}\s*[-–/]\s*20\d{2}\b)/g, "")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:trieu|tr|nghin|ngan|dong|vnd)\b(?:\s*(?:\/|mot|1|moi)?\s*(?:hoc ky|hoc ki|ky|ki|hk|tin chi))?/g, " ")
    .replace(/\b(?:dong|mat|ton)\s+bao nhieu(?: tien)?\b/g, " ")
    .replace(/\b(?:tra cuu|doi sang|chuyen sang|thi sao|2026\s*[-–/]\s*2027|chuyen nganh|nganh|chuong trinh|chuan|cua|dtu|duy tan|university|nam hoc nay|nam hoc|moi nhat|hien nay|hien tai|muc|moi hoc ky|moi ky|mot hoc ky|mot ky|hoc ky|hoc ki|moi tin chi|mot tin chi|theo tin chi|tung khoa|bao nhieu(?: tien)?|the nao|la|hay|khang dinh|xac nhan|giup|dung khong|phai khong|co phai|xin hoi|xin|vui long|lam on|cho biet|tan sinh vien|sinh vien|sv|dai hoc|nam thu (?:nhat|hai|ba|tu)|nam (?:nhat|hai|ba|tu|[1-4])|nhap hoc|trinh do|chinh quy|freshman|first year|undergraduate|students?|please|tell me)\b/g, " ");
  if (/\b(?:han|nop|dong|mien|giam|hoc bong|hoan|bao luu|bao hiem|phat|tre|truoc|qua han|viet|soan|email|dang ky|co so|tinh|tong|web|website|tim tren|hoac|so sanh)\b/.test(cleaned)) return null;
  const cohorts = questionCohorts(question);
  if (cohorts.length > 1 || cohorts.some(k => !(k in official2026Tables))) return null;
  const programme = q.match(/\b(cmu|psu|pnu|vjj|csu)\b/)?.[1];
  const standardOnly = !programme && /\b(?:he chuan|chuong trinh chuan|he thuong|dai tra|chuong trinh thuong)\b/.test(q);
  const cleanedForDetail = cleaned.replace(/\b(?:he chuan|he thuong|dai tra|chuong trinh thuong|he)\b/g, " ");
  const rawDetailSource = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Devanagari}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}]/u.test(question) ? question : cleanedForDetail;
  const detail = feeWords(rawDetailSource)
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/\b(?:hoc phi|tuition|fee|fees|cost|price|how|much|what|is|are|the|for|of|at|in|per|semester|credit|credits|program|programme|major|cohort|dtu|duy tan|university|khoa|k\s*\d{2}|cmu|psu|pnu|vjj|csu|cho|minh|em|toi|hoi|voi|a|nhe|nhi|nha|thi|duoc|khong|xin|nam|nhat|hai|ba|tu|sinh|vien|dai|hoc|o|tai)\b/g, " ").replace(/\s+/g, " ").trim();
  return { period: referencePeriod, cohort: cohorts[0], programme, standardOnly, detail, code: undefined as string | undefined, claimedAmount };
}

export function currentTuitionTableAnswer(
  scope: NonNullable<ReturnType<typeof currentTuitionScope>>,
  evidence: Evidence[],
  registrationLimits: Evidence[] = [],
): Answer | null {
  if (!scope.programme && !scope.detail && !scope.code && !registrationLimits.length) {
    const overview = tuitionCatalogueAnswer({ period: scope.period, cohort: scope.cohort, all: false }, evidence);
    if (overview && !scope.cohort) overview.content += "\n\nCác phụ lục này áp dụng cho K27–K31. Với khóa khác, xem khoản thu của khóa mình trong myDTU.";
    return overview;
  }
  const candidates = evidence.flatMap(source => {
    const cohort = /\bk(\d{2})\b/.exec(normalize(source.title))?.[1];
    const line = source.text.split("\n").find(value => /^\d+\s*\|/.test(value));
    if (!cohort || !line || (scope.cohort && cohort !== scope.cohort)) return [];
    const [, name, code, credit, semester] = line.split("|").map(value => value.trim());
    if (!name || !code || (scope.programme && !code.toLowerCase().endsWith("(" + scope.programme + ")")) ||
        (scope.standardOnly && /\([a-z0-9]+\)$/i.test(code)) ||
        (scope.code && code.replace(/\s/g, "").toLowerCase() !== scope.code)) return [];
    if (![credit, semester].every(value => /^\d[\d,.]*$/.test(value ?? ""))) return [];
    const nameKey = feeWords(name.replace(/\([^()]*\)/g, " ")).replace(/\b(?:chuan|chuong trinh|cmu|psu|pnu|vjj|csu)\b/g, " ").replace(/\s+/g, " ").trim();
    return [{ cohort, source, nameKey, name: name.replace(/\s*\(Đạt kiểm định ABET\)/i, ""), code, credit: Number(credit.replace(/\D/g, "")), semester: Number(semester.replace(/\D/g, "")) }];
  });
  const named = candidates.filter(item => !scope.detail || (` ${item.nameKey} `).includes(` ${scope.detail} `));
  // Some everyday names refer to a whole academic field. Use the PDF's
  // section heading to show related rows without equating them to one major.
  const sectionQuery = scope.detail === "cong nghe thong tin" ? "khoa hoc may tinh" : scope.detail;
  const bySection = !named.length && sectionQuery
    ? candidates.filter(item => (` ${feeWords(item.source.section)} `).includes(` ${sectionQuery} `))
    : [];
  const matches = named.length ? named : bySection;
  const entries = new Map<string, typeof matches[number]>();
  for (const item of matches) {
    const key = item.cohort + "/" + item.code;
    const prior = entries.get(key);
    if (prior && (prior.credit !== item.credit || prior.semester !== item.semester)) return null;
    entries.set(key, item);
  }
  if (!entries.size) return null;
  const codes = [...new Set([...entries.values()].map(item => item.code))];
  if (codes.length > 20) return null;
  const ordered = [...entries.values()].sort((a, b) => a.code.localeCompare(b.code) || a.cohort.localeCompare(b.cohort));
  const format = (n: number) => new Intl.NumberFormat("vi-VN").format(n);
  if (registrationLimits.length) {
    // Bind the normal semester fee to one verified row. Special charges and rows
    // with a different published billing basis stay with the regular evidence path.
    if (ordered.length !== 1 || bySection.length) return null;
    const [row] = ordered;
    if (!row.credit || row.semester !== 16 * row.credit) return null;
    const limits = registrationLimits.map((_, i) => `[${i + 2}]`).join(" ");
    const international = /\((?:cmu|psu|csu|pnu|vjj)\)$/i.test(row.code);
    const cap = international
      ? "Chương trình Tiên tiến và Quốc tế được đăng ký tối đa **20 tín chỉ**"
      : /^\d{3}$/.test(row.code)
        ? "Chương trình thường được đăng ký tối đa **19 tín chỉ**"
        : "Mức tối đa là **19 tín chỉ** với chương trình thường và **20 tín chỉ** với chương trình Tiên tiến, Quốc tế";
    return {
      status: "answered",
      content: `Nếu đăng ký tối đa trong học kỳ chính, mức học phí công bố cho **${row.name} · K${row.cohort}**, năm học ${scope.period}, là **${format(row.semester)} đồng/học kỳ**. Mức này tương đương **16 × ${format(row.credit)} đồng/tín chỉ** theo bảng [1].\n\n${cap}, chưa tính 1 tín chỉ Giáo dục thể chất ${limits}. Mình không cộng riêng tín chỉ Giáo dục thể chất vào phép tính học phí ở trên.`,
      citations: [
        tuitionCitation(row.source, "1", row.cohort, scope.period),
        ...registrationLimits.map((source, i) => citationFromEvidence(source, String(i + 2))),
      ],
      retrieval: [row.source, ...registrationLimits].map(source => ({ chunkId: source.chunkId, score: source.score })),
      reason: "structured_maximum_registration_tuition",
      webStatus: "not_needed",
    };
  }
  const cited = new Map<string, { source: Evidence; cohort: string; id: string }>();
  const cite = (item: typeof ordered[number]) => {
    if (!cited.has(item.source.chunkId)) cited.set(item.source.chunkId, { ...item, id: String(cited.size + 1) });
    return "[" + cited.get(item.source.chunkId)!.id + "]";
  };
  const currentLabels = {
    vi: {
      title: "Học phí",
      year: "năm",
      allCohorts: "các khóa có dòng tương ứng trong bảng K27–K31",
      perSemester: "đồng/học kỳ",
      perCredit: "đồng/tín chỉ",
      cohortsWithData: "khóa có số liệu",
      sectionIntro: "\n\nBảng ghi học phí theo từng chuyên ngành. Đây là các dòng thuộc nhóm ngành liên quan:",
      askCohort: "\n\nNếu bạn cho biết khóa và chương trình đang học, mình có thể chỉ đúng mức của bạn.",
      askMajor: "\n\nMỗi chương trình có mức riêng theo khóa. Bạn có thể nêu tên ngành và khóa để mình đọc đúng dòng.",
    },
    en: {
      title: "Tuition",
      year: "academic year",
      allCohorts: "cohorts with matching rows in the K27–K31 tables",
      perSemester: "VND/semester",
      perCredit: "VND/credit",
      cohortsWithData: "cohorts with published data",
      sectionIntro: "\n\nThe tuition tables list fees by major. Below are the matching rows in this field:",
      askCohort: "\n\nShare your cohort and program if you want the exact row that applies to you.",
      askMajor: "\n\nEach program has its own rate by cohort. Share your major and cohort for the exact row.",
    },
    ko: {
      title: "등록금",
      year: "학년도",
      allCohorts: "K27–K31 표에 해당 항목이 있는 입학 기수",
      perSemester: "VND/학기",
      perCredit: "VND/학점",
      cohortsWithData: "공시된 기수",
      sectionIntro: "\n\n등록금 표는 전공별로 기재되어 있습니다. 관련 전공 항목은 다음과 같습니다:",
      askCohort: "\n\n입학 기수(예: K29, K30)와 과정을 알려주시면 해당하는 정확한 금액을 안내해 드립니다.",
      askMajor: "\n\n과정과 기수별로 등록금이 다릅니다. 전공명과 기수를 알려주시면 정확한 항목을 확인해 드립니다.",
    },
    zh: {
      title: "学费",
      year: "学年",
      allCohorts: "K27–K31 学费表中有对应记录的入学届别",
      perSemester: "越南盾/学期",
      perCredit: "越南盾/学分",
      cohortsWithData: "已公布数据的届别",
      sectionIntro: "\n\n学费表按具体专业列示，以下为相关专业类别的对应条目：",
      askCohort: "\n\n如果您提供入学届别和培养项目，我可以为您定位对应的具体标准。",
      askMajor: "\n\n不同专业和届别的学费标准不同，请告知您的专业名称和入学届别以便查询准确条目。",
    },
    hi: {
      title: "ट्यूशन फीस",
      year: "शैक्षणिक वर्ष",
      allCohorts: "K27–K31 तालिकाओं में संबंधित बैच",
      perSemester: "VND/सेमेस्टर",
      perCredit: "VND/क्रेडिट",
      cohortsWithData: "प्रकाशित बैच",
      sectionIntro: "\n\nफीस तालिका में प्रत्येक विषय की दर अलग से दी गई है। संबंधित पंक्तियाँ नीचे हैं:",
      askCohort: "\n\nयदि आप अपना बैच और प्रोग्राम बताएँ, तो मैं आपकी सटीक दर बता सकता हूँ।",
      askMajor: "\n\nप्रत्येक प्रोग्राम की फीस बैच के अनुसार अलग होती है। सटीक दर के लिए अपना विषय और बैच बताएँ।",
    },
  } as const;
  const renderCurrent = (lang: keyof typeof currentLabels) => {
    const l = currentLabels[lang];
    const scopeNote = scope.cohort ? "K" + scope.cohort : l.allCohorts;
    const heading = "**" + l.title + (scope.programme ? " " + scope.programme.toUpperCase() : "") + " " + l.year + " " + scope.period + "** (" + scopeNote + "):";
    let body: string[];
    if (scope.cohort || (scope.detail && ordered.length <= 10)) {
      body = ordered.map(item => "• **K" + item.cohort + " · " + item.name + " (" + item.code + ")**: " +
        format(item.semester) + " " + l.perSemester + ", " + format(item.credit) + " " + l.perCredit + " " + cite(item) + ".");
    } else {
      body = codes.map(code => {
        const items = ordered.filter(item => item.code === code).sort((a,b) => a.semester - b.semester);
        const min = items[0], max = items[items.length - 1];
        const byCredit = [...items].sort((a,b) => a.credit - b.credit);
        const lowCredit = byCredit[0], highCredit = byCredit[byCredit.length - 1];
        const range = (lower: number, upper: number) => format(lower) + (lower === upper ? "" : "–" + format(upper));
        const refs = [...new Set([min, max, lowCredit, highCredit].map(cite))].join(" ");
        return "• **" + min.name + " (" + code + ")**: " + range(min.semester, max.semester) +
          " " + l.perSemester + ", " + range(lowCredit.credit, highCredit.credit) + " " + l.perCredit + " (" + l.cohortsWithData + ": " +
          items.map(item => "K" + item.cohort).sort().join(", ") + ") " + refs + ".";
      });
    }
    let premiseNote = "";
    if (scope.claimedAmount && ordered.length === 1) {
      const targetRow = ordered[0];
      const actual = scope.claimedAmount.unit === "credit" ? targetRow.credit : targetRow.semester;
      const unitLabel = scope.claimedAmount.unit === "credit" ? l.perCredit : l.perSemester;
      const matched = scope.claimedAmount.value === actual;
      const claimedFmt = format(scope.claimedAmount.value);
      const notes: Record<keyof typeof currentLabels, string> = matched
        ? {
            vi: `Đúng, mức công bố là **${claimedFmt} ${unitLabel}**.\n\n`,
            en: `Yes, the published rate is **${claimedFmt} ${unitLabel}**.\n\n`,
            ko: `맞습니다. 공시된 금액은 **${claimedFmt} ${unitLabel}**입니다.\n\n`,
            zh: `是的，官方公布标准为 **${claimedFmt} ${unitLabel}**。\n\n`,
            hi: `हाँ, प्रकाशित दर **${claimedFmt} ${unitLabel}** है।\n\n`,
          }
        : {
            vi: `Không đúng mức **${claimedFmt} ${unitLabel}** như bạn nêu. Theo bảng học phí chính thức:\n\n`,
            en: `That is not **${claimedFmt} ${unitLabel}**. According to the published tuition table:\n\n`,
            ko: `문의하신 **${claimedFmt} ${unitLabel}**가 아닙니다. 공식 등록금 표 기준은 다음과 같습니다:\n\n`,
            zh: `并非您提到的 **${claimedFmt} ${unitLabel}**。根据官方学费表：\n\n`,
            hi: `यह **${claimedFmt} ${unitLabel}** नहीं है। आधिकारिक शुल्क तालिका के अनुसार:\n\n`,
          };
      premiseNote = notes[lang];
    }
    return premiseNote + heading + (bySection.length ? l.sectionIntro : "") + "\n\n" + body.join("\n") + (scope.cohort ? "" :
      scope.detail ? l.askCohort : l.askMajor);
  };
  const viContent = renderCurrent("vi");
  return {
    status: "answered",
    reason: "structured_tuition_current",
    webStatus: "not_needed",
    content: viContent,
    localizedContent: {
      en: renderCurrent("en"),
      "en-GB": renderCurrent("en"),
      "en-AU": renderCurrent("en"),
      ko: renderCurrent("ko"),
      zh: renderCurrent("zh"),
      hi: renderCurrent("hi"),
    },
    citations: [...cited.values()].map(({source,cohort,id}) => tuitionCitation(source,id,cohort,scope.period)),
    retrieval: [...cited.values()].map(({source}) => ({chunkId:source.chunkId,score:source.score})),
  };
}

export async function currentTuitionAnswer(question: string, today: string) {
  const scope = currentTuitionScope(question, today);
  if (!scope) return null;
  return currentTuitionTableAnswer(scope, await tuitionCatalogueEvidence(scope.period, scope.cohort, Boolean(scope.programme || scope.detail)));
}

export function maximumTuitionScope(question: string, history: Turn[], today: string) {
  const q = normalize(question);
  const previous = history.findLast(turn => turn.role === "user")?.content ?? "";
  const maximum = /\b(?:toi da|max(?:imum)?|(?:19|20)\s*(?:tin(?: chi)?|credits?))\b/;
  const credits = /\b(?:tin(?: chi)?|credits?|dang ky|enrol(?:l)?|register)\b/;
  const fee = /\b(?:hoc phi|chi phi|tien|dong|ton|mat|tuition|cost|fee|pay)\b/;
  if (!maximum.test(q) || !credits.test(q) ||
      (!fee.test(q) && !(tuitionQuestion(previous) && /\bbao nhieu\b/.test(q))) ||
      /\b(?:hoc lai|cai thien|he|phu thu|mien giam|hoc bong|hoan|phat|retake|summer|discount|refund)\b/.test(q)) return null;

  const normalizedPeriod = (text: string) => text.match(/\b20\d{2}\s*[-–/]\s*20\d{2}\b/)?.[0].replace(/\s/g, "").replace(/[–/]/g, "-");
  const period = normalizedPeriod(q);
  if ((period && period !== referencePeriod) || (!period && /\b20\d{2}\b/.test(q))) return null;
  const terms = [...q.matchAll(/\b(?:hoc k[yi]|hk|semester|term)\s*(ii|i|2|1)\b/g)]
    .map(match => match[1] === "ii" || match[1] === "2" ? 2 : 1);
  if (new Set(terms).size > 1) return null;

  const codes = questionMajorCodes(question);
  if (codes.length > 1) return null;
  const cleaned = q.replace(/\b\d{3}(?:\s*\([a-z]+\))?(?!\d)/g, " ")
    .replace(/\b(?:dang k[y i]|dang ky|dang ki|ghi danh|toi da|max(?:imum)?|(?:19|20)\s*(?:tin chi|tin|credits?)|so tin chi|tin chi|tin|hoc (?:ky|ki)\s*(?:ii|i|2|1)|(?<!dang\s+|chu\s+)k[yi]\s*(?:ii|i|2|1)|hk\s*[12]|semester\s*[12]|term\s*[12]|tong(?: cong)?|chi phi|tong tien|tien|tinh|dong|mat|ton|vay|neu|thi|khi|cho|muc|ma(?: chuyen nganh)?|hoc phi|tuition|register|credits?|cost|pay|fee|how much)\b/g, " ")
    .replace(/\s+/g, " ");
  const direct = currentTuitionScope("Học phí " + cleaned, today);
  const priorCodes = questionMajorCodes(previous);
  const carriedHistory = !tuitionQuestion(previous) ? tuitionFollowUp("còn học phí thì sao", history) : null;
  const priorSourceText = tuitionQuestion(previous) ? previous : (carriedHistory ?? "");
  const effectivePriorCodes = questionMajorCodes(priorSourceText);
  const priorScope = priorSourceText && effectivePriorCodes.length <= 1
    ? currentTuitionScope(priorSourceText.replace(/\b\d{3}(?:\s*\([a-z]+\))?(?!\d)/gi, " "), today)
    : null;
  if (!direct) return null;
  const hasNewMajor = !!(direct.detail || direct.programme || codes.length);
  const code = codes[0] ?? (hasNewMajor || !priorScope ? undefined : (priorCodes[0] ?? effectivePriorCodes[0]));
  const scope = {
    ...direct,
    cohort: direct.cohort ?? priorScope?.cohort,
    programme: hasNewMajor ? direct.programme : priorScope?.programme,
    standardOnly: Boolean(hasNewMajor ? direct.standardOnly : priorScope?.standardOnly),
    detail: code ? "" : hasNewMajor ? direct.detail : priorScope?.detail ?? "",
    code,
  };
  if (!scope.cohort || (!scope.detail && !scope.code)) return null;
  return { scope, terms: terms.length ? [...new Set(terms)] : today < "2026-12-09" ? [1] : [1, 2] };
}

export async function maximumRegistrationTuitionAnswer(question: string, history: Turn[], today: string) {
  const request = maximumTuitionScope(question, history, today);
  if (!request) return null;
  const { scope, terms } = request;
  const limits = terms.flatMap(term =>
    retrieveCuratedSources(`Đăng ký học phần tối đa bao nhiêu tín chỉ học kỳ ${term} năm học ${scope.period}`, [], today)
      .filter(source => source.chunkId === `curated:reg-notice-hk${term}-2627`),
  );
  if (limits.length !== terms.length) return null;
  const rows = await tuitionCatalogueEvidence(scope.period, scope.cohort, true);
  return currentTuitionTableAnswer(scope, rows, limits);
}
