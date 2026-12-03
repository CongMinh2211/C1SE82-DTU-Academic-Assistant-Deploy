import { fromBuffer } from "yauzl";
import ExcelJS from "exceljs";

// Kiểm tra kích thước ZIP trước khi đọc workbook để tránh giải nén quá mức.
export async function extractExcel(bytes: Buffer): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(new Error("File XLSX không hợp lệ."));
      let total = 0;
      let count = 0;
      let workbookFound = false;
      zip.on("error", reject);
      zip.on("entry", entry => {
        total += entry.uncompressedSize;
        count++;
        if (entry.fileName === "xl/workbook.xml") workbookFound = true;
        if (entry.isEncrypted() || count > 5000 || total > 64 * 1024 * 1024) {
          zip.close();
          reject(new Error("XLSX mã hóa hoặc vượt giới hạn giải nén."));
          return;
        }
        zip.readEntry();
      });
      zip.on("end", () => workbookFound ? resolve() : reject(new Error("Thiếu workbook Excel.")));
      zip.readEntry();
    });
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as never);
  const lines: string[] = [];
  let length = 0;
  // Ghi tên sheet, hàng và cột vào văn bản để giữ ngữ cảnh bảng khi truy xuất.
  // Công thức được đọc từ kết quả đã lưu trong file, không được thực thi.
  for (const sheet of workbook.worksheets) {
    if (sheet.state !== "visible") continue;
    let headers = new Map<number, string>();
    sheet.eachRow((row, number) => {
      if (/^(STT|TT)$/i.test(row.getCell(1).text.trim())) {
        headers = new Map();
        row.eachCell((cell, column) => {
          headers.set(column, cell.text.trim().replace(/\s+/g, " "));
        });
      }
      const cells: string[] = [];
      row.eachCell((cell, column) => {
        if (cell.isMerged && cell.master.address !== cell.address) return;
        const text = cell.value instanceof Date
          ? `${String(cell.value.getUTCDate()).padStart(2, "0")}/${String(cell.value.getUTCMonth() + 1).padStart(2, "0")}/${cell.value.getUTCFullYear()}`
          : (cell.value && typeof cell.value === "object" && "richText" in cell.value
            ? cell.value.richText.map(part => part.text).join("")
            : cell.text).trim().replace(/\s+/g, " ");
        if (text) cells.push(`${headers.has(column) ? `${headers.get(column)} (${cell.address})` : cell.address}: ${text}`);
      });
      if (!cells.length) return;
      const line = `[Sheet ${sheet.name} | Hàng ${number}] ${cells.join(" | ")}`;
      length += line.length;
      if (length > 2_000_000) throw new Error("Excel vượt giới hạn văn bản xử lý.");
      lines.push(line);
    });
  }
  if (!lines.length) throw new Error("Excel không có nội dung hiển thị để lập chỉ mục.");
  return `## Bảng tính\n\n${lines.join("\n\n")}`;
}
