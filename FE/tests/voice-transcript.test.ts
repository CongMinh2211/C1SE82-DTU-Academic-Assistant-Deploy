import { test } from "node:test";
import assert from "node:assert/strict";
import { appendVoiceTranscript, readVoiceTranscript } from "../lib/voice-transcript";
import { isVoiceLanguage, speechLanguages } from "../lib/voice-language";

test("kết quả tạm đổi hoặc biến mất mà không đi vào phần đã xác nhận", () => {
  const result = (transcript: string, isFinal: boolean) => ({ 0: { transcript }, isFinal });
  const first = result("học phí", true);
  assert.deepEqual(readVoiceTranscript([first, result("K20", false)]), { final: "học phí", preview: "học phí K20" });
  assert.deepEqual(readVoiceTranscript([first, result("K29", false)]), { final: "học phí", preview: "học phí K29" });
  assert.deepEqual(readVoiceTranscript([first]), { final: "học phí", preview: "học phí" });
  assert.deepEqual(readVoiceTranscript([first, result("K29", true)]), { final: "học phí K29", preview: "học phí K29" });
});

test("nối đúng vào nội dung đang gõ và giữ nguyên chữ, dấu câu và giới hạn", () => {
  assert.equal(appendVoiceTranscript("  Em hỏi:\n", "mã CMU-SE 450"), "  Em hỏi:\nmã CMU-SE 450");
  assert.equal(appendVoiceTranscript("怎么", "选课？"), "怎么选课？");
  assert.equal(appendVoiceTranscript("", "请 问 CMU-SE 450 怎 么 选 课 ？"), "请问 CMU-SE 450 怎么选课？");
  assert.equal(appendVoiceTranscript("마감일", "알려 주세요."), "마감일 알려 주세요.");
  assert.equal(appendVoiceTranscript("आवेदन कब", "जमा होगा?"), "आवेदन कब जमा होगा?");
  assert.equal(appendVoiceTranscript("abc", "12345", 6), "abc 12");
  assert.equal(appendVoiceTranscript("", "A😀", 2), "A");
  assert.equal(appendVoiceTranscript("unchanged", ""), "unchanged");
});

test("mic chọn được đủ các locale và chế độ tự nhận diện", () => {
  assert.equal(isVoiceLanguage("auto"), true);
  assert.equal(isVoiceLanguage("constructor"), false);
  assert.deepEqual(Object.values(speechLanguages).map(item => item.locale), [
    "vi-VN",
    "en-US",
    "en-GB",
    "en-AU",
    "th-TH",
    "ja-JP",
    "lo-LA",
    "hi-IN",
    "ko-KR",
    "zh-CN",
  ]);
});
