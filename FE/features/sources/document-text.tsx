import { tuitionTable } from "@/lib/tuition-table";
import { documentTables } from "@/lib/document-tables";
import { DataTable } from "./data-table";

export function DocumentText({text, quote=false}: {text:string;quote?:boolean}) {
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
