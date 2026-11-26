# ai-agents-lab

A daily lab for hands-on AI engineering: local open-source models, harness engineering,
and later A2A (agent-to-agent) and MCP experiments.

## Day 1 — Harness engineering on a local open-source model

**Problem:** triage customer support tickets into a `category`, a `priority` and a one-line `summary`.

**Model:** [`qwen2.5:0.5b`](https://ollama.com/library/qwen2.5) (397 MB), run locally with [Ollama](https://ollama.com).
No API keys, no npm dependencies — just Node's built-in `fetch` against Ollama's REST API.

**Harness:** the code wrapped around the model call that turns an unreliable small model into
something you can measure and improve ([src/harness.js](src/harness.js)):

| Layer | What it does |
|---|---|
| Decompose | One model call per field (category → priority → summary) instead of one big prompt |
| Few-shot prompts | Each step has its own rules and examples ([src/task.js](src/task.js)), kept separate from the eval data |
| Constrained output | Ollama JSON mode, so every reply parses |
| Normalise + validate | Lower-cases values and checks them against the allowed lists |
| Repair loop | On an invalid answer, tells the model what was wrong and retries (up to 3 times) |
| Fallback | Returns a safe default instead of crashing |
| Trace | Records every attempt (`TRACE=1` to print it) |

### Results

15 hand-labelled tickets ([data/tickets.json](data/tickets.json)), temperature 0, fixed seed.
Full table in [results/report.md](results/report.md).

| | Category correct | Priority correct | Both correct |
|---|---|---|---|
| Raw model, single prompt | 27% | 40% | 13% |
| Harness | **47%** | **53%** | **33%** |

What we learned:

- The raw model returned valid JSON every time but answered `technical / high` for almost every ticket, so it was guessing.
- A first harness version (one prompt asking for all three fields) improved category but made priority **worse** (27%),
  because the model then answered `medium` for almost everything. The eval caught this; checking a few outputs by hand would not have.
- Splitting into one focused step per field fixed that. A 0.5B model handles one decision at a time much better than three at once.
- 33% is still low. The next things to try are a bigger model (`qwen2.5:1.5b` / `3b`) under the same harness, and fine-tuning with LoRA.

## Run it

```bash
# 1. Install Ollama (https://ollama.com/download), then pull the model
ollama pull qwen2.5:0.5b

# 2. Triage one ticket
npm run triage -- "My parcel never arrived and tracking hasn't updated in a week"

# 3. Run the eval (baseline vs harness) -> results/report.md
npm run eval

# Try a different model under the same harness
MODEL=qwen2.5:1.5b npm run eval
```

Requires Node 18+.

## Layout

```
src/ollama.js      Ollama REST client
src/task.js        The triage task: steps, prompts, allowed values, validation
src/harness.js     Harness (decompose, validate, repair, fallback, trace) + baseline
src/cli.js         Triage one ticket from the command line
data/tickets.json  Labelled eval set
eval/run-eval.js   Scores baseline vs harness, writes results/
```
