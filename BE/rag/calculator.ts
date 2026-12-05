// Evaluate a complete numeric expression with operator precedence. Never execute user text.
export function calculateExpression(input: string) {
  const expression = input.trim().replace(/[=?\s]+$/, "").replaceAll(",", ".").replaceAll("×", "*").replaceAll("÷", "/");
  if (expression.length > 140 || !/^[-+]?\d+(?:\.\d+)?(?:\s*[+*/-]\s*[-+]?\d+(?:\.\d+)?)+$/.test(expression)) return;
  const parts = expression.match(/(?:^[-+]?)\d+(?:\.\d+)?|[+*/-]\s*[-+]?\d+(?:\.\d+)?/g);
  if (!parts) return;
  let term = Number(parts[0]), total = 0;
  for (const part of parts.slice(1)) {
    const op = part[0], number = Number(part.slice(1));
    if (op === "*") term *= number;
    else if (op === "/") term /= number;
    else { total += term; term = op === "-" ? -number : number; }
  }
  const result = total + term;
  if (!Number.isFinite(result) || Math.abs(result) > Number.MAX_SAFE_INTEGER) return;
  const display = [parts[0], ...parts.slice(1).map(p => p[0] + " " + p.slice(1).trim())].join(" ");
  return display + " = " + (Number.isInteger(result) ? result : Number(result.toPrecision(15)));
}
