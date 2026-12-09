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
