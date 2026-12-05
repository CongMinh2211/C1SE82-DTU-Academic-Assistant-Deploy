import assert from "node:assert/strict";
import test from "node:test";
import { diagnoseAnswer } from "../answer-diagnostic";
import { examQuery, resolveExamQuestion } from "../rag/exam-query";
import { answerScopedExam } from "../rag/scoped-exam";

const question = "Lịch thi chính thức MGT 403Q học kỳ I năm học 2026-2027";
const query = examQuery(question)!;
const source = (phase: number, course = "MGT 403", pages = [{ page: 1, text: [
  "| STT | Mã môn | Khối thi | Ngày thi | Giờ thi | Phòng thi |",
  "| --- | --- | --- | --- | --- | --- |",
  `| 1 | ${course} | Q | 08/12/2026 | 13h30 | 502G |`,
].join("\n") }]) => ({
  document_id: `schedule-${phase}`, revision_id: `revision-${phase}`,
  url: `https://pdaotao.duytan.edu.vn/fixtures/lich-thi-${phase}.pdf`,
  title: `Lịch thi chính thức HK I 2026-2027 – giai đoạn ${phase}`,
  scope: "Lịch thi kết thúc học phần", mime: "application/pdf", version: 1, pages,
});

test("find the exact class in the earlier phase of the same semester", () => {
  const result = answerScopedExam(query, [source(2, "MGT 410"), source(1)]);
  assert.equal(result.status, "answered");
  assert.match(result.content, /08\/12\/2026, 13h30.*giai đoạn 1.*502G/);
  assert.equal(result.citations[0].revisionId, "revision-1");
});

test("a missing phase, a checked phase and an unreadable file have different outcomes", () => {
  const noSource = answerScopedExam({ ...query, phase: "1" }, []);
  assert.equal(noSource.diagnostic?.kind, "source_missing");
  assert.match(noSource.diagnostic?.missing ?? "", /giai đoạn 1/);
  const onlySecond = answerScopedExam(query, [source(2, "MGT 410")]);
  assert.equal(onlySecond.diagnostic?.kind, "source_missing");
  assert.match(onlySecond.content, /chưa thấy MGT 403.*\[1\]/);
  assert.match(onlySecond.diagnostic?.missing ?? "", /giai đoạn 1/);
  const checked = answerScopedExam({ ...query, phase: "2" }, [source(2, "MGT 410")]);
  assert.equal(checked.diagnostic?.kind, "not_listed");
  assert.match(checked.diagnostic?.missing ?? "", /giai đoạn 1/);
  assert.equal(checked.citations[0].revisionId, "revision-2");
  const unreadable = answerScopedExam({ ...query, phase: "2" }, [source(2, "", [{ page: 2, text: "" }])]);
  assert.equal(unreadable.diagnostic?.kind, "lookup_failed");
  assert.doesNotMatch(unreadable.content, /chưa thấy MGT 403/);
  const alternative = answerScopedExam({ ...query, phase: "2" }, [source(2, "MGT 410"), source(1)]);
  assert.equal(alternative.diagnostic?.kind, "partial");
  assert.match(alternative.content, /giai đoạn khác.*\s+.*giai đoạn 1/);
  const unspecified = answerScopedExam({ ...query, phase: "2" }, [{ ...source(1), title: "Lịch thi chính thức HK I 2026-2027 tuần 19–20" }]);
  assert.equal(unspecified.diagnostic?.kind, "partial");
  assert.match(unspecified.content, /chưa tìm thấy tài liệu xác nhận tên đợt.*giai đoạn 2/);
  assert.match(unspecified.content, /13h30.*bảng chưa ghi giai đoạn/);
  assert.match(unspecified.diagnostic?.scope ?? "", /MGT 403, lớp\/khối Q/);
});

test("a follow-up adding a phase keeps the class supplied in a separate turn", () => {
  const history = [
    { role: "user", content: "Lịch thi MGT 403 học kỳ 1 năm học 2026-2027" },
    { role: "user", content: "Lớp Q" },
  ];
  const resolved = examQuery(resolveExamQuestion("Còn giai đoạn 2?", history)!);
  assert.deepEqual(resolved, { course: "MGT 403", group: "Q", semester: "1", year: "2026–2027", phase: "2" });
});

test("a provider failure or rejected draft is distinct from missing sources", () => {
  const answer = { status: "insufficient", citations: [], retrieval: [], webStatus: "fetched", content: "" };
  assert.equal(diagnoseAnswer({ ...answer, reason: "provider_unavailable_sources_shown" })?.kind, "ai_unavailable");
  assert.equal(diagnoseAnswer({ ...answer, reason: "grounding_rejected" })?.kind, "answer_unverified");
  assert.equal(diagnoseAnswer({ ...answer, reason: "no_evidence", webStatus: "unavailable" })?.kind, "lookup_failed");
  assert.equal(diagnoseAnswer({ ...answer, reason: "no_evidence" })?.kind, "source_missing");
});

test("a weekly lookup distinguishes the missing class from a confirmed later exam", () => {
  const early = {
    ...source(1),
    title: "Lịch thi KTHP chính thức HK I 2026-2027 tuần 09--10",
    pages: [{ page: 1, text: "[Sheet THI | Hàng 5] STT (A5): 1 | Mã môn (G5): MGT 403 | Khối thi (J5): Y | Ngày thi (C5): 07/10/2026 | Giờ thi (D5): 18h00\n[Sheet THI | Hàng 6] STT (A6): 2 | Mã môn (G6): IMD-I 508 | Khối thi (J6): A | Ngày thi (C6): 07/10/2026 | Giờ thi (D6): 15h30\n[Sheet THI | Hàng 7] STT (A7): Ghi chú: | Ngày thi (C7): Xem myDTU" }],
  };
  const later = { ...source(2), title: "Lịch thi KTHP chính thức HK I 2026-2027 tuần 19–20" };
  const checked = answerScopedExam({ ...query, weeks: "09–10" }, [early, later]);
  assert.equal(checked.diagnostic?.kind, "partial");
  assert.match(checked.content, /chưa thấy MGT 403, lớp\/khối Q trong lịch tuần 09–10/);
  assert.match(checked.content, /08\/12\/2026, 13h30.*tuần 19–20/);
  assert.doesNotMatch(checked.content, /07\/10\/2026/);
  assert.deepEqual(checked.citations.map(citation => citation.revisionId), ["revision-1", "revision-2"]);
  const found = answerScopedExam({ ...query, group: "Y", weeks: "09–10" }, [early, later]);
  assert.equal(found.status, "answered");
  assert.match(found.content, /07\/10\/2026, 18h00.*tuần 09–10/);
  assert.equal(found.citations.length, 1);
});

test("a natural follow-up reports whether the published exam date has passed", () => {
  const history = [{ role: "user", content: question }];
  const follow = examQuery(resolveExamQuestion("vậy môn này thi rồi hả?", history)!);
  assert.equal(follow?.elapsed, true);
  assert.equal(follow?.group, "Q");
  assert.equal(follow?.year, "2026–2027");
  assert.equal(resolveExamQuestion("môn này thi rồi hả?", [...history, {role:"user",content:"Học phí năm nay?"}]), null);
  assert.match(answerScopedExam(follow!, [source(1)], false, "2026-12-05").content, /Ca thi còn sắp tới.*08\/12\/2026/);
  assert.match(answerScopedExam(follow!, [source(1)], false, "2026-12-08").content, /Lịch ghi thi hôm nay/);
  const passed = answerScopedExam(follow!, [source(1)], false, "2026-12-09");
  assert.match(passed.content, /Ngày thi theo lịch đã qua.*08\/12\/2026/);
  assert.match(passed.content, /Lịch công bố cho biết ca được xếp/);
  assert.equal(passed.citations.length, 1);
});
