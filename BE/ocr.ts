import { spawn } from "node:child_process";
import type { SourcePage } from "./rag/parser";
type Parser = {
  getText(): Promise<{ total: number; pages: { num: number; text: string }[] }>;
  getImage(options: { partial: number[]; imageThreshold: number; imageBuffer: false; imageDataUrl: false }):
    Promise<{ pages: { images: readonly unknown[] }[] }>;
  getScreenshot(options: { partial: number[]; desiredWidth: number; imageBuffer: true; imageDataUrl: false }):
    Promise<{ pages: { data?: Uint8Array }[] }>;
};

function pdfMarkdown(text: string) {
  return text.trim().replace(
    /^(Điều \d+[.:][^\r\n]{0,110}|CHƯƠNG [IVXLCDM\d]+[^\r\n]{0,110})[ \t]*$/gm,
    "\n## $1\n",
  ).trim();
}

// Chạy OCR cục bộ trong worker; không gửi hình ảnh hoặc nội dung ra mạng.
export async function recognizeImage(image: Uint8Array): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("tesseract", ["stdin", "stdout", "-l", "vie+eng", "--psm", "3"], { windowsHide: true, env: { ...process.env, OMP_THREAD_LIMIT: "1" } });
    let result = "";
    // Nhiều sự kiện của tiến trình có thể cùng xảy ra; chỉ hoàn tất Promise một lần.
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(result.trim());
    };
    // Dừng tiến trình treo sau 60 giây để worker không bị chiếm vô hạn.
    const timer = setTimeout(() => { child.kill(); finish(new Error("OCR quá thời gian cho phép.")); }, 60000);
    child.on("error", () => finish(new Error("Không thể chạy OCR. Cần cài Tesseract và dữ liệu tiếng Việt, tiếng Anh trên worker.")));
    child.stdout.setEncoding("utf8");
    // Đọc kết quả theo từng phần và giới hạn kích thước để tránh tăng RAM quá mức.
    child.stdout.on("data", (chunk: string) => {
      result += chunk;
      if (result.length > 2_000_000) { child.kill(); finish(new Error("Nội dung OCR vượt giới hạn.")); }
    });
    // Không ghi stderr của công cụ vào log vì có thể chứa nội dung tài liệu.
    child.stderr.resume();
    child.stdin.on("error", () => {});
    child.on("close", (code) => finish(code === 0 ? undefined : new Error("OCR thất bại; kiểm tra Tesseract và dữ liệu ngôn ngữ vie+eng.")));
    child.stdin.end(image);
  });
}

function withTimeout<T>(task: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    task.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

// Chỉ chấp nhận trang trắng khi mọi điểm ảnh gần trắng và ảnh giải mã được.
async function isBlankPage(image: Uint8Array): Promise<boolean> {
  try {
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const decoded = await loadImage(Buffer.from(image));
    const canvas = createCanvas(decoded.width, decoded.height);
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, decoded.width, decoded.height);
    context.drawImage(decoded, 0, 0);
    const pixels = context.getImageData(0, 0, decoded.width, decoded.height).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 250 || pixels[i + 1] < 250 || pixels[i + 2] < 250) return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Chỉ OCR trang thiếu chữ hoặc chứa ảnh lớn; giữ số trang PDF thật để dẫn nguồn.
export async function extractPdfPages(parser: Parser, recognize = recognizeImage): Promise<SourcePage[]> {
  const result = await parser.getText();
  if (result.total > 300) throw new Error("Giới hạn 300 trang mỗi tài liệu.");
  const pages: SourcePage[] = [];
  let ocrPages = 0;
  // Xử lý từng trang riêng để giữ đúng số trang phục vụ trích dẫn về sau.
  for (const page of result.pages) {
    const original = page.text.trim();
    // Bỏ bước giải mã ảnh nhúng khi đã biết trang là bản scan; đặt timeout nếu thư viện PDF bị treo.
    let hasLargeImage = false;
    if (original.length >= 25) {
      try {
        const probe = await withTimeout(
          parser.getImage({ partial: [page.num], imageThreshold: 160, imageBuffer: false, imageDataUrl: false }),
          8000,
          `Hết thời gian kiểm tra ảnh trang ${page.num}.`,
        );
        hasLargeImage = probe.pages.some((p) => p.images.length > 0);
      } catch {
        hasLargeImage = true;
      }
    }
    const needsOcr = original.length < 25 || hasLargeImage;
    if (!needsOcr) { pages.push({ page: page.num, text: pdfMarkdown(page.text) }); continue; }
    // Giới hạn số trang OCR cho mỗi tài liệu để tránh một tệp chiếm worker quá lâu.
    if (++ocrPages > 80) throw new Error("Tài liệu vượt giới hạn 80 trang cần OCR; hãy chia nhỏ tài liệu.");
    const rendered = await withTimeout(
      parser.getScreenshot({ partial: [page.num], desiredWidth: 1800, imageBuffer: true, imageDataUrl: false }),
      20000,
      `Hết thời gian dựng ảnh trang ${page.num}.`,
    );
    if (!rendered.pages[0]?.data?.length) throw new Error(`Không thể đọc ảnh trang ${page.num}.`);
    const scanned = await recognize(rendered.pages[0].data);
    // Tránh bỏ sót chữ nằm trong hình khi trang đã có một phần văn bản gốc.
    if (!scanned && original.length < 25) {
      if (await isBlankPage(rendered.pages[0].data)) {
        pages.push({ page: page.num, text: "" });
        continue;
      }
      throw new Error(`Không nhận diện được nội dung trang ${page.num}; cần kiểm tra bản gốc.`);
    }
    // Giữ cả chữ gốc và chữ nhận dạng; đánh dấu OCR để người đọc đối chiếu với PDF.
    const text = original && scanned ? `${original}\n\n[Nội dung nhận diện từ ảnh - cần đối chiếu bản gốc]\n${scanned}` : original || scanned;
    pages.push({ page: page.num, text: pdfMarkdown(text), ocr: Boolean(scanned) });
  }
  return pages;
}
