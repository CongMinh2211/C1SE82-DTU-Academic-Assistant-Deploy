import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { extractExcel } from "../BE/excel-extract.ts";
import { extractDocx } from "../BE/docx-extract.ts";
import { pdfParser } from "../BE/pdf.ts";

const file = process.argv[2];
const start = performance.now();
const cpu = process.cpuUsage();
const bytes = await readFile(file);
let pages = [];
let text;
switch (extname(file).toLowerCase()) {
  case ".pdf": {
    const parser = await pdfParser(bytes);
    try {
      const output = await parser.getText();
      pages = output.pages.map(page => page.num);
      text = output.pages.map(page => page.text).join("\n");
    } finally {
      await parser.destroy();
    }
    break;
  }
  case ".xlsx":
    text = await extractExcel(bytes);
    break;
  case ".docx":
    text = await extractDocx(bytes);
    break;
  default:
    throw new Error("Unsupported benchmark file");
}
const usage = process.cpuUsage(cpu);
console.log(JSON.stringify({ ms: Math.round(performance.now() - start),
  cpuMs: Math.round((usage.user + usage.system) / 1000), text, pages }));
