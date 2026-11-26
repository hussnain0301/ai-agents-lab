// Eval: run every labelled ticket through the baseline and the harness, score both,
// and write results/report.md + results/results.json.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { triage, triageBaseline } from "../src/harness.js";
import { validate, normalise, STEPS } from "../src/task.js";
import { MODEL } from "../src/ollama.js";

const tickets = JSON.parse(await readFile(new URL("../data/tickets.json", import.meta.url), "utf8"));

const rows = [];
for (const t of tickets) {
  const base = normalise(await triageBaseline(t.ticket));
  const harn = await triage(t.ticket);
  const row = {
    id: t.id,
    ticket: t.ticket,
    expected: { category: t.category, priority: t.priority },
    baseline: {
      category: base.category ?? null,
      priority: base.priority ?? null,
      valid: validate(base).length === 0,
      raw: base.raw,
    },
    harness: {
      category: harn.category,
      priority: harn.priority,
      summary: harn.summary,
      attempts: harn.attempts,
      fallback: harn.fallback,
      valid: !harn.fallback,
    },
  };
  rows.push(row);
  const mark = (r) => (r.category === t.category ? "ok" : "x ") + " " + (r.priority === t.priority ? "ok" : "x ");
  console.log(`#${String(t.id).padStart(2)}  baseline [${mark(row.baseline)}]  harness [${mark(row.harness)}]  model calls: ${harn.attempts}`);
}

const pct = (n) => `${Math.round((n / rows.length) * 100)}%`;
const score = (key) => ({
  valid: pct(rows.filter((r) => r[key].valid).length),
  category: pct(rows.filter((r) => r[key].category === r.expected.category).length),
  priority: pct(rows.filter((r) => r[key].priority === r.expected.priority).length),
  both: pct(rows.filter((r) => r[key].category === r.expected.category && r[key].priority === r.expected.priority).length),
});
const summary = { model: MODEL, tickets: rows.length, baseline: score("baseline"), harness: score("harness") };
// The harness makes one call per step, so anything above STEPS.length means a repair retry happened.
const retries = rows.filter((r) => r.harness.attempts > STEPS.length).length;
const fallbacks = rows.filter((r) => r.harness.fallback).length;

console.table({ baseline: summary.baseline, harness: summary.harness });

const report = `# Eval report

Model: \`${MODEL}\` | Tickets: ${rows.length} | Generated: ${new Date().toISOString()}

| | Valid output | Category correct | Priority correct | Both correct |
|---|---|---|---|---|
| Baseline (raw model) | ${summary.baseline.valid} | ${summary.baseline.category} | ${summary.baseline.priority} | ${summary.baseline.both} |
| Harness | ${summary.harness.valid} | ${summary.harness.category} | ${summary.harness.priority} | ${summary.harness.both} |

Tickets that needed a repair retry: ${retries} | Fallbacks: ${fallbacks}

## Per ticket

| # | Ticket | Expected | Baseline | Harness |
|---|---|---|---|---|
${rows
  .map(
    (r) =>
      `| ${r.id} | ${r.ticket} | ${r.expected.category} / ${r.expected.priority} | ${r.baseline.category ?? "-"} / ${r.baseline.priority ?? "-"} | ${r.harness.category} / ${r.harness.priority} |`
  )
  .join("\n")}
`;

await mkdir(new URL("../results/", import.meta.url), { recursive: true });
await writeFile(new URL("../results/results.json", import.meta.url), JSON.stringify({ summary, retries, fallbacks, rows }, null, 2));
await writeFile(new URL("../results/report.md", import.meta.url), report);
console.log("Wrote results/report.md and results/results.json");
