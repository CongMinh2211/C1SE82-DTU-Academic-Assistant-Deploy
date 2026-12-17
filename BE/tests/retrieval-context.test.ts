// Mục đích file: Kiểm thử: Giữ ngữ cảnh của đoạn nguồn và tránh trộn dữ liệu giữa các phiên bản.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Evidence } from "../../BE/rag/retrieve";

const tempDir = mkdtempSync(join(tmpdir(), "dtu-retrieval-context-"));
process.env.APP_DATA_DIR = tempDir;
process.env.DATABASE_URL = "";
process.env.RAG_LEXICAL_ONLY = "true";

const { db } = await import("../../BE/db");
const { storeDocumentPages } = await import("../../BE/rag/document-pages");
const { parseConsolidated, normalize } = await import("../../BE/rag/parser");
const { focusedEvidenceText, retrieve, scoreTitleMatch, withAdjacentTableRows, withPageContext } = await import("../../BE/rag/retrieve");

test.after(async () => {
  await db().close();
  rmSync(tempDir, { recursive: true, force: true });
});

// Đoạn ngữ cảnh tốt nghiệp phải giữ các điều kiện liên quan trên trang nguồn.
test("graduation context retains every condition on the source page, not only a matching heading", async () => {
  const sources = parseConsolidated(
    await readFile("knowledge/originals/Tailieu_AI_Tong_hop.txt", "utf8"),
  );
  const source = sources.find((s) => s.sourceId === "TL02")!;
  const anchor: Evidence = {
    id: "S1",
    chunkId: "heading",
    documentId: "TL02",
    revisionId: "rev",
    title: source.title,
    version: 1,
    page: 6,
    pageEnd: 6,
    section: "4. XÉT CÔNG NHẬN TỐT NGHIỆP VÀ CẤP BẰNG",
    text: "Sinh viên đủ các điều kiện sau đây thuộc diện xét công nhận tốt nghiệp:",
    scope: source.scope,
    score: 1,
  };
  const [context] = withPageContext(
    [anchor, { ...anchor, chunkId: "another-condition" }],
    new Map([["rev", source.pages]]),
  );
  assert.equal(context.text, source.pages[5].text);
  for (const phrase of [
    "5.5",
    "2.00",
    "giáo dục quốc phòng",
    "giáo dục thể chất",
    "Tiếng Anh và Tin học",
    "Trung bình",
  ])
    assert.ok(context.text.includes(phrase), phrase);
  assert.equal(
    withPageContext([anchor, anchor], new Map([["rev", source.pages]])).length,
    1,
  );
});

// Không ghép dữ liệu học phí từ các dòng hoặc phiên bản tài liệu khác nhau.
test("parent context does not mix tuition rows or revisions", () => {
  const row: Evidence = {
    id: "S1",
    chunkId: "row-102",
    documentId: "TL08",
    revisionId: "active",
    title: "Học phí",
    version: 1,
    page: 2,
    pageEnd: 2,
    section: "I",
    text: "STT | Chuyên ngành | Mã chuyên ngành\n1 | Công nghệ Phần mềm | 102",
    scope: "K31",
    score: 1,
  };
  const result = withPageContext(
    [row],
    new Map([
      ["old", [{ page: 2, text: "Different revision" }]],
      ["active", [{ page: 2, text: "Other programme rows" }]],
    ]),
  );
  assert.equal(result[0].text, row.text);
  assert.equal(result[0].revisionId, "active");
});

test("the draft keeps a late relevant clause instead of the opening of a long PDF page", () => {
  const boilerplate = "Điều 4. Quy định về thư viện\n" + "Bộ phận thư viện quản lý tài liệu. ".repeat(110);
  const operative = "Điều 5. Hồ sơ chuyển học phần\nSinh viên cần bảng điểm và phải nộp trước ngày xác nhận.";
  const anchor: Evidence = { id: "S1", chunkId: "transfer", revisionId: "rev", documentId: "doc",
    title: "Quy định", section: "Hồ sơ", page: 7, pageEnd: 7, scope: "Khoá tuyển sinh", version: 1, score: 1,
    text: "Sinh viên cần bảng điểm và phải nộp trước ngày xác nhận." };
  const [expanded] = withPageContext([anchor], new Map([["rev", [{ page: 7, text: boilerplate + "\n" + operative }]]]));
  const excerpt = focusedEvidenceText(expanded, "Hồ sơ chuyển học phần cần gì?");
  assert.match(excerpt, /Điều 5[\s\S]*bảng điểm và phải nộp trước ngày xác nhận/);
  assert.doesNotMatch(excerpt, /thư viện/);
  assert.equal(expanded.page, 7);
});

test("a numbered article spans contiguous pages and stops at the next article", () => {
  const anchor: Evidence = { id: "S1", chunkId: "heading", revisionId: "rev", documentId: "doc",
    title: "Quy định", section: "Điều 11. Học lại", page: 7, pageEnd: 7, scope: "Khóa 30", version: 1, score: 1,
    text: "Điều 11. Học lại" };
  const [expanded] = withPageContext([anchor], new Map([["rev", [
    { page: 7, text: "Điều 10. Học phí\nĐiều 11. Học lại\n1. Điều kiện chung." },
    { page: 8, text: "2. Ngoại lệ của điều này.\nĐiều 12. Tốt nghiệp\nPhần khác." },
  ]]]), "11");
  assert.equal(expanded.pageEnd, 8);
  assert.match(expanded.text, /Ngoại lệ của điều này/);
  assert.doesNotMatch(expanded.text, /Học phí|Điều 12/);
});

test("education-level filter retains explicitly requested graduate material", async () => {
  const { matchesEducationLevel } = await import("../rag/retrieve");
  assert.equal(matchesEducationLevel("sinh viên năm 3 học thêm chương trình", "Đề án tuyển sinh thạc sĩ"), false);
  assert.equal(matchesEducationLevel("năm 3 hỏi về chương trình thạc sĩ", "Đề án tuyển sinh thạc sĩ"), true);
  assert.equal(matchesEducationLevel("năm 3 học thêm chương trình", "Quy chế đào tạo đại học"), true);
});

test("stopword expansion retrieves exam deferral PDFs on hoac/nhu/the/nao and handles hyphen vs en-dash 65-chunk academic calendar across HK I, HK II, and Summer", async () => {
  const date = "2026-12-01";
  const publishSimple = async (id: string, title: string, mime: string, chunkItems: { page: number; section: string; text: string }[]) => {
    await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
      .run(id, title, "Học vụ", "upload", id, date, date);
    await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run(id, id, 1, id, "", mime, title, "Áp dụng cho sinh viên DTU.", "published", date);
    for (let i = 0; i < chunkItems.length; i++) {
      const item = chunkItems[i];
      const chunkId = `${id}-c${i + 1}`;
      const searchText = normalize(`${title}\n${item.section}\n${item.text}`);
      await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(chunkId, id, id, item.page, item.page, item.section, item.text, searchText, "{}");
      await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, searchText);
    }
  };

  await publishSimple(
    "defer-form",
    "Đơn đề nghị hoãn thi và thi ghép học phần – PDF DTU",
    "application/pdf",
    [{ page: 1, section: "", text: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM. ĐƠN ĐỀ NGHỊ HOÃN THI VÀ THI GHÉP HỌC PHẦN. Kính gửi Phòng Đào tạo." }],
  );
  await publishSimple(
    "defer-gdtc",
    "Hoãn thi và thi ghép GDTC",
    "application/pdf",
    [{ page: 1, section: "", text: "Hướng dẫn hoãn thi và thi ghép Giáo dục thể chất (GDTC) trong vòng 12 tháng." }],
  );

  const deferHits = await retrieve("Thủ tục hoãn thi hoặc thi ghép như thế nào?", "lexical");
  const deferTitles = deferHits.map(item => item.title);
  assert.ok(deferTitles.includes("Đơn đề nghị hoãn thi và thi ghép học phần – PDF DTU"), `missing deferral form in ${JSON.stringify(deferTitles)}`);
  assert.ok(deferTitles.includes("Hoãn thi và thi ghép GDTC"), `missing GDTC deferral in ${JSON.stringify(deferTitles)}`);

  const calendarTitle = "Khung kế hoạch học tập năm học 2026–2027";
  assert.ok(scoreTitleMatch("Khung kế hoạch học tập năm học 2026-2027 của DTU như thế nào?", calendarTitle) >= 0.05);

  const xlsxMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const calendarChunks = Array.from({ length: 65 }, (_, i) => {
    const idx = i + 1;
    const section = idx <= 25
      ? "Sheet Học kỳ I"
      : idx <= 50
        ? "Sheet Học kỳ II"
        : "Sheet Học kỳ Hè";
    const text = `[${section} | Hàng ${idx}] Tuần ${idx} | Năm học 2026–2027 | ${
      idx <= 25 ? "Học kỳ I: khai giảng và học chính khóa" : idx <= 50 ? "Học kỳ II: đăng ký và thi kết thúc học kỳ II" : "Học kỳ Hè: học cải thiện và tốt nghiệp"
    }`;
    return { page: 1, section, text };
  });
  await publishSimple("calendar-2627", calendarTitle, xlsxMime, calendarChunks);

  const calendarHits = await retrieve("Khung kế hoạch học tập năm học 2026-2027 của DTU như thế nào?", "lexical");
  const calendarText = calendarHits.map(item => item.text).join("\n");
  assert.match(calendarText, /Học kỳ I/);
  assert.match(calendarText, /Học kỳ II/);
  assert.match(calendarText, /Học kỳ Hè/);

  const multiSectionAnchor: Evidence = {
    id: "S1", revisionId: "cal-rev", documentId: "cal-doc", chunkId: "c1", version: 1,
    title: calendarTitle, section: "Học kỳ I", scope: "", score: 1, page: 1, pageEnd: 1,
    text: "Tuần | Nội dung\n--- | ---\n1 | Bắt đầu Học kỳ I",
  };
  const multiSectionRow2: Evidence = {
    ...multiSectionAnchor, chunkId: "c2", page: 2, pageEnd: 2, section: "Học kỳ II",
    text: "Tuần | Nội dung | Ghi chú\n--- | --- | ---\n26 | Bắt đầu Học kỳ II | Thi cuối kỳ",
  };
  const joined = withAdjacentTableRows(multiSectionAnchor, [multiSectionAnchor, multiSectionRow2], { allowSectionTransitions: true });
  assert.deepEqual(joined.map(item => item.page), [1, 2]);
});

test("multi-page OCR calendar samples all pages when TL03 competes, and article+scope queries include opening scope pages", async () => {
  const date = "2026-12-01";
  const publishPdf = async (id: string, title: string, pages: { page: number; section: string; text: string }[]) => {
    await db().prepare("INSERT INTO documents(id,title,topic,source_kind,active_revision,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
      .run(id, title, "Học vụ", "upload", id, date, date);
    await db().prepare("INSERT INTO revisions(id,document_id,version,sha256,raw_path,mime,title_snapshot,scope_snapshot,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run(id, id, 1, id, "", "application/pdf", title, "Áp dụng cho sinh viên DTU.", "published", date);
    for (let i = 0; i < pages.length; i++) {
      const item = pages[i];
      const chunkId = `${id}-c${i + 1}`;
      const searchText = normalize(`${title}\n${item.section}\n${item.text}`);
      await db().prepare("INSERT INTO chunks(id,revision_id,document_id,page,page_end,section,text,search_text,metadata_json) VALUES(?,?,?,?,?,?,?,?,?)")
        .run(chunkId, id, id, item.page, item.page, item.section, item.text, searchText, "{}");
      await db().prepare("INSERT INTO chunks_fts(id,text) VALUES(?,?)").run(chunkId, searchText);
    }
    const uniquePages = [...new Map(pages.map((p) => [p.page, { page: p.page, text: pages.filter(x => x.page === p.page).map(x => x.text).join("\n\n") }])).values()];
    await storeDocumentPages(id, uniquePages);
  };

  // Competing TL03 document with many matches for "năm học 2026-2027".
  await publishPdf("tl03-compete", "Thông báo đăng ký học phần Học kỳ I năm học 2026–2027", [
    { page: 1, section: "", text: "Thông báo đăng ký học phần Học kỳ I năm học 2026–2027 của DTU." },
    { page: 2, section: "", text: "Kế hoạch đăng ký học phần Học kỳ I năm học 2026–2027 của DTU." },
    { page: 3, section: "", text: "Lịch đăng ký học phần Học kỳ I năm học 2026–2027 của DTU." },
  ]);

  // Multi-page OCR calendar (pages 3..5 have empty section and no 'hoc ky' marker in first 180 chars).
  const ocrPadding = "Lịch tuần học vụ chi tiết bảng phân bổ thời gian đào tạo chuẩn của nhà trường theo tuần lễ năm 2026-2027. ".repeat(3);
  const calendarPages = [
    { page: 1, section: "", text: "KHUNG KẾ HOẠCH HỌC TẬP NĂM HỌC 2026–2027\nHọc kỳ I bắt đầu từ 17/08/2026." },
    { page: 2, section: "", text: "Tiếp theo tuần 10-15 Học kỳ I năm học 2026–2027." },
    { page: 3, section: "", text: `${ocrPadding}\nGiai đoạn 2: Học kỳ II bắt đầu từ 11/01/2027 đến 23/05/2027.` },
    { page: 4, section: "", text: `${ocrPadding}\nThi kết thúc Học kỳ II từ 24/05/2027 đến 06/06/2027.` },
    { page: 5, section: "", text: `${ocrPadding}\nHọc kỳ Hè năm học 2026–2027 tổ chức từ 14/06/2027 đến 08/08/2027.` },
  ];
  // Split each page into 3 chunks (15 chunks total >= 12) to trigger dominant multi-page OCR sampling.
  const expandedCalendarChunks = calendarPages.flatMap((p) => [
    p,
    { page: p.page, section: "", text: `${p.text} (chi tiết phần A trang ${p.page})` },
    { page: p.page, section: "", text: `${p.text} (chi tiết phần B trang ${p.page})` },
  ]);
  await publishPdf("ocr-cal-2627", "Khung kế hoạch học tập năm học 2026–2027 bản PDF", expandedCalendarChunks);

  const ocrCalHits = await retrieve("Khung kế hoạch học tập năm học 2026-2027 bản PDF của DTU như thế nào?", "lexical");
  const ocrPages = new Set(ocrCalHits.filter(h => h.revisionId === "ocr-cal-2627").map(h => h.page));
  for (const p of [1, 2, 3, 4, 5]) {
    assert.ok(ocrPages.has(p), `expected page ${p} in OCR calendar hits, got [${[...ocrPages].join(", ")}]`);
  }
  const ocrCombinedText = ocrCalHits.map(h => h.text).join("\n");
  assert.match(ocrCombinedText, /Học kỳ I/);
  assert.match(ocrCombinedText, /Học kỳ II/);
  assert.match(ocrCombinedText, /Học kỳ Hè/);

  // Regulation PDF with Điều 1 scope on page 1 and Điều 12 (D and F grades) on page 15.
  await publishPdf("reg-tt56", "Quy chế đào tạo trình độ đại học (56/2026/TT-BGDĐT)", [
    { page: 1, section: "Điều 1. Phạm vi điều chỉnh và đối tượng áp dụng", text: "Điều 1. Phạm vi điều chỉnh và đối tượng áp dụng: Quy chế này áp dụng đối với khóa tuyển sinh năm 2026 đào tạo trình độ đại học." },
    { page: 14, section: "Điều 11. Thi kết thúc học phần", text: "Điều 11. Thi kết thúc học phần và chấm thi." },
    { page: 15, section: "Điều 12. Đánh giá và xếp loại học phần", text: "Điều 12. Đánh giá và xếp loại học phần: Điểm D đạt từ 4,0 đến 5,4 (thang 10); Điểm F dưới 4,0 là không đạt." },
    { page: 23, section: "Điều 27. Hiệu lực thi hành", text: "Điều 27. Hiệu lực thi hành: Áp dụng từ khóa tuyển sinh năm 2026; khóa cũ theo quy chế tại thời điểm tuyển sinh." },
  ]);

  const articleHits = await retrieve("Theo Điều 12 của Quy chế đào tạo trong tài liệu, điểm D và F nằm trong khoảng nào? Nêu rõ phạm vi áp dụng.", "lexical");
  const regHits = articleHits.filter(h => h.revisionId === "reg-tt56");
  assert.ok(regHits.some(h => h.page === 15 && h.text.includes("Điểm D") && h.text.includes("Điểm F")), "includes Điều 12 grade bands");
  assert.ok(regHits.some(h => (h.page === 1 || h.page === 23) && /Phạm vi điều chỉnh|Hiệu lực thi hành/.test(h.text)), "includes opening/effective scope alongside Điều 12");
});
