export type DocumentBlock = {text:string} | {headers:string[];rows:string[][]};

function cells(line:string, delimiter:string) {
  const value=delimiter==='|' ? line.trim().replace(/^\|/, '').replace(/\|$/, '') : line;
  return value.split(delimiter==='|' ? /(?<!\\)\|/ : '\t').map(cell=>cell.trim().replace(/\\\|/g,'|'));
}

// Chỉ dựng bảng có dấu phân cột rõ ràng; giữ lại mọi đoạn chưa nhận diện.
export function documentTables(text:string):DocumentBlock[] {
  const lines=text.split(/\r?\n/), blocks:DocumentBlock[]=[];let plain:string[]=[];
  const flush=()=>{if(plain.length){blocks.push({text:plain.join('\n')});plain=[];}};
  for(let i=0;i<lines.length;) {
    const markdown=lines[i].includes('|') && !!lines[i+1] && cells(lines[i+1],'|').every(cell=>/^:?-{3,}:?$/.test(cell));
    const delimiter=markdown?'|':'\t', headers=cells(lines[i],delimiter);
    if(headers.length<2 || headers.some(h=>!h) || (!markdown && !lines[i].includes('\t'))) {plain.push(lines[i++]);continue;}
    let end=i+(markdown?2:1);const rows:string[][]=[];
    while(end<lines.length && lines[end].includes(delimiter)) {
      const row=cells(lines[end],delimiter);if(row.length!==headers.length)break;
      rows.push(row);end++;
    }
    if(!rows.length || (!markdown && rows.length<2)) {plain.push(lines[i++]);continue;}
    flush();blocks.push({headers,rows});i=end;
  }
  flush();return blocks;
}

export function excelRecords(text:string) {
  const matches=[...text.matchAll(/\[Sheet (.*?) \| Hàng (\d+)\]\s*([\s\S]*?)(?=\[Sheet |$)/g)];
  return matches.map(record=>({sheet:record[1],row:record[2],raw:record[0],complete:record[3].split(/\s+\|\s+/).every(field=>/^(.*?):\s*([\s\S]*)$/.test(field)),fields:record[3].split(/\s+\|\s+/).map(field=>{
    const match=field.match(/^(.*?):\s*([\s\S]*)$/);
    return match?{label:match[1].replace(/\s*\([A-Z]+\d+\)$/, ''),value:match[2].trim()}:null;
  }).filter((field):field is {label:string;value:string}=>!!field)}));
}
