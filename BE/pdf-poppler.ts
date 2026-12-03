import { execFile } from "node:child_process";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { extractPdfPages } from "./ocr";

function run(program: string, args: string[], maxBuffer = 16 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(program, args, { encoding: "buffer", timeout: 25_000, maxBuffer, windowsHide: true }, (error, output) => {
      if (error) reject(new Error("Không thể đọc PDF bằng Poppler (" + program + ")."));
      else resolve(output);
    });
  });
}

// Dựng ảnh theo từng trang bên ngoài tiến trình HTTP để giới hạn bộ nhớ của Node.
export async function extractWithPoppler(bytes: Buffer) {
  const dir = await mkdtemp(path.join(tmpdir(), "dtu-pdf-"));
  const input = path.join(dir, "source.pdf");
  try {
    await writeFile(input, bytes, { mode: 0o600 });
    const info = (await run("pdfinfo", [input], 1024 * 1024)).toString("utf8");
    const total = Number(info.match(/^Pages:\s*(\d+)$/m)?.[1]);
    if (!Number.isInteger(total) || total < 1) throw new Error("Không xác định được số trang PDF.");
    if (total > 300) throw new Error("Giới hạn 300 trang mỗi tài liệu.");
    const text = (await run("pdftotext", ["-layout", "-enc", "UTF-8", input, "-"])).toString("utf8").split("\f");
    const images = (await run("pdfimages", ["-list", input], 1024 * 1024)).toString("utf8");
    const pagesWithImages = new Set<number>();
    for (const line of images.split("\n")) {
      const [page, _number, type, width, height] = line.trim().split(/\s+/);
      if (type === "image" && Number(width) >= 160 && Number(height) >= 160)
        pagesWithImages.add(Number(page));
    }
    return await extractPdfPages({
      getText: async () => ({
        total,
        pages: Array.from({ length: total }, (_, i) => ({ num: i + 1, text: text[i] || "" })),
      }),
      getImage: async ({ partial: [page] }) => ({
        pages: [{ images: pagesWithImages.has(page) ? [true] : [] }],
      }),
      getScreenshot: async ({ partial: [page], desiredWidth }) => {
        const n = String(page);
        const data = await run("pdftoppm", [
          "-f", n, "-l", n, "-singlefile", "-scale-to", String(desiredWidth), "-png", input,
        ]);
        return { pages: [{ data }] };
      },
    });
  } finally {
    await rm(input, { force: true });
    await rmdir(dir);
  }
}
