import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocumentText, splitDocumentText } from "../features/sources/document-text";

const page = [
  "Vào Học tập → Đăng ký môn học.",
  "[Nội dung nhận diện từ ảnh - cần đối chiếu bản gốc]",
  "TIỔU, Mos Khánh Noon Téa",
  "[Chữ trong hình đã đối chiếu]",
  "DANH SÁCH LỚP ĐÃ ĐĂNG KÝ THÀNH CÔNG",
].join("\n\n");

test("source reading separates raw OCR from PDF text and verified image text", () => {
  const content = splitDocumentText(page, true);
  assert.equal(content.recognized, "TIỔU, Mos Khánh Noon Téa");
  assert.match(content.readable, /DANH SÁCH LỚP/);
  const html = renderToStaticMarkup(createElement(DocumentText, { text: page, quote: true }));
  assert.match(html, /<blockquote[^>]*>[^<]*Học tập → Đăng ký môn học[^<]*DANH SÁCH LỚP/);
  assert.match(html, /<details class="source-ocr"><summary>[^<]+<\/summary>.*Mos Khánh/);
});

test("OCR-only pages stay viewable on demand and ordinary native pages stay readable", () => {
  assert.deepEqual(splitDocumentText("Chữ từ ảnh", true), { readable: "", recognized: "Chữ từ ảnh" });
  assert.deepEqual(splitDocumentText("Văn bản PDF"), { readable: "Văn bản PDF", recognized: "" });
});
