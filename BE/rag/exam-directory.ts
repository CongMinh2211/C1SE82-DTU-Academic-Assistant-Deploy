// Mục đích file: Trả đường dẫn danh sách thi chính thức cho câu hỏi tìm nơi tra cứu; không đoán lịch cá nhân.
import { normalize } from "./parser";
import { isEnglish } from "./dialogue";
import { examQuery, examScope } from "./exam-query";
import type { Citation } from "@/lib/contracts";
import type { Answer } from "./answer";

const semesterTwoSources = [
  { url: "https://files01.duytan.edu.vn/svruploads/sca-duytan/639137013523426242-lich-thi-kthp-hk-ii-2025-2026-tuan-41-42-chinh-thuc.xlsx", title: "Bảng lịch thi chính thức HK II 2025–2026, tuần 41–42", section: "Sheet THI", quote: "Ca thi trong bảng từ 18 đến 31/05/2026." },
  { url: "https://khoamarketing.duytan.edu.vn/thoi-khoa-bieu-lich-thi/lich-thi-kthp-hk-ii-2025-2026-tuan-41-42-dieu-rmczp", title: "Điều chỉnh lịch thi tuần 41–42 ngày 12/05/2026 – DTU", section: "File đính kèm", quote: "Bảng điều chỉnh 120526.xlsx" },
  { url: "https://khoamarketing.duytan.edu.vn/thoi-khoa-bieu-lich-thi/lich-thi-kthp-hk-ii-2025-2026-tuan-41-42-dieu-ng45a", title: "Điều chỉnh phòng thi tuần 41–42 ngày 28/05/2026 – DTU", section: "File đính kèm", quote: "Bảng điều chỉnh phòng 280526.xlsx" },
];

function archivedSemesterTwo(question: string) {
  const text = normalize(question);
  if (!/\blich thi\b/.test(text) || examQuery(question) || /\b(?:gdtc|gdqp|thi tot nghiep|phuc khao|hoan thi|thi ghep)\b/.test(text)) return false;
  const term = examScope(question);
  return term.semester === "2" && (!term.weeks || term.weeks === "41–42") && !term.phase &&
    (term.year === "2025–2026" || (!term.year && /\bnam 2026\b/.test(text)));
}

export function semesterExamOverview(question: string, previousQuestion?: string): Answer | null {
  const text = normalize(question).trim().replace(/[?.!]+$/, "");
  const wantsAdjustment = /^(?:con |co )?(?:ban |file |lich )?dieu chinh(?: phong thi| lich thi)?(?: o dau| khong| thi sao)?$/.test(text);
  if (!archivedSemesterTwo(question) && !(wantsAdjustment && previousQuestion && archivedSemesterTwo(previousQuestion))) return null;
  const citations: Citation[] = semesterTwoSources.map((source, index) => ({
    ...source, id: String(index + 1), chunkId: "web:" + source.url, documentId: "web", revisionId: "web",
    version: 1, page: 1, pageEnd: 1, scope: "Học kỳ II năm học 2025–2026, tuần 41–42.", sourceTier: "official",
  }));
  const adjustments = "DTU công bố **bản điều chỉnh lịch ngày 12/05** [2] và **bản điều chỉnh phòng ngày 28/05/2026** [3]. Khi tra một môn, đối chiếu cùng mã môn và khối trong các bản này.";
  return {
    status: "answered", reason: "official_exam_overview", webStatus: "not_needed", retrieval: [], citations,
    content: wantsAdjustment
      ? adjustments + " Bảng lịch chính thức để đối chiếu ở [1]."
      : "Nếu bạn hỏi đợt thi diễn ra năm 2026, DTU công bố **lịch thi học kỳ II năm học 2025–2026, tuần 41–42**. Bảng chính thức có các ca **18–31/05/2026** [1].\n\n" + adjustments +
        "\n\nNếu bạn hỏi học kỳ II **2026–2027**, đó là kỳ khác. Bạn có thể nêu năm học để mình tra đúng đợt.",
  };
}

// Chỉ dẫn đến trang tra cứu, không suy đoán lịch thi hay dữ liệu cá nhân.
export function examDirectoryAnswer(question: string): Answer | null {
  const q = normalize(question);
  const english = isEnglish(question);
  const exam = /\b(?:lich thi|danh sach thi|exam(?:ination)?s?\s+(?:schedule|timetable|list)|(?:schedule|timetable|list)\s+(?:of\s+|for\s+)?(?:exams?|examinations?))\b/.test(q);
  const lookup = /\b(?:o dau|xem|coi|tra cuu|link|duong dan|where|view|find|check|access)\b/.test(q);
  // “Architecture” alone can be a faculty or a subject name.
  const architecture = /^(?:lich thi|lich thi mon) (?:architecture|architectural|architectual|kien truc)[?.! ]*$/.test(q);
  // Trả đường dẫn tra cứu, không suy ra ngày, giờ hoặc lịch cá nhân.
  const asksSpecificTime = /\b(?:khi nao|luc nao|ngay|thoi gian|may gio|when|what\s+(?:date|time)|which\s+day)\b/.test(q);
  if (!exam || (!lookup && !architecture) || asksSpecificTime)
    return null;
  const url = "https://pdaotao.duytan.edu.vn/EXAM_LIST/Default.aspx?lang=VN";
  return {
    status: "answered",
    content: architecture
      ? "Nếu bạn đang tìm lịch thi của Khoa Kiến trúc, mở trang Danh Sách Thi của Ban Đào tạo rồi chọn kỳ thi và học phần đang học [1]. Nếu «Architecture» là tên một học phần, bạn gửi mã môn và lớp để mình tra đúng ca thi nhé."
      : english
      ? `You can check the DTU Academic Affairs exam list here: ${url} [1]\n\nSelect the relevant course or exam list. The page is in Vietnamese; check your course and exam period.`
      : `Bạn có thể xem danh sách thi trên trang Danh Sách Thi của Ban Đào tạo DTU: ${url} [1]\n\nChọn môn hoặc danh sách phù hợp để kiểm tra thông tin.`,
    citations: [
      {
        id: "1",
        chunkId: `web:${url}`,
        documentId: "web",
        revisionId: "web",
        title: "Danh Sách Thi - Ban Đào tạo DTU",
        version: 1,
        page: 1,
        pageEnd: 1,
        section: "Danh Sách Thi",
        quote: "Danh Sách Thi",
        scope: "Trang danh sách thi công khai; sinh viên cần đối chiếu môn và kỳ thi.",
        url,
        retrievedAt: "2026-10-28T00:00:00+07:00",
        sourceTier: "official",
      },
    ],
    retrieval: [],
    reason: "official_exam_directory",
    webStatus: "not_needed",
  };
}
