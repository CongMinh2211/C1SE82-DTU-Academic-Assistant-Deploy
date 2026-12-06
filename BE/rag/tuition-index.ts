import { db } from "../db";
import { normalize } from "./parser";

export function tuitionTableDocument(title: string, scope: string) {
  return /\bhoc phi\b/.test(normalize(title)) && /\bdon vi\s*:?\s*dong\b/.test(normalize(scope));
}

export async function storeTuitionRows(
  revision: { id: string; title: string; scope: string },
  chunks: { id: string; text: string }[],
) {
  if (!tuitionTableDocument(revision.title, revision.scope)) return 0;
  const entries = chunks.flatMap(chunk => {
    const line = chunk.text.split("\n").find(text => /^\d+\s*\|/.test(text));
    if (!line) return [];
    const [, name, rawCode, credit, semester, ...notes] = line.split("|").map(value => value.trim());
    const code = rawCode?.replace(/\s/g, "").toLowerCase();
    if (!name || !code || !/^\d{3}(?:\([a-z]+\))?$/.test(code) || credit === undefined || semester === undefined)
      return [];
    return [[chunk.id, revision.id, code, name, credit, semester, notes.join(" | ")]];
  });
  for (let offset = 0; offset < entries.length; offset += 100) {
    const batch = entries.slice(offset, offset + 100);
    await db().prepare(
      `INSERT INTO tuition_table_rows(chunk_id,revision_id,major_code,major_name,credit_amount,semester_amount,notes)
       VALUES ${batch.map(() => "(?,?,?,?,?,?,?)").join(",")}
       ON CONFLICT(chunk_id) DO NOTHING`,
    ).run(...batch.flat());
  }
  return entries.length;
}
