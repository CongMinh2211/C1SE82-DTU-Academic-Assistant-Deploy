import assert from "node:assert/strict";
import test from "node:test";
import { reviewedDtuAnswer } from "../rag/reviewed-dtu-answer";
import { academicForms } from "../../FE/lib/academic-forms";

test("student form lookups cite the matching official PDF and page", () => {
  const cases = [
    ["xin giấy xác nhận đang học", "certificate", 3],
    ["xac nhan dang hoc tra no", "certificate-retake", 1],
    ["xin mẫu in bảng điểm ở đâu", "transcript", 1],
    ["mau don chuyen lop hoc phan", "course", 5],
    ["rút bớt học phần", "course", 4],
    ["phuc khao bai thi", "exam-review", 1],
  ] as const;
  for (const [question, id, page] of cases) {
    const answer = reviewedDtuAnswer(question);
    assert.equal(answer?.status, "answered", question);
    assert.equal(answer?.citations[0].url, academicForms.find((form) => form.id === id)?.url);
    assert.equal(answer?.citations[0].page, page);
    assert.match(answer?.content ?? "", /\[1\]/);
  }
});

test("form lookup defers questions about deadlines or another exam scope", () => {
  for (const question of ["Hạn chót phúc khảo bài thi?", "Phúc khảo tuyển sinh", "Xin bảng điểm và phúc khảo bài thi"]) {
    assert.equal(reviewedDtuAnswer(question), null, question);
  }
});
