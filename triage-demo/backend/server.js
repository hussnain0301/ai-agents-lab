// Backend API. Plain Node, no dependencies.
//   GET  /health       -> { status: "ok" }          (Render uses this to check the service is up)
//   POST /api/triage   -> { category, priority, summary, matched }
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { triage } from "./triage.js";

const MAX_LENGTH = 2000;

// Which websites may call this API from the browser. "*" is fine for a public demo;
// set ALLOWED_ORIGIN to your Vercel URL to lock it down.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? "*";

function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(status === 204 ? undefined : JSON.stringify(body));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error("Body too large");
  }
  return JSON.parse(raw);
}

export function createApp() {
  return createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;

    if (req.method === "OPTIONS") return send(res, 204); // browser CORS pre-check
    if (req.method === "GET" && path === "/health") return send(res, 200, { status: "ok" });
    if (req.method === "GET" && path === "/") return send(res, 200, { name: "triage-api", endpoints: ["GET /health", "POST /api/triage"] });

    if (req.method === "POST" && path === "/api/triage") {
      let body;
      try {
        body = await readJson(req);
      } catch {
        return send(res, 400, { error: "Send JSON like {\"ticket\": \"...\"}" });
      }
      const ticket = typeof body?.ticket === "string" ? body.ticket.trim() : "";
      if (!ticket) return send(res, 400, { error: "\"ticket\" must be a non-empty string" });
      if (ticket.length > MAX_LENGTH) return send(res, 400, { error: `"ticket" must be at most ${MAX_LENGTH} characters` });
      return send(res, 200, triage(ticket));
    }

    send(res, 404, { error: "Not found" });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000); // Render sets PORT for us
  createApp().listen(port, () => console.log(`triage-api listening on http://localhost:${port}`));
}
