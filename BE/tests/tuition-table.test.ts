// Mục đích file: Kiểm thử: Giữ đúng dữ liệu từng dòng học phí, khóa, mã và đơn vị.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseConsolidated, chunkPages } from "../../BE/rag/parser";
import {
  tuitionCatalogueAnswer,
  tuitionTableAnswer,
  tuitionLookupSpec,
  currentTuitionScope,
  currentTuitionTableAnswer,
} from "../../BE/rag/tuition";
import type { Evidence } from "../../BE/rag/retrieve";
import { canonicalAcademicQuestion } from "../../BE/rag/academic-query-language";
import { tuitionFollowUp } from "../../BE/rag/context";
const sources = parseConsolidated(
  await readFile("knowledge/originals/Tailieu_AI_Tong_hop.txt", "utf8"),
);
const corpus: Evidence[] = [];
for (const source of sources.slice(3))
  for (const chunk of await chunkPages(
    source.pages,
    source.title,
    source.scope,
    source.sourceId,
  ))
    if (/^\d+\s*\|/m.test(chunk.text))
      corpus.push({
        id: chunk.id,
        chunkId: chunk.id,
        documentId: source.sourceId,
        revisionId: source.sourceId,
        title: source.title,
        version: 1,
        page: chunk.page,
        pageEnd: chunk.pageEnd,
        section: chunk.section,
        text: chunk.text,
        scope: source.scope,
        score: 1,
      });
// Đối chiếu từng dòng học phí với giá trị, đơn vị và nguồn gốc.
test("localized tuition follows a new cohort while preserving the source year and exact programme code", () => {
  for (const [locale, question, followUp, keyword] of [
    ["ko", "DTU 2026-2027학년도 K29 전공 코드 410(CMU)의 학기당 등록금과 학점당 금액은 얼마인가요?", "그럼 K27은요? 전공 코드와 학년도는 같아요.", /학기당 등록금/],
    ["zh", "DTU 2026-2027学年 K29 届专业代码 410(CMU) 的每学期学费和每学分费用是多少？", "那 K27 呢？专业代码和学年不变。", /每学期学费/],
    ["hi", "DTU में 2026-2027 शैक्षणिक वर्ष में K29 बैच, विशेषज्ञता कोड 410(CMU) की प्रति सेमेस्टर और प्रति क्रेडिट फीस कितनी है?", "और K27 के लिए? कोड और शैक्षणिक वर्ष वही रखें।", /प्रति सेमेस्टर फीस/],
  ] as const) {
    const initial = canonicalAcademicQuestion(question);
    assert.deepEqual(tuitionLookupSpec(initial), { cohorts: ["29"], codes: ["410(cmu)"], period: "2026-2027" });
    const next = tuitionFollowUp(canonicalAcademicQuestion(followUp), [{ role: "user", content: initial }])!;
    assert.deepEqual(tuitionLookupSpec(next), { cohorts: ["27"], codes: ["410(cmu)"], period: "2026-2027" });
    const answer = tuitionTableAnswer(next, corpus);
    const text = answer?.localizedContent?.[locale] ?? "";
    assert.match(text, keyword);
    assert.match(text, /K27.*410\(CMU\)/);
    assert.match(text, /12\.800\.000/);
    assert.match(text, /800\.000/);
    assert.doesNotMatch(text, /K29|14\.900\.000/);
    assert.match(answer?.citations[0].url ?? "", /k2720262027\.pdf$/);
    assert.equal(answer?.citations[0].page, 4);
  }
  const compound = "DTU 2026-2027学年 K29 届专业代码 410(CMU) 的学费是多少，还能退费吗？";
  assert.equal(canonicalAcademicQuestion(compound), compound);
  const otherCode = canonicalAcademicQuestion("2026-2027학년도 K31 코드 102의 등록금은 얼마인가요?");
  assert.deepEqual(tuitionLookupSpec(otherCode), { cohorts: ["31"], codes: ["102"], period: "2026-2027" });
});

test("catalogues link the official PDF for the selected cohort or each eligible cohort", () => {
  const all = tuitionCatalogueAnswer({ period: "2026-2027", all: true }, corpus);
  assert.equal(all?.citations.length, 5);
  const k29 = tuitionCatalogueAnswer({ period: "2026-2027", cohort: "29", all: true }, corpus);
  assert.match(k29?.content || "", /toàn bộ chuyên ngành.*K29/);
  assert.match(k29?.citations[0].url || "", /files01\.duytan\.edu\.vn.*k29.*\.pdf/);
  assert.equal(tuitionCatalogueAnswer({ period: "2026-2027", all: true }, corpus.filter(e => !e.title.includes("K29"))), null);
});

test("current tuition reports distinct CMU programmes and compares exact rows without guessing a cohort", () => {
  const today = "2026-12-12";
  const broad = currentTuitionTableAnswer(currentTuitionScope("học phí ngành CMU", today)!, corpus);
  assert.match(broad?.content ?? "", /102\(CMU\)/);
  assert.match(broad?.content ?? "", /116\(CMU\)/);
  const software = currentTuitionTableAnswer(currentTuitionScope("học phí ngành kỹ thuật phần mềm CMU", today)!, corpus);
  assert.match(software?.content ?? "", /K29[^\n]+17\.600\.000/);
  assert.match(software?.content ?? "", /K31[^\n]+20\.320\.000/);
  assert.doesNotMatch(software?.content ?? "", /116\(CMU\)/);
  const latest = currentTuitionTableAnswer(currentTuitionScope("học phí mới nhất", today)!, corpus);
  assert.equal(latest?.citations.length, 5);
  assert.equal(currentTuitionScope("học phí K32 CMU", today), null);
  assert.equal(currentTuitionScope("học phí CMU mới nhất", "2027-08-01"), null);
  assert.equal(currentTuitionScope("hạn nộp học phí CMU", today), null);
});

test("current tuition resolves public major names without a code and keeps multiple matching programmes separate", () => {
  const today = "2026-12-12";
  const marketing = currentTuitionTableAnswer(currentTuitionScope("Học phí ngành Digital Marketing là bao nhiêu?", today)!, corpus);
  assert.match(marketing?.content ?? "", /Digital Marketing \(402\)/i);
  assert.match(marketing?.content ?? "", /đồng\/học kỳ, [\d.]+ đồng\/tín chỉ/);
  assert.ok(marketing!.citations.length > 1);
  const computing = currentTuitionTableAnswer(currentTuitionScope("Học phí CNTT K31 bao nhiêu tiền?", today)!, corpus);
  assert.match(computing?.content ?? "", /nhóm ngành liên quan/i);
  assert.match(computing?.content ?? "", /K31.*Khoa Học Máy Tính/i);
  assert.doesNotMatch(computing?.content ?? "", /K29|K30/);
  const software = currentTuitionTableAnswer(currentTuitionScope("Học phí kỹ thuật phần mềm K31 bao nhiêu?", today)!, corpus);
  assert.match(software?.content ?? "", /102\(CMU\)/);
  assert.ok((software?.content.match(/đồng\/học kỳ/g) ?? []).length > 1);
  assert.equal(currentTuitionTableAnswer(currentTuitionScope("Học phí ngành không tồn tại?", today)!, corpus), null);
  assert.equal(currentTuitionScope("Học phí ngành Digital Marketing K32", today), null);
});

test("all 499 original tuition rows report exact source values, units and references", () => {
  assert.equal(corpus.length, 499);
  for (const evidence of corpus) {
    const line = evidence.text.split("\n").find((l) => /^\d+\s*\|/.test(l))!;
    const cells = line.split("|").map((c) => c.trim());
    const cohort = evidence.title.match(/K\d+/)![0];
    const a = tuitionTableAnswer(
      `Học phí ${cohort} mã ${cells[2]} năm học 2026-2027 bao nhiêu?`,
      [evidence],
    );
    assert.ok(a, `${evidence.documentId}: ${cells[2]}`);
    assert.equal(a.status, "answered");
    const actual = a.content.replace(/[.,\s]/g, "");
    const semesterLine = a.content
      .split("\n")
      .find((l) => l.startsWith("• Học phí học kỳ:"))!;
    const creditLine = a.content
      .split("\n")
      .find((l) => l.startsWith("• Đơn giá tín chỉ:"))!;
    for (const [line, amount] of [
      [semesterLine, cells[4]],
      [creditLine, cells[3]],
    ]) {
      if (amount)
        assert.ok(
          line.replace(/[.,\s]/g, "").includes(amount.replace(/[.,\s]/g, "")),
          `${cohort} ${cells[2]} must keep the correct fee column`,
        );
      else assert.ok(line.includes("chưa ghi trong bảng gốc"));
    }
    for (const amount of [cells[3], cells[4]].filter(Boolean))
      assert.ok(
        actual.includes(amount.replace(/[.,\s]/g, "")),
        `${cohort} ${cells[2]} ${amount}`,
      );
    assert.equal(a.citations.length, 1);
    assert.equal(a.citations[0].quote, evidence.text);
    assert.equal(a.citations[0].page, evidence.page);
    assert.equal(a.citations[0].documentId, evidence.documentId);
  }
});
// Không dùng đường trả lời bảng cho câu hỏi phạt, tính toán, kiểm tra mới nhất hoặc nhiều chủ đề.
test("penalties, calculations, current web verification and mixed topics never use the table shortcut", () => {
  for (const q of [
    "K31 mã 102 năm 2026-2027 học phí trễ 45 ngày phạt bao nhiêu?",
    "Học phí K31 mã 102 năm 2026-2027 và điều kiện tốt nghiệp?",
    "Tìm web học phí K31 mã 102 năm 2026-2027",
    "Tính tổng học phí K31 mã 102 năm 2026-2027 cho 150 tín chỉ",
    "Học phí mới nhất K31 mã 102 năm 2026-2027 bao nhiêu?",
    "Soạn email hỏi học phí K31 mã 102 năm 2026-2027",
    "Theo Times Higher Education, học phí K31 mã 102 năm 2026-2027 bao nhiêu?",
  ])
    assert.equal(tuitionLookupSpec(q), null, q);
});
// Không đổi nhầm khóa, năm hoặc hậu tố mã ngành; từ chối khi các dòng mâu thuẫn.
test("exact code suffixes, cohort and year cannot be swapped; conflicting rows abstain", () => {
  const a = tuitionTableAnswer(
    "So sánh học phí K27 và K31 mã 102 năm 2026-2027",
    corpus,
  )!;
  assert.ok(a);
  assert.equal(a.citations.length, 2);
  assert.ok(a.content.replace(/[.,\s]/g, "").includes("11520000"));
  assert.ok(a.content.replace(/[.,\s]/g, "").includes("18160000"));
  const cmu = tuitionTableAnswer(
    "Học phí K31 mã 102(CMU) năm 2026-2027 bao nhiêu?",
    corpus,
  )!;
  assert.ok(cmu);
  assert.ok(cmu.content.replace(/[.,\s]/g, "").includes("20320000"));
  assert.ok(!cmu.content.replace(/[.,\s]/g, "").includes("18160000"));
  assert.equal(
    tuitionTableAnswer("Học phí K31 mã 102 năm 2028-2029 bao nhiêu?", corpus),
    null,
  );
  const row = corpus.find(
    (c) => c.documentId === "TL08" && /\| 102 \|/.test(c.text),
  )!;
  assert.equal(
    tuitionTableAnswer("Học phí K31 mã 102 năm 2026-2027 bao nhiêu?", [
      { ...row, scope: "K31 năm 2026-2027, đơn vị USD" },
    ]),
    null,
  );
  assert.equal(
    tuitionTableAnswer("Học phí K31 mã 102 năm 2026-2027 bao nhiêu?", [
      row,
      {
        ...row,
        chunkId: "conflict",
        text: row.text.replace("18,160,000", "99,000,000"),
      },
    ]),
    null,
  );
});
