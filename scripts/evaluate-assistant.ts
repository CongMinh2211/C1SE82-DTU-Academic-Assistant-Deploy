import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { answerQuestion } from "../BE/rag/answer";
import { withChatTiming } from "../BE/rag/chat-timing";
import { modelDeadline } from "../BE/rag/model";
import { normalize } from "../BE/rag/parser";
import type { Answer } from "../BE/rag/answer";
import type { Turn } from "../BE/rag/dialogue";

type Case = { question: string; status: string[]; terms: RegExp[]; forbidden?: RegExp; sources?: RegExp; marker?: string; expected?: string; reference?: string };
type Usage = { provider: string; model: string; inputTokens: number | null; outputTokens: number | null };
type Result = {
  id: string; turn: number; question: string; expected?: string; reference?: string; status: string; reason: string; ms: number; evidence: Answer["citations"];
  checks: Record<string, boolean>; response: string; validationErrors?: string[]; spans: {stage: string; step: string; ms: number; failed: boolean; error?: string}[]; usage?: Usage[];
};
const independent = (await readFile(new URL("./assistant-eval-independent.txt", import.meta.url), "utf8"))
  .replace(/^\uFEFF?/, "").replace(/^#.*\r?\n/m, "").trim().split(/\r?\n[ \t]*\r?\n/);
const dialogues = (await readFile(new URL("./assistant-eval-dialogues.txt", import.meta.url), "utf8"))
  .trim().split(/\r?\n[ \t]*\r?\n/);
function expectation(question: string, status: string, terms = "", sources = "", marker = ""): Case {
  return { question, status: status.split(","), terms: terms.split(";").filter(Boolean).map(term => new RegExp(term, "i")),
    sources: sources.trim() ? new RegExp(normalize(sources), "i") : undefined, marker };
}
const counters = new Map<string, number>();
const single = independent.flatMap(block => {
  const [header, ...questions] = block.split(/\r?\n/);
  const [group, statuses, terms, ...sources] = header.split("|");
  return questions.map(question => {
    const index = (counters.get(group) ?? 0) + 1;
    counters.set(group, index);
    return { id: group + "-" + index, cases: [expectation(question, statuses, terms, sources.join("|"))] };
  });
});
const sequences = dialogues.map(block => {
  const [id, ...turns] = block.split(/\r?\n/);
  return { id, cases: turns.map(line => {
    const [question, statuses, terms, sources, marker] = line.split("|");
    return expectation(question, statuses, terms, sources, marker);
  }) };
});
if (new Set(single.map(x=>x.cases[0].question)).size < 100 || new Set(sequences.map(x=>x.id)).size < 30)
  throw new Error("The benchmark requires 100 independent questions and 30 unique multi-turn scenarios.");

const filter = process.env.ASSISTANT_EVAL_FILTER?.split(",");
const holdout: { id: string; turns: (Record<"question" | "status" | "terms" | "source" | "expected" | "reference", string> & { marker?: string; forbidden?: string })[] }[] =
  JSON.parse(await readFile(new URL("./assistant-holdout.json", import.meta.url), "utf8"));
const scenarios = process.env.ASSISTANT_EVAL_HOLDOUT === "1" ? holdout.map(item => ({
  id: item.id, cases: item.turns.map(turn => ({...expectation(turn.question, turn.status, turn.terms, turn.source, turn.marker), expected: turn.expected, reference: turn.reference, forbidden: turn.forbidden ? new RegExp(turn.forbidden, "i") : undefined})),
})) : [...single,...sequences];
const list = scenarios.filter(item => !filter || filter.some(prefix => item.id === prefix || item.id.startsWith(prefix + "-")));
if (!list.length) throw new Error("No matching benchmark cases");
const sourceKey = (c: Answer["citations"][number]) => JSON.stringify([c.revisionId, c.chunkId, c.page, c.pageEnd, c.url]);
const report = resolve(process.env.ASSISTANT_EVAL_REPORT ?? "test-results/assistant-eval.json");
await mkdir(resolve(report, ".."), { recursive: true });
const results: Result[] = [];
let next = 0;
const startedAt = new Date().toISOString();

async function worker() {
  for (;;) {
    const scenario = list[next++];
    if (!scenario) return;
    const history: Turn[] = [];
    for (const [idx, item] of scenario.cases.entries()) {
      const start = performance.now();
      const deadline = modelDeadline(35000);
      const prior = history.at(-1)?.citations ?? [];
      const result = await withChatTiming("eval:" + scenario.id + ":" + (idx + 1), async (timing) => {
        let answer: Answer;
        try { answer = await answerQuestion(item.question, history, process.env.ASSISTANT_EVAL_WEB === "1", deadline); }
        catch {
          answer = { status: "error", reason: deadline.aborted ? "chat_timeout" : "exception", content: "", citations: [], retrieval: [], webStatus: "not_requested" };
        }
        timing.reason = answer.reason;
        const checks: Record<string, boolean> = {
          status: item.status.includes(answer.status),
          content: item.terms.every(term => term.test(normalize(answer.content).replace(/\s+/g, " "))),
          style: !/^(?:Dịch vụ AI|Không thể xử lý câu hỏi|Mình chưa soạn được thư hoàn chỉnh|I couldn't complete the draft)/i.test(answer.content) && answer.content.trim().length > 0,
          markerIntegrity: [...answer.content.matchAll(/\[(\d+)\]/g)].every(([, id]) => answer.citations.some(c => c.id === id)),
        };
        if (item.sources) checks.reference = answer.citations.some(c => item.sources?.test(normalize(c.title)) && c.quote.trim() &&
          (!/^\d+$/.test(item.marker ?? "") || c.page === Number(item.marker)));
        if (item.forbidden) checks.noInventedDetails = !item.forbidden.test(normalize(answer.content));
        if (item.marker === "edition") checks.exactEdition = answer.citations.some(c => c.url === item.reference);
        if (item.marker === "reuse") checks.reusedPriorSources = prior.length > 0 && JSON.stringify(prior.map(sourceKey)) === JSON.stringify(answer.citations.map(sourceKey));
        if (item.marker === "short") checks.short = answer.content.trim().split(/\s+/).length <= 90;
        return { id: scenario.id, turn: idx + 1, question: item.question, expected: item.expected, reference: item.reference, status: answer.status, reason: answer.reason,
          ms: Math.round(performance.now() - start), evidence: answer.citations, checks, response: answer.content, validationErrors: answer.validationErrors,
          spans: timing.spans, usage: (timing as { usage?: Usage[] }).usage };
      });
      history.push({ role: "user", content: item.question }, { role: "assistant", content: result.response, status: result.status, citations: result.evidence });
      results.push(result);
    }
  }
}
const concurrency = Number(process.env.ASSISTANT_EVAL_CONCURRENCY || 2);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error("Concurrency must be 1–4.");
await Promise.all(Array.from({ length: concurrency }, worker));
const passed = (item: Result) => Object.values(item.checks).every(Boolean);
const order = results.map(item => item.ms).sort((a, b) => a - b);
const pct = (p: number) => order[Math.ceil(order.length * p) - 1];
const observations = results.flatMap(item => item.usage ?? []);
const rates: Record<string, { input: number; output: number }> = JSON.parse(process.env.ASSISTANT_EVAL_RATES_JSON || "{}");
const priced = observations.flatMap(usage => {
  const rate = rates[usage.provider + "/" + usage.model];
  return rate && Number.isFinite(rate.input) && Number.isFinite(rate.output) && rate.input >= 0 && rate.output >= 0 &&
    usage.inputTokens !== null && usage.outputTokens !== null
    ? [(usage.inputTokens * rate.input + usage.outputTokens * rate.output) / 1_000_000] : [];
});
const summary = { scenarios: list.length, independent: list.filter(item=>item.cases.length===1).length,
  dialogues: list.filter(item=>item.cases.length>1).length, turns: results.length, passed: results.filter(passed).length,
  allTurnsPassed: list.filter(item => results.filter(result => result.id === item.id).every(passed)).length,
  p50Ms: pct(.5), p95Ms: pct(.95), timeouts: results.filter(item=>item.reason === "chat_timeout").length,
  providerTimeoutTurns: results.filter(item => item.spans.some(span => span.error === "timeout")).length,
  timedModelSteps: results.flatMap(item => item.spans.filter(span => span.step.includes(":"))).length,
  reportedUsageSteps: observations.filter(u => u.inputTokens !== null && u.outputTokens !== null).length,
  reportedInputTokens: observations.reduce((sum,u) => sum + (u.inputTokens ?? 0), 0),
  reportedOutputTokens: observations.reduce((sum,u) => sum + (u.outputTokens ?? 0), 0),
  pricedSteps: priced.length,
  estimatedUsdOfPricedSteps: priced.length ? priced.reduce((sum, cost) => sum + cost, 0) : null,
};
await writeFile(report, JSON.stringify({ startedAt, summary, results: results.sort((a, b) => a.id.localeCompare(b.id) || a.turn - b.turn) }, null, 2));
console.log("assistant_eval", JSON.stringify({ report, ...summary }));
process.exit(0);
