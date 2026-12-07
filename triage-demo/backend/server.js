// Local development server. Plain Node, no dependencies. (On Vercel, ../api/triage.js serves the API instead.)
//   GET  /health       -> { status: "ok" }
//   POST /api/triage   -> { category, priority, summary, matched }
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { triage, readTicket } from "./triage.js";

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
      const input = readTicket(body);
      if (input.error) return send(res, 400, { error: input.error });
      return send(res, 200, triage(input.ticket));
    }

    send(res, 404, { error: "Not found" });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`triage-api listening on http://localhost:${port}`));
}
