import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";
import { triage } from "../triage.js";

let server;
let base;

before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const post = (body) =>
  fetch(`${base}/api/triage`, { method: "POST", headers: { "Content-Type": "application/json" }, body });

test("health check", async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok" });
});

test("triages a ticket and allows browser calls (CORS)", async () => {
  const res = await post(JSON.stringify({ ticket: "I was charged twice, please refund me." }));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const out = await res.json();
  assert.equal(out.category, "billing");
  assert.equal(out.priority, "high");
});

test("rejects empty, missing, too long and non-JSON input", async () => {
  assert.equal((await post(JSON.stringify({ ticket: "  " }))).status, 400);
  assert.equal((await post(JSON.stringify({}))).status, 400);
  assert.equal((await post(JSON.stringify({ ticket: "a".repeat(2001) }))).status, 400);
  assert.equal((await post("not json")).status, 400);
});

test("unknown route is 404", async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});

test("rules: category and priority", () => {
  const cases = [
    ["My parcel never arrived and tracking hasn't updated.", "shipping", "high"],
    ["The app crashes when I open settings.", "technical", "medium"],
    ["How do I change my password?", "account", "low"],
    ["Someone logged into my account from another country!", "account", "high"],
    ["It would be great if you added a dark mode.", "other", "low"],
  ];
  for (const [ticket, category, priority] of cases) {
    const out = triage(ticket);
    assert.equal(out.category, category, ticket);
    assert.equal(out.priority, priority, ticket);
  }
});
