import { tuitionTable } from "@/lib/tuition-table";

export function DocumentText({text, quote=false}: {text:string;quote?:boolean}) {
  const parsed=tuitionTable(text);
  if (!parsed) return quote ? <blockquote className="source-quote">{text}</blockquote> : <pre className="source-page">{text}</pre>;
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
