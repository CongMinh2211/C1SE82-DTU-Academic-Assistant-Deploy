import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

// The fixture checks reviewed answers without sending historical messages to a model.
process.env.APP_DATA_DIR = await mkdtemp(path.join(tmpdir(), "dtu-chat-eval-"));
process.env.DATABASE_URL = "";
process.env.DATABASE_URL_UNPOOLED = "";
const { answerQuestion } = await import("../BE/rag/answer");
const { reviewedDtuAnswer } = await import("../BE/rag/reviewed-dtu-answer");

const cases = [
  { question: "bạn có chức năng gì", status: "conversation", patterns: [/học vụ/i, /soạn email/i, /mydtu/i] },
  { question: "viết mail gửi thầy mận xin học cap1", status: "conversation", patterns: [/Kính gửi thầy Mận/, /Capstone 1/, /\[Mã sinh viên\]/] },
  { question: "email thầy thái", status: "clarification", patterns: [/họ tên đầy đủ/, /khoa/] },
  { question: "số điện thoại thầy minh", status: "clarification", patterns: [/họ tên đầy đủ/, /khoa/] },
  { question: "giám đốc PSU", status: "answered", patterns: [/Lưu Thị Thu Hương/, /Trưởng chương trình Quản lý Kinh tế/], source: "https://is.duytan.edu.vn/international-school/2-luu-thi-thu-huong" },
  { question: "Giảng viên Khoa Đào tạo Quốc tế DTU gồm những ai?", status: "answered", patterns: [/Nguyễn Đức Mận/, /danh bạ/i], source: "https://is.duytan.edu.vn/international-school" },
  { question: "Lịch thi môn architecture", status: "answered", patterns: [/Khoa Kiến trúc/, /mã môn và lớp/], source: "https://pdaotao.duytan.edu.vn/EXAM_LIST/Default.aspx?lang=VN" },
  { question: "đồ án capstone 1", status: "answered", patterns: [/3 tín chỉ/, /CMU/], source: "https://is.duytan.edu.vn/chuong-trinh-cmu/software-engineering/mo-ta-mon-hoc4dtup/mo-ta-mon-hoc-b09" },
  { question: "Sinh viên muốn làm Khóa luận tốt nghiệp (KLTN) hoặc Đồ án tốt nghiệp (ĐATN) thì cần điều kiện gì?", status: "answered", patterns: [/2,00/, /3,20/, /5%/, /12\/2026/], source: "https://pdaotao.duytan.edu.vn/uploads/Mark/KE%20HOACH%20TOT%20NGHIEP%20THANG%2012-2026_1.pdf", asOf: "2026-12-04" },
] as const;

for (const item of cases) {
  const start = performance.now();
  try {
    const answer = "asOf" in item
      ? reviewedDtuAnswer(item.question, item.asOf)
      : await answerQuestion(item.question, [], false, AbortSignal.timeout(5000));
    if (!answer) throw new Error("Expected a reviewed answer");
    const sourceMatches = "source" in item
      ? answer.citations.some(citation => citation.url === item.source) && /\[1\]/.test(answer.content)
      : answer.citations.length === 0 && !/[\w.]+@[\w.]+|\d{9,}/.test(answer.content);
    const checks = {
      status: answer.status === item.status,
      content: item.patterns.every(pattern => pattern.test(answer.content)),
      source: sourceMatches,
    };
    if (!Object.values(checks).every(Boolean)) process.exitCode = 1;
    console.log(JSON.stringify({ question: item.question, expected: item.status, actual: answer.status, checks, latencyMs: Math.round(performance.now() - start) }));
  } catch (error) {
    process.exitCode = 1;
    console.log(JSON.stringify({ question: item.question, error: error instanceof Error ? error.name : "UnknownError", latencyMs: Math.round(performance.now() - start) }));
  }
}
