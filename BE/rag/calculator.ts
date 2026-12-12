import { normalize } from "./parser";

// Evaluate arithmetic with a small parser. Text is never executed.
export function calculateExpression(input: string) {
  const raw = input.trim();
  if (raw.length > 140) return;
  const key = normalize(raw);
  const spoken = /\b(?:cong|tru|nhan|chia)\b/.test(key);
  const operators: Record<string, string> = { cong: "+", tru: "-", nhan: "*", chia: "/" };
  const expression = (spoken ? key
    .replace(/^(?:tinh(?: giup (?:minh|toi|em))? )/, "")
    .replace(/\s+(?:bang|la) bao nhieu[?.!\s]*$/, "")
    .replace(/(?<=\d)\s+(?:tin chi|dong|vnd)\b/g, "")
    .replace(/\b(?:cong|tru|nhan|chia)\b/g, word => operators[word])
    .replace(/\b\d{1,3}(?:\.\d{3})+(?=,|\s|$|[+*/)=?-])/g, number => number.replaceAll(".", "")) : raw)
    .replace(/[=?\s]+$/, "").replaceAll(",", ".").replaceAll("×", "*").replaceAll("÷", "/");
  if (expression.length > 140 || !/^[\d.\s()+*/-]+$/.test(expression)) return;
  const tokens = expression.match(/\d+(?:\.\d+)?|[()+*/-]|\./g) ?? [];
  let index = 0, binary = false;
  const next = () => tokens[index];

  const operand = (): number => {
    const token = tokens[index++];
    if (token === "+" || token === "-") {
      const value = operand();
      return token === "-" ? -value : value;
    }
    if (token === "(") {
      const value = sum();
      return tokens[index++] === ")" ? value : NaN;
    }
    return /^\d+(?:\.\d+)?$/.test(token ?? "") ? Number(token) : NaN;
  };
  const product = () => {
    let value = operand();
    while (next() === "*" || next() === "/") {
      const op = tokens[index++];
      binary = true;
      const right = operand();
      value = op === "*" ? value * right : value / right;
      if (!Number.isFinite(value)) return NaN;
    }
    return value;
  };
  function sum() {
    let value = product();
    while (next() === "+" || next() === "-") {
      const op = tokens[index++];
      binary = true;
      const right = product();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  const value = sum();
  if (!binary || index !== tokens.length || !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return;
  const display = expression.replace(/\s*([+*/-])\s*/g, " $1 ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
  return display + " = " + (Number.isInteger(value) ? value : Number(value.toPrecision(15)));
}
