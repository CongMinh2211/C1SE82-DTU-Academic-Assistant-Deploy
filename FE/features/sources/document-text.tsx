import { tuitionTable } from "@/lib/tuition-table";
import { documentTables } from "@/lib/document-tables";
import { DataTable } from "./data-table";

export function splitDocumentText(text: string, scanned = false) {
  const parts = text.split(/^\[(Nội dung nhận diện từ ảnh - cần đối chiếu bản gốc|Chữ trong hình đã đối chiếu)\]\s*$/gm);
  const readable = [parts[0].trim()];
  const recognized: string[] = [];
  if (parts.length === 1 && scanned) return { readable: "", recognized: readable[0] };
  for (let i = 1; i < parts.length; i += 2) {
    const destination = parts[i] === "Chữ trong hình đã đối chiếu" ? readable : recognized;
    destination.push(parts[i + 1].trim());
  }
  return { readable: readable.filter(Boolean).join("\n\n"), recognized: recognized.filter(Boolean).join("\n\n") };
}

export function DocumentText({ text, quote = false, scanned = false }: { text: string; quote?: boolean; scanned?: boolean }) {
  const { readable, recognized } = splitDocumentText(text, scanned);
  return <>
    {readable && <ReadableText text={readable} quote={quote} />}
    {recognized && <details className="source-ocr">
      <summary>Xem văn bản nhận diện từ ảnh</summary>
      <p>Kết quả nhận diện có thể sai ký tự. Mở tài liệu gốc để đối chiếu.</p>
      <pre className="source-page">{recognized}</pre>
    </details>}
  </>;
}

function ReadableText({text, quote}: {text:string;quote:boolean}) {
  const parsed=tuitionTable(text);
  if (!parsed) return <>{documentTables(text).map((block,i)=>'headers' in block
    ? <DataTable key={i} headers={block.headers} rows={block.rows} caption="Bảng dữ liệu tài liệu" />
    : quote ? <blockquote className="source-quote" key={i}>{block.text}</blockquote> : <pre className="source-page" key={i}>{block.text}</pre>)}</>;
  return <div className="document-table-content">
    {parsed.before && <pre className="source-page">{parsed.before}</pre>}
    <div className="document-table-scroll" role="region" aria-label="Bảng học phí" tabIndex={0}>
      <table className="document-tuition-table">
        <caption>Bảng học phí theo chuyên ngành</caption>
        <thead><tr>{parsed.headers.map((header,i)=><th scope="col" key={i}>{header}</th>)}</tr></thead>
        <tbody>{parsed.rows.map((row,i)=>"section" in row ? <tr className="tuition-section" key={i}><th colSpan={6} scope="rowgroup">{row.section}</th></tr> : <tr key={i}>{row.values.map((value,j)=><td className={j>=3?"tuition-amount":undefined} key={j}>{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
    {parsed.after && <pre className="source-page">{parsed.after}</pre>}
  </div>;
}
