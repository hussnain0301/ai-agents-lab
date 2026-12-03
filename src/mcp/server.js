// Day 3: an MCP (Model Context Protocol) server that exposes the triage harness as tools.
// Any MCP client (Claude Code, Claude Desktop, Cursor, ...) can start this program and call its tools.
//
// Transport: stdio. The client starts this process and they exchange JSON-RPC 2.0 messages,
// one JSON object per line, over stdin/stdout. Logs MUST go to stderr, or they corrupt the stream.
//
// Spec: https://modelcontextprotocol.io/specification
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { triage } from "../harness.js";
import { MODEL } from "../ollama.js";
import { decide } from "../a2a/front-desk-agent.js";
import { CATEGORIES, PRIORITIES } from "../task.js";

const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "ticket-triage", version: "0.1.0" };

const TRIAGE_OUTPUT = {
  type: "object",
  properties: {
    category: { type: "string", enum: CATEGORIES },
    priority: { type: "string", enum: PRIORITIES },
    summary: { type: "string" },
  },
  required: ["category", "priority", "summary"],
};

// The tools this server offers. Each has a name, a description the AI reads to decide when to
// use it, a JSON Schema for its input, and a handler that does the work.
export const TOOLS = [
  {
    name: "triage_ticket",
    title: "Triage support ticket",
    description:
      `Label a customer support ticket with a category (${CATEGORIES.join(", ")}), ` +
      `a priority (${PRIORITIES.join(", ")}) and a one-line summary. Runs ${MODEL} locally via Ollama.`,
    inputSchema: {
      type: "object",
      properties: { ticket: { type: "string", description: "The customer's message, as written." } },
      required: ["ticket"],
    },
    outputSchema: TRIAGE_OUTPUT,
    async handler({ ticket }) {
      const { category, priority, summary } = await triage(ticket);
      return { category, priority, summary };
    },
  },
  {
    name: "route_ticket",
    title: "Route triaged ticket",
    description:
      "Given a ticket's category, priority and summary (for example from triage_ticket), " +
      "return the team that should handle it, a reply to send the customer and an internal note. No model call.",
    inputSchema: TRIAGE_OUTPUT,
    outputSchema: {
      type: "object",
      properties: { team: { type: "string" }, customerReply: { type: "string" }, internalNote: { type: "string" } },
      required: ["team", "customerReply", "internalNote"],
    },
    async handler(args) {
      return decide(args);
    },
  },
];

const log = (...args) => console.error("[mcp]", ...args);

/** Handle one JSON-RPC message. Returns the response, or null for notifications. */
export async function handle(msg) {
  const reply = (result) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  const isNotification = msg.id === undefined;

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: "Use triage_ticket to label a support ticket, then route_ticket to pick the team and draft a reply.",
      });
    }
    case "notifications/initialized":
      return null;
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS.map(({ handler, ...tool }) => tool) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${msg.params?.name}`);
      const args = msg.params?.arguments ?? {};
      const missing = tool.inputSchema.required.filter((key) => args[key] === undefined || args[key] === "");
      if (missing.length) return fail(-32602, `Missing required argument(s): ${missing.join(", ")}`);
      try {
        const result = await tool.handler(args);
        return reply({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false });
      } catch (err) {
        // Tool failures (e.g. Ollama not running) are reported to the AI as a result, not a protocol error,
        // so it can read the message and react.
        log(`${tool.name} failed:`, err.message);
        return reply({ content: [{ type: "text", text: `Tool failed: ${err.message}` }], isError: true });
      }
    }
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${msg.method}`);
  }
}

/** Read newline-delimited JSON-RPC from stdin and write responses to stdout. */
export function serveStdio() {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const response = await handle(msg);
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  });
  log(`${SERVER_INFO.name} ${SERVER_INFO.version} ready on stdio (model: ${MODEL})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serveStdio();
