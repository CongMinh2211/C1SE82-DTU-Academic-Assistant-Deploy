import test from "node:test";
import assert from "node:assert/strict";
import {
  detectFallbackContactLocale,
  detectFallbackDepartment,
  shouldShowFallbackContact,
} from "../features/chat/fallback-contact";

test("shouldShowFallbackContact shows DTU contact guidance on no-source diagnostics", () => {
  for (const kind of ["source_missing", "source_gap", "answer_unverified", "not_listed", "partial", "lookup_failed"] as const) {
    assert.equal(
      shouldShowFallbackContact(
        { status: "insufficient", diagnostic: { kind }, citations: [] },
        "Mình chưa tìm thấy nguồn đủ tin cậy cho phạm vi bạn hỏi trong các nguồn đã tra.",
      ),
      true,
      `expected contact guidance for diagnostic kind=${kind}`,
    );
  }
  assert.equal(
    shouldShowFallbackContact(
      { status: "insufficient", citations: [] },
      "Mình chưa tìm thấy nguồn phù hợp.",
    ),
    true,
  );
});

test("shouldShowFallbackContact hides contact block when citations exist, system error, documentOnly, or already included", () => {
  assert.equal(
    shouldShowFallbackContact(
      { status: "answered", citations: [] },
      "Câu trả lời bình thường.",
    ),
    false,
  );
  assert.equal(
    shouldShowFallbackContact(
      { status: "insufficient", diagnostic: { kind: "source_missing" }, citations: [{ id: "1" } as never] },
      "Mình chưa tìm thấy đầy đủ [1].",
    ),
    false,
  );
  assert.equal(
    shouldShowFallbackContact(
      { status: "insufficient", diagnostic: { kind: "ai_unavailable" }, citations: [] },
      "Dịch vụ AI tạm gián đoạn.",
    ),
    false,
  );
  assert.equal(
    shouldShowFallbackContact(
      { status: "insufficient", diagnostic: { kind: "source_missing" }, citations: [] },
      "Mình chưa tìm thấy nguồn.",
      true,
    ),
    false,
  );
  assert.equal(
    shouldShowFallbackContact(
      { status: "insufficient", diagnostic: { kind: "source_missing" }, citations: [] },
      "Bạn vui lòng liên hệ cố vấn học tập hoặc gọi 0236 2 243 775.",
    ),
    false,
  );
});

test("detectFallbackDepartment matches explicitly named faculties safely", () => {
  assert.equal(detectFallbackDepartment("Học phí Khoa Đào tạo Quốc tế K32 bao nhiêu?")?.name, "Khoa Đào tạo Quốc tế");
  assert.equal(detectFallbackDepartment("Cho hỏi lịch thi Khoa Y học kỳ 2")?.name, "Khoa Y");
  assert.equal(detectFallbackDepartment("Khoa yêu cầu nộp đơn gì?"), null);
  assert.equal(detectFallbackDepartment("Thầy Nguyễn Đức Mận dạy môn gì?"), null);
});

test("detectFallbackContactLocale picks the right language for multilingual no-source replies", () => {
  assert.equal(
    detectFallbackContactLocale("Học phí K35 bao nhiêu?", "Mình chưa tìm thấy nguồn đủ tin cậy.", "vi"),
    "vi",
  );
  assert.equal(
    detectFallbackContactLocale("What is K35 tuition?", "I could not find a published document.", "vi"),
    "en",
  );
  assert.equal(
    detectFallbackContactLocale("ค่าเทอม K35 เท่าไหร่", "ไม่พบเอกสารที่เผยแพร่แล้ว", "vi"),
    "th",
  );
  assert.equal(
    detectFallbackContactLocale("K35の学費はいくらですか？", "該当する公開資料が見つかりませんでした。", "vi"),
    "ja",
  );
  assert.equal(
    detectFallbackContactLocale("ຄ່າຮຽນ K35 ເທົ່າໃດ?", "ບໍ່ພົບເອກະສານ", "vi"),
    "lo",
  );
  assert.equal(
    detectFallbackContactLocale("K35 등록금이 얼마인가요?", "공개 문서를 찾지 못했습니다.", "vi"),
    "ko",
  );
  assert.equal(
    detectFallbackContactLocale("K35学费是多少？", "未找到资料。", "vi"),
    "zh",
  );
});
