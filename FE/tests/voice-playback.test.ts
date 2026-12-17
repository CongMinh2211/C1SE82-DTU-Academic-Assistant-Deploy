import test from "node:test";
import assert from "node:assert/strict";
import { matchingVoice, shouldAutoPlay, speechLanguage, speechText, splitSpeechChunks } from "../lib/voice-playback";

test("văn bản đọc bỏ URL dài và số trích dẫn nhưng không sửa bản gốc", () => {
  const original = "Xem học phí [1] tại https://mydtu.duytan.edu.vn/";
  assert.equal(speechText(original), "Xem học phí tại");
  assert.match(original, /\[1\]/);
});
test("chọn ngôn ngữ đọc theo nội dung và tùy chọn dự phòng", () => {
  assert.equal(speechLanguage("Học phí bao nhiêu?", "en"), "vi-VN");
  assert.equal(speechLanguage("Where is my class?", "en"), "en-US");
  assert.equal(speechLanguage("नमस्ते", "vi"), "hi-IN");
  assert.equal(speechLanguage("ế ộ", "en"), "vi-VN");
  assert.equal(speechLanguage("học".normalize("NFD"), "en"), "vi-VN");
});

test("chọn đúng giọng theo ngôn ngữ và ưu tiên giọng tự nhiên", () => {
  const voices = [{ lang: "en-US", name: "Default EN" }, { lang: "vi_VN", name: "Standard VI" }, { lang: "vi-VN", name: "Microsoft HoaiMy Online (Natural)" }, { lang: "hi-IN", name: "Default HI" }];
  assert.equal(matchingVoice(voices, "vi-VN")?.name, "Microsoft HoaiMy Online (Natural)");
  assert.equal(matchingVoice(voices, "hi-IN")?.lang, "hi-IN");
  assert.equal(matchingVoice([{ lang: "en-US" }], "vi-VN"), undefined);
});

test("chia nhỏ đoạn đọc dài mà không làm mất chữ", () => {
  const long = "Sinh viên K29 muốn đăng ký học đồng thời cần đáp ứng điều kiện điểm trung bình tích lũy theo quy chế đào tạo tín chỉ. Nếu điểm từ 2,50 trở lên, bạn có thể nộp hồ sơ đúng thời hạn quy định tại cổng thông tin myDTU hoặc liên hệ trực tiếp cố vấn học tập để được hướng dẫn chi tiết từng bước!";
  const chunks = splitSpeechChunks(long, 110);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((chunk) => chunk.length <= 110));
  assert.equal(chunks.join(" "), long);
  assert.deepEqual(splitSpeechChunks("   "), []);
});

test("chỉ đọc lượt voice mới đã hoàn tất, không phát lại lịch sử", () => {
  assert.equal(shouldAutoPlay(true,false,"new","new","answered"),true);
  assert.equal(shouldAutoPlay(true,false,"new","old","answered"),false);
  assert.equal(shouldAutoPlay(true,true,"new","new","answered"),false);
  assert.equal(shouldAutoPlay(true,false,"new","new","processing"),false);
  assert.equal(shouldAutoPlay(false,false,"new","new","answered"),false);
});

test("nhận diện chuẩn 5 ngôn ngữ đọc kể cả khi chứa tên ngành/tài liệu tiếng Việt", () => {
  assert.equal(
    speechLanguage("등록금 학년도 2026-2027 (K30): K30 · Công nghệ Phần mềm (102): 17.600.000 VND/학기 [1].", "vi"),
    "ko-KR",
  );
  assert.equal(
    speechLanguage("学费 CMU 学年 2026-2027 (K29): K29 · Công nghệ Phần mềm chuẩn CMU (102(CMU)): 17.600.000 越南盾/学期 [1].", "vi"),
    "zh-CN",
  );
  assert.equal(
    speechLanguage("Tuition CMU academic year 2026-2027 (K29): K29 · Công nghệ Phần mềm chuẩn CMU (102(CMU)): 17.600.000 VND/semester, 1.100.000 VND/credit [1].", "vi"),
    "en-US",
  );
  assert.equal(
    speechLanguage("Open the myDTU portal and sign in. Under “Học tập” (Study), open “Chương trình học” (Program of Study) to register for courses [1].", "vi"),
    "en-US",
  );
  assert.equal(
    speechLanguage("ट्यूशन फीस CMU शैक्षणिक वर्ष 2026-2027 (K29): K29 · Công nghệ Phần mềm chuẩn CMU [1].", "vi"),
    "hi-IN",
  );
});

test("chuẩn hóa văn bản đọc tiếng Việt tự nhiên cho học phí, ngày, viết tắt DTU và số điện thoại", () => {
  const raw = "**Lịch GDQP-AN K29** (28/12/2026 – 23/01/2027) năm học 2026-2027:\n• Tiền ăn: 70.000đ/ngày, học phí 1.100.000 đồng/tín chỉ [1].\n• Liên hệ P.124 hoặc SĐT 0904 235 945 qua [Hồ sơ gốc](https://is.duytan.edu.vn/x).";
  const spoken = speechText(raw, "vi-VN");
  assert.match(spoken, /Giáo dục quốc phòng an ninh/);
  assert.match(spoken, /từ ngày 28\/12\/2026 đến ngày 23\/01\/2027/);
  assert.match(spoken, /2026 đến 2027/);
  assert.match(spoken, /đồng mỗi ngày/);
  assert.match(spoken, /đồng mỗi tín chỉ/);
  assert.match(spoken, /phòng 124/);
  assert.match(spoken, /Số điện thoại 0 9 0 4, 2 3 5, 9 4 5/);
  assert.match(spoken, /Hồ sơ gốc/);
  assert.doesNotMatch(spoken, /https?:|\[1\]|\*\*/);
});

test("chia đoạn đọc dài bằng tiếng Trung và Hindi theo dấu câu bản địa", () => {
  const zh = "第一句介绍杜维新大学软件工程专业的学费标准和每学期收费细则。第二句说明学生可以通过学校门户系统查询具体的选课安排和截止时间。第三句提醒国际学生注意保留缴费凭证并核对个人学籍信息。";
  const chunks = splitSpeechChunks(zh, 45);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((chunk) => chunk.length <= 45));
});
