// Minimal helpers for the A2A (Agent2Agent) protocol: JSON-RPC 2.0 over HTTP.
// Spec: https://a2a-protocol.org — we implement the small subset we need:
//   GET  /.well-known/agent-card.json   -> the agent's "business card" (who it is, what it can do)
//   POST /  { method: "message/send" }  -> send the agent a message, get back a Task with results
import { randomUUID } from "node:crypto";

export const AGENT_CARD_PATH = "/.well-known/agent-card.json";

// Standard JSON-RPC error codes used by A2A.
export const ERRORS = {
  PARSE: { code: -32700, message: "Invalid JSON payload" },
  INVALID_REQUEST: { code: -32600, message: "Invalid JSON-RPC request" },
  METHOD_NOT_FOUND: { code: -32601, message: "Method not found" },
  INVALID_PARAMS: { code: -32602, message: "Invalid parameters" },
  INTERNAL: { code: -32603, message: "Internal error" },
};

/** Build a user text message in A2A format. */
export function textMessage(text) {
  return { kind: "message", role: "user", messageId: randomUUID(), parts: [{ kind: "text", text }] };
}

/** Join all text parts of an A2A message into one string. */
export function messageText(message) {
  return (message?.parts ?? [])
    .filter((p) => p.kind === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

/** A finished A2A Task carrying one structured-data artifact. */
export function completedTask({ contextId, data, name }) {
  return {
    kind: "task",
    id: randomUUID(),
    contextId: contextId ?? randomUUID(),
    status: { state: "completed", timestamp: new Date().toISOString() },
    artifacts: [{ artifactId: randomUUID(), name, parts: [{ kind: "data", data }] }],
  };
}

/** A failed A2A Task with a human-readable reason. */
export function failedTask({ contextId, reason }) {
  return {
    kind: "task",
    id: randomUUID(),
    contextId: contextId ?? randomUUID(),
    status: {
      state: "failed",
      timestamp: new Date().toISOString(),
      message: { kind: "message", role: "agent", messageId: randomUUID(), parts: [{ kind: "text", text: reason }] },
    },
  };
}

/** Client side: fetch another agent's card. */
export async function fetchAgentCard(baseUrl) {
  const res = await fetch(new URL(AGENT_CARD_PATH, baseUrl));
  if (!res.ok) throw new Error(`Could not read agent card at ${baseUrl} (${res.status})`);
  return res.json();
}

/** Client side: send a message to another agent and return the JSON-RPC result. */
export async function sendMessage(agentUrl, message) {
  const res = await fetch(agentUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method: "message/send", params: { message } }),
  });
  const body = await res.json();
  if (body.error) throw new Error(`Agent error ${body.error.code}: ${body.error.message}`);
  return body.result;
}
