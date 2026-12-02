import { excelRecords } from "@/lib/document-tables";
import { DataTable } from "./data-table";
import { DocumentText } from "./document-text";

export function ExcelSource({ text }: { text: string }) {
  const records=excelRecords(text);
  if (!records.length) return <DocumentText text={text} />;
  const groups:typeof records[]=[];
  for(const record of records) {
    const last=groups.at(-1), previous=last?.[0];
    if(previous && previous.sheet===record.sheet && JSON.stringify(previous.fields.map(f=>f.label))===JSON.stringify(record.fields.map(f=>f.label)))last!.push(record);
    else groups.push([record]);
  }
  const prefix=text.slice(0,text.indexOf('[Sheet ')).trim();
  return <div className="excel-source-records">
    {prefix && <DocumentText text={prefix} />}
    {groups.map((group,index)=>group.length>1 && group[0].fields.length>0 && group.every(record=>record.complete)
      ? <DataTable key={index} caption={`Sheet ${group[0].sheet} · Hàng ${group[0].row}–${group.at(-1)!.row}`} headers={['Hàng',...group[0].fields.map(f=>f.label)]} rows={group.map(record=>[record.row,...record.fields.map(f=>f.value)])} />
      : group.map((record,position)=><details className="excel-source-record" key={`${index}-${position}`} open={records.length<=3}>
        <summary>Sheet {record.sheet} · Hàng {record.row}</summary>
        {record.fields.length && record.complete ? <dl>{record.fields.map((field,i)=><div key={i}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl> : <pre className="source-page">{record.raw}</pre>}
      </details>))}
  </div>;
}
