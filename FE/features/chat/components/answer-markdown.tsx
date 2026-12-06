import { Fragment, type ReactNode } from "react";

// Render a small Markdown subset as React elements. Raw HTML is always text.
const divider = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim());
const listItem = /^(\s*)([-*•]|\d+[.)]) +(.+)$/;
const fence = /^\x60{3}\w*\s*$/;
const heading = /^#{1,4} +(.+)$/;
type Inline = (value: string) => ReactNode;

function formatted(line: string, inline: Inline) {
  return line.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4)
      return <strong key={i}>{inline(part.slice(2, -2))}</strong>;
    if (part.charCodeAt(0) === 96 && part.charCodeAt(part.length - 1) === 96 && part.length > 2)
      return <code key={i}>{part.slice(1, -1)}</code>;
    return <Fragment key={i}>{inline(part)}</Fragment>;
  });
}
export function AnswerMarkdown({ content, inline }: { content: string; inline: Inline }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length;) {
    const index = i, line = lines[i++];
    if (!line.trim()) continue;
    if (fence.test(line)) {
      const code: string[] = [];
      while (i < lines.length && !fence.test(lines[i])) code.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push(<pre className="answer-code" key={index}><code>{code.join("\n")}</code></pre>);
    } else if (line.includes("|") && divider.test(lines[i] ?? "") && cells(line).length === cells(lines[i]).length) {
      const headers = cells(line);
      const rows: string[][] = [];
      i++;
      while (i < lines.length && lines[i].includes("|") && cells(lines[i]).length === headers.length) rows.push(cells(lines[i++]));
      blocks.push(<div className="table-scroll" key={index}><table>
        <thead><tr>{headers.map((cell, j) => <th key={j} scope="col">{formatted(cell, inline)}</th>)}</tr></thead>
        <tbody>{rows.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{formatted(cell, inline)}</td>)}</tr>)}</tbody>
      </table></div>);
    } else {
      const item = listItem.exec(line);
      const title = heading.exec(line);
      if (item) {
        const numbered = /^\d/.test(item[2]);
        const List = numbered ? "ol" : "ul";
        const items = [item[3]];
        for (let next = listItem.exec(lines[i] ?? ""); next && /^\d/.test(next[2]) === numbered; next = listItem.exec(lines[i] ?? "")) {
          items.push(next[3]);
          i++;
        }
        blocks.push(<List key={index} start={numbered ? parseInt(item[2], 10) : undefined}>{items.map((text, j) =>
          <li key={j}>{formatted(text, inline)}</li>)}</List>);
      } else if (title) {
        blocks.push(<p key={index}><strong>{formatted(title[1], inline)}</strong></p>);
      } else {
        const paragraph = [line];
        while (lines[i]?.trim() && !listItem.test(lines[i]) && !fence.test(lines[i]) && !heading.test(lines[i]) &&
          !(lines[i].includes("|") && divider.test(lines[i + 1] ?? ""))) paragraph.push(lines[i++]);
        blocks.push(<p key={index}>{formatted(paragraph.join("\n"), inline)}</p>);
      }
    }
  }
  return <>{blocks}</>;
}
