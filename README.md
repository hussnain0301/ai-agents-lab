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

## Day 2 — Two agents talking over A2A

[A2A (Agent2Agent)](https://a2a-protocol.org) is an open standard for AI agents to discover each other and
hand off work. Each agent publishes an **agent card** (who it is, what it can do) and accepts tasks as
**JSON-RPC 2.0** messages over HTTP.

```
 customer complaint
        |
        v
 +------------------+   1. GET /.well-known/agent-card.json   +------------------+
 | Front Desk Agent | --------------------------------------> |   Triage Agent   |
 |  (A2A client)    |   2. POST message/send (the complaint)  |   (A2A server)   |
 |                  | --------------------------------------> |  Day 1 harness + |
 |                  | <-------------------------------------- |  qwen2.5:0.5b    |
 +------------------+   3. Task { category, priority, ... }   +------------------+
        |
        v
 routes to a team + drafts the customer reply
```

| File | Role |
|---|---|
| [src/a2a/protocol.js](src/a2a/protocol.js) | A2A helpers: messages, tasks, JSON-RPC errors, client calls |
| [src/a2a/triage-agent.js](src/a2a/triage-agent.js) | A2A server: publishes its agent card, wraps the Day 1 harness as the `triage-ticket` skill |
| [src/a2a/front-desk-agent.js](src/a2a/front-desk-agent.js) | A2A client: discovers the Triage Agent, delegates the complaint, routes it to a team and drafts the reply |
| [test/a2a.test.js](test/a2a.test.js) | 6 end-to-end tests: agent card, JSON-RPC errors (-32601, -32700, -32602), routing rules, full delegation |

```bash
npm run a2a:triage                                   # terminal 1: start the Triage Agent on :4001
npm run a2a:frontdesk -- "My parcel arrived broken"  # terminal 2: the Front Desk Agent handles a complaint
npm test                                             # run the A2A tests (needs Ollama running)
```

Example output:

```json
{
  "delegatedTo": "Triage Agent",
  "triage": { "category": "billing", "priority": "low", "summary": "I paid for premium but my account still shows the free plan." },
  "team": "Finance team",
  "customerReply": "Thanks for reaching out. We've passed your request to our Finance team, who will get back to you within 3 days."
}
```

The handoff works. The priority is still wrong here (paying without getting the product should be `high`),
which is the Day 1 model's weakness, not the protocol's. Because the agents only share the A2A contract,
a better Triage Agent can be swapped in without changing the Front Desk Agent at all.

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
src/a2a/           Day 2: Triage Agent (A2A server) + Front Desk Agent (A2A client)
test/              A2A end-to-end tests (node:test)
```
