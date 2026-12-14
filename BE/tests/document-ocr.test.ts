import { test } from "node:test";
import assert from "node:assert/strict";
import { uploadMime } from "../document-format";
import { extractPdfPages } from "../ocr";

test("nhận Markdown UTF-8 và từ chối tệp nhị phân giả văn bản", () => {
  assert.equal(uploadMime("huong-dan.md", Buffer.from("# Hướng dẫn\nNội dung tiếng Việt")), "text/markdown");
  assert.throws(() => uploadMime("gia.md", Buffer.from([0, 1, 2])));
});

test("OCR trang scan và trang có ảnh, giữ đúng số trang PDF", async () => {
  const parser = {
    getText: async () => ({ total: 3, pages: [{ num: 1, text: "Văn bản gốc đã đủ dài để trích xuất" }, { num: 2, text: "" }, { num: 3, text: "Chữ gốc trên trang này đã đủ dài" }] }),
    getImage: async ({ partial }: { partial: number[] }) => ({ pages: [{ images: partial[0] === 3 ? [{}] : [] }] }),
    getScreenshot: async ({ partial }: { partial: number[] }) => ({ pages: [{ data: new Uint8Array([partial[0]]) }] }),
  };
  const pages = await extractPdfPages(parser as never, async (data) => `Kết quả trang ${data[0]}`);
  assert.deepEqual(pages.map((p) => p.page), [1, 2, 3]);
  assert.equal(pages[0].ocr, undefined);
  assert.match(pages[1].text, /Kết quả trang 2/);
  assert.match(pages[2].text, /Chữ gốc.*[\s\S]*Kết quả trang 3/);
  assert.equal(pages[2].ocr, true);
});

test("không đưa trang scan không đọc được vào kho", async () => {
  const parser = { getText: async () => ({ total: 1, pages: [{ num: 1, text: "" }] }), getImage: async () => ({ pages: [] }), getScreenshot: async () => ({ pages: [{ data: new Uint8Array([1]) }] }) };
  await assert.rejects(extractPdfPages(parser as never, async () => ""), /trang 1/);
});

test("chuyển tiêu đề điều khoản sang Markdown và giữ số trang PDF", async () => {
  const parser = {
    getText: async () => ({ total: 1, pages: [{ num: 7, text: "Điều 5. Quy trình\nSinh viên nộp đề nghị đúng thời hạn." }] }),
    getImage: async () => ({ pages: [] }),
  };
  assert.deepEqual(await extractPdfPages(parser as never), [
    { page: 7, text: "## Điều 5. Quy trình\n\nSinh viên nộp đề nghị đúng thời hạn." },
  ]);
});

test("chuyển sang dựng ảnh OCR nếu kiểm tra ảnh của trang bị lỗi", async () => {
  const parser = {
    getText: async () => ({ total: 1, pages: [{ num: 7, text: "Văn bản gốc trang 7 đã đủ dài để giữ lại" }] }),
    getImage: async () => { throw new Error("image probe failed"); },
    getScreenshot: async () => ({ pages: [{ data: new Uint8Array([7]) }] }),
  };
  const pages = await extractPdfPages(parser as never, async () => "Chữ OCR từ ảnh trang 7");
  assert.equal(pages[0].page, 7);
  assert.equal(pages[0].ocr, true);
  assert.match(pages[0].text, /Chữ OCR từ ảnh trang 7/);
});

test("giữ số trang trắng và từ chối trang có nét chưa nhận dạng", async () => {
  const { createCanvas } = await import("@napi-rs/canvas");
  const canvas = createCanvas(100, 100);
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, 100, 100);
  const blank = canvas.toBuffer("image/png");
  context.fillStyle = "black";
  context.fillRect(50, 50, 1, 1);
  const marked = canvas.toBuffer("image/png");
  const parser = (image: Uint8Array) => ({
    getText: async () => ({ total: 1, pages: [{ num: 4, text: "" }] }),
    getImage: async () => ({ pages: [] }),
    getScreenshot: async () => ({ pages: [{ data: image }] }),
  });
  assert.deepEqual(await extractPdfPages(parser(blank) as never, async () => ""), [{ page: 4, text: "" }]);
  await assert.rejects(extractPdfPages(parser(marked) as never, async () => ""), /trang 4/);
});
