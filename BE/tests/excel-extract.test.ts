import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { extractExcel } from "../excel-extract";
import { uploadMime, xlsxMime } from "../document-format";

test("Excel extraction preserves sheet, row, column and cached formula results", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Học phí");
  sheet.addRow(["Ngành", "Học phí"]);
  sheet.addRow(["CMU", 500000]);
  sheet.getCell("C2").value = { formula: "B2*2", result: 1000000 };
  const hidden = book.addWorksheet("Nội bộ", { state: "hidden" });
  hidden.addRow(["Không xuất bản"]);
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  assert.equal(uploadMime("fees.xlsx", bytes), xlsxMime);
  const text = await extractExcel(bytes);
  assert.match(text, /^## Bảng tính\b/u);
  assert.match(text, /Sheet Học phí \| Hàng 2/);
  assert.match(text, /B2: 500000/);
  assert.match(text, /C2: 1000000/);
  assert.doesNotMatch(text, /Không xuất bản/);
});

test("Excel rejects invalid or empty workbooks", async () => {
  await assert.rejects(extractExcel(Buffer.from("invalid")));
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Empty");
  await assert.rejects(extractExcel(Buffer.from(await book.xlsx.writeBuffer())), /không có nội dung/);
  assert.throws(() => uploadMime("fake.xlsx", Buffer.from("text")));
});
