// End-to-end tests for the A2A agents. Needs Ollama running with qwen2.5:0.5b pulled.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTriageAgent } from "../src/a2a/triage-agent.js";
import { handleComplaint, decide } from "../src/a2a/front-desk-agent.js";
import { AGENT_CARD_PATH } from "../src/a2a/protocol.js";
import { CATEGORIES, PRIORITIES } from "../src/task.js";

let server;
let baseUrl;

before(async () => {
  server = createTriageAgent();
  await new Promise((resolve) => server.listen(0, resolve)); // port 0 = any free port
  baseUrl = `http://localhost:${server.address().port}/`;
});

after(() => server.close());

const rpc = (body) =>
  fetch(baseUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body }).then((r) => r.json());

test("triage agent publishes an agent card", async () => {
  const card = await fetch(new URL(AGENT_CARD_PATH, baseUrl)).then((r) => r.json());
  assert.equal(card.name, "Triage Agent");
  assert.equal(card.url, baseUrl);
  assert.equal(card.skills[0].id, "triage-ticket");
});

test("unknown JSON-RPC method returns -32601", async () => {
  const res = await rpc(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tasks/explode", params: {} }));
  assert.equal(res.error.code, -32601);
});

test("malformed JSON returns -32700", async () => {
  const res = await rpc("{not json");
  assert.equal(res.error.code, -32700);
});

test("message without text returns -32602", async () => {
  const res = await rpc(
    JSON.stringify({ jsonrpc: "2.0", id: 2, method: "message/send", params: { message: { role: "user", parts: [] } } })
  );
  assert.equal(res.error.code, -32602);
});

test("front desk routes using its own rules", () => {
  const d = decide({ category: "shipping", priority: "high", summary: "Item arrived broken." });
  assert.equal(d.team, "Logistics team");
  assert.match(d.customerReply, /within 1 hour/);
  assert.equal(d.internalNote, "[HIGH] Item arrived broken.");
});

test("front desk delegates a complaint to the triage agent over A2A", async () => {
  const out = await handleComplaint("The box arrived crushed and the plate inside is broken.", baseUrl);
  assert.equal(out.delegatedTo, "Triage Agent");
  assert.ok(CATEGORIES.includes(out.triage.category), `category: ${out.triage.category}`);
  assert.ok(PRIORITIES.includes(out.triage.priority), `priority: ${out.triage.priority}`);
  assert.equal(typeof out.triage.summary, "string");
  assert.ok(out.team && out.customerReply);
});
