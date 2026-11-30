// Triage Agent: an A2A server that wraps the Day 1 harness.
// Other agents discover it via its agent card and send it tickets with "message/send".
//
// Run:  npm run a2a:triage        (listens on http://localhost:4001)
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { triage } from "../harness.js";
import { MODEL } from "../ollama.js";
import { AGENT_CARD_PATH, ERRORS, messageText, completedTask, failedTask } from "./protocol.js";

export function agentCard(url) {
  return {
    protocolVersion: "0.3.0",
    name: "Triage Agent",
    description: `Labels a customer support ticket with a category, a priority and a one-line summary. Runs ${MODEL} locally.`,
    url,
    version: "0.1.0",
    preferredTransport: "JSONRPC",
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["application/json"],
    skills: [
      {
        id: "triage-ticket",
        name: "Triage support ticket",
        description: "Returns { category: billing|technical|account|shipping|other, priority: low|medium|high, summary }.",
        tags: ["support", "classification"],
        examples: ["I was charged twice for my order, please refund one."],
      },
    ],
  };
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const rpcError = (id, err) => ({ jsonrpc: "2.0", id: id ?? null, error: err });

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

/** Handle one JSON-RPC request and return the response object. */
async function handleRpc(rpc) {
  if (rpc?.jsonrpc !== "2.0" || typeof rpc.method !== "string") return rpcError(rpc?.id, ERRORS.INVALID_REQUEST);
  if (rpc.method !== "message/send") return rpcError(rpc.id, ERRORS.METHOD_NOT_FOUND);

  const message = rpc.params?.message;
  const ticket = messageText(message);
  if (!ticket) return rpcError(rpc.id, { ...ERRORS.INVALID_PARAMS, message: "Message must contain a text part." });

  try {
    const { trace, ...result } = await triage(ticket);
    return { jsonrpc: "2.0", id: rpc.id, result: completedTask({ contextId: message.contextId, data: result, name: "triage" }) };
  } catch (err) {
    // The model being unreachable is a failed task, not a protocol error.
    return { jsonrpc: "2.0", id: rpc.id, result: failedTask({ contextId: message.contextId, reason: err.message }) };
  }
}

export function createTriageAgent() {
  const server = createServer(async (req, res) => {
    const { port } = server.address();
    const baseUrl = `http://localhost:${port}/`;

    if (req.method === "GET" && req.url === AGENT_CARD_PATH) return send(res, 200, agentCard(baseUrl));
    if (req.method !== "POST" || req.url !== "/") return send(res, 404, { error: "Not found" });

    let rpc;
    try {
      rpc = JSON.parse(await readBody(req));
    } catch {
      return send(res, 200, rpcError(null, ERRORS.PARSE));
    }
    send(res, 200, await handleRpc(rpc));
  });
  return server;
}

// Start the server when run directly (not when imported by tests).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4001);
  createTriageAgent().listen(port, () => {
    console.log(`Triage Agent listening on http://localhost:${port}/`);
    console.log(`Agent card: http://localhost:${port}${AGENT_CARD_PATH}`);
  });
}
