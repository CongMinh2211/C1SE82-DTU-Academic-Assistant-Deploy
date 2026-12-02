export type TuitionRow = { section: string } | { values: string[] };

// Chỉ dựng lại bảng khi nhận ra đủ sáu cột; phần chưa nhận diện luôn giữ nguyên.
export function tuitionTable(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const start = lines.findIndex((line, i) => /^STT$/i.test(line) && /^Chuyên ngành$/i.test(lines[i+1] || "") && /^Mã CN$/i.test(lines[i+2] || "") && /^Đơn giá tín chỉ$/i.test(lines[i+3] || "") && /^Học phí/i.test(lines[i+4] || "") && /^Học phí/i.test(lines[i+5] || ""));
  if (start < 0) return null;
  const headers = lines.slice(start,start+6), rows: TuitionRow[] = [];
  let i = start+6, count=0;
  const money = (value: string) => /^\d{1,3}(?:[,.]\d{3})+(?:\s*(?:đ|đồng|VNĐ))?$/i.test(value);
  while (i < lines.length) {
    if (/^[IVX]+\.\s+\S/.test(lines[i])) { rows.push({section:lines[i++]}); continue; }
    if (!/^\d{1,3}$/.test(lines[i])) break;
    let code=i+2;
    while (code<Math.min(i+12,lines.length) && !/^\d{2,4}$/.test(lines[code])) code++;
    if (code>=lines.length || !/^\d{2,4}$/.test(lines[code]) || !lines.slice(code+1,code+4).every(money) || lines.slice(code+1,code+4).length!==3) break;
    rows.push({values:[lines[i],lines.slice(i+1,code).join(" "),...lines.slice(code,code+4)]});
    count++;i=code+4;
  }
  return count ? {headers,rows,before:lines.slice(0,start).join("\n"),after:lines.slice(i).join("\n")} : null;
}
