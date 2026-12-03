// End-to-end test for the MCP server: start it as a real child process over stdio, the same way
// Claude Code does, and talk to it with JSON-RPC. Needs Ollama running with qwen2.5:0.5b pulled.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { CATEGORIES, PRIORITIES } from "../src/task.js";

let child;
let nextId = 1;
const pending = new Map();

function request(method, params) {
  const id = nextId++;
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  return new Promise((resolve) => pending.set(id, resolve));
}

before(() => {
  child = spawn(process.execPath, [fileURLToPath(new URL("../src/mcp/server.js", import.meta.url))], {
    stdio: ["pipe", "pipe", "ignore"],
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    const msg = JSON.parse(line); // also proves stdout carries only JSON-RPC
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  });
});

after(() => child.kill());

test("initialize negotiates the protocol and advertises tools", async () => {
  const res = await request("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "test", version: "0" },
  });
  assert.equal(res.result.protocolVersion, "2025-06-18");
  assert.ok(res.result.capabilities.tools);
  assert.equal(res.result.serverInfo.name, "ticket-triage");
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
});

test("tools/list returns both tools with input schemas", async () => {
  const res = await request("tools/list", {});
  const names = res.result.tools.map((t) => t.name);
  assert.deepEqual(names, ["triage_ticket", "route_ticket"]);
  assert.equal(res.result.tools[0].inputSchema.required[0], "ticket");
});

test("triage_ticket labels a ticket", async () => {
  const res = await request("tools/call", {
    name: "triage_ticket",
    arguments: { ticket: "The box arrived crushed and the plate inside is broken." },
  });
  assert.equal(res.result.isError, false);
  const out = res.result.structuredContent;
  assert.ok(CATEGORIES.includes(out.category), `category: ${out.category}`);
  assert.ok(PRIORITIES.includes(out.priority), `priority: ${out.priority}`);
  assert.deepEqual(JSON.parse(res.result.content[0].text), out);
});

test("route_ticket picks a team and drafts a reply", async () => {
  const res = await request("tools/call", {
    name: "route_ticket",
    arguments: { category: "billing", priority: "high", summary: "Charged twice." },
  });
  assert.equal(res.result.structuredContent.team, "Finance team");
  assert.match(res.result.structuredContent.customerReply, /within 1 hour/);
});

test("missing argument and unknown tool are rejected", async () => {
  assert.equal((await request("tools/call", { name: "triage_ticket", arguments: {} })).error.code, -32602);
  assert.equal((await request("tools/call", { name: "nope", arguments: {} })).error.code, -32602);
});

test("unknown method returns -32601", async () => {
  assert.equal((await request("resources/list", {})).error.code, -32601);
});
