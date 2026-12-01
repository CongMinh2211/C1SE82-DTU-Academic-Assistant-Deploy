// Dữ liệu cũ và mới đều giữ marker sheet/hàng, nên có thể trình bày lại mà không sửa nguồn trích dẫn.
export function ExcelSource({ text }: { text: string }) {
  const records = [...text.matchAll(/\[Sheet (.*?) \| Hàng (\d+)\]\s*([\s\S]*?)(?=\[Sheet |$)/g)];
  if (!records.length) return <pre className="source-page">{text}</pre>;
  return <div className="excel-source-records">{records.map((record, index) => {
    const fields = record[3].split(/\s+\|\s+/).map(field => {
      const match = field.match(/^(.*?):\s*([\s\S]*)$/);
      return match ? { label: match[1], value: match[2].trim() } : null;
    }).filter(field => field && field.value && field.value !== "[object Object]");
    const unique = fields.filter((field, position) => !/^\w+\d+$/.test(field!.label) || fields.findIndex(other => other?.value === field?.value) === position);
    return <details className="excel-source-record" key={`${record[1]}-${record[2]}-${index}`} open={records.length <= 3}>
      <summary>Sheet {record[1]} · Hàng {record[2]}{fields.find(field => /^Môn thi\b/.test(field!.label)) ? ` · ${fields.find(field => /^Môn thi\b/.test(field!.label))!.value}` : ""}</summary>
      <dl>{unique.map((field, fieldIndex) => <div key={fieldIndex}><dt>{field!.label}</dt><dd>{field!.value}</dd></div>)}</dl>
    </details>;
  })}</div>;
}
