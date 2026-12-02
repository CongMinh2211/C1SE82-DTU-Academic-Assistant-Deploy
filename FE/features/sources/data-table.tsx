export function DataTable({headers,rows,caption}:{headers:string[];rows:string[][];caption:string}) {
  return <div className="document-table-scroll" role="region" aria-label={caption} tabIndex={0}>
    <table className="document-tuition-table document-data-table">
      <caption>{caption}</caption>
      <thead><tr>{headers.map((header,i)=><th scope="col" key={i}>{header}</th>)}</tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i}>{row.map((value,j)=><td key={j}>{value}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
