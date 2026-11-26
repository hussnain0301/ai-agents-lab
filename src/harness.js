// The harness: everything wrapped around the raw model call that makes it dependable.
//
//   1. Decompose           - split the task into small steps, one field per model call
//   2. Few-shot prompts    - each step has its own rules and examples (src/task.js)
//   3. Constrained output  - Ollama JSON mode, so every reply is parseable JSON
//   4. Normalise           - fix harmless variations ("Billing" -> "billing")
//   5. Validate            - check each field against its allowed values
//   6. Repair loop         - on failure, tell the model exactly what was wrong and retry
//   7. Fallback            - after N attempts, use a safe default instead of crashing
//   8. Trace               - record every attempt so failures can be debugged later

import { chat } from "./ollama.js";
import { STEPS, validateField, normalise } from "./task.js";

const MAX_ATTEMPTS = 3;
const FALLBACK = { category: "other", priority: "medium", summary: "Needs manual triage." };

export function parseJson(text) {
  try {
    return { value: JSON.parse(text) };
  } catch {
    // Small models sometimes wrap JSON in prose or code fences; pull out the first {...} block.
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return { value: JSON.parse(match[0]) };
      } catch {}
    }
    return { error: "Reply was not valid JSON." };
  }
}

/** Run one step: ask for a single field, validate it, repair if needed. */
async function runStep(step, ticket, trace) {
  const messages = [
    { role: "system", content: step.prompt },
    { role: "user", content: `Ticket: ${JSON.stringify(ticket)}` },
  ];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const raw = await chat(messages, { json: true });
    const parsed = parseJson(raw);
    const value = parsed.error ? undefined : normalise(parsed.value)?.[step.key];
    const problems = parsed.error ? [parsed.error] : validateField(step, value);
    trace.push({ step: step.key, attempt, raw, problems });

    if (problems.length === 0) return { value, attempts: attempt, fallback: false };

    messages.push({ role: "assistant", content: raw });
    messages.push({
      role: "user",
      content: `Your answer was invalid:\n- ${problems.join("\n- ")}\nReply again with ONLY the corrected JSON object.`,
    });
  }
  return { value: FALLBACK[step.key], attempts: MAX_ATTEMPTS, fallback: true };
}

/** Run the triage task through the full harness. */
export async function triage(ticket) {
  const trace = [];
  const result = { attempts: 0, fallback: false };
  for (const step of STEPS) {
    const out = await runStep(step, ticket, trace);
    result[step.key] = out.value;
    result.attempts += out.attempts;
    result.fallback ||= out.fallback;
  }
  const { category, priority, summary, attempts, fallback } = result;
  return { category, priority, summary, attempts, fallback, trace };
}

/** Baseline for comparison: one plain call, no system prompt, no JSON mode, no checks. */
export async function triageBaseline(ticket) {
  const raw = await chat([
    {
      role: "user",
      content:
        `Classify this support ticket. Reply in JSON with category ` +
        `(billing/technical/account/shipping/other), priority (low/medium/high) and summary.\n\n${ticket}`,
    },
  ]);
  const parsed = parseJson(raw);
  return parsed.error ? { raw } : { ...parsed.value, raw };
}
