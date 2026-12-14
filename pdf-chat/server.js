// Local website for chatting with a document. Plain Node, no framework.
//   GET  /             -> the page (public/index.html)
//   POST /api/upload   -> body = raw file bytes, header X-Filename; indexes it
//   POST /api/ask      -> {"question": "..."} -> {answer, sources}
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extractPages } from "./src/pdf.js";
import { createRag } from "./src/rag.js";
import { CHAT_MODEL, EMBED_MODEL } from "./src/ollama.js";

const MAX_UPLOAD = 20 * 1024 * 1024;
const PAGE = new URL("./public/index.html", import.meta.url);

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

async function readBody(req, limit) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) throw Object.assign(new Error(`File is larger than ${limit / 1024 / 1024} MB.`), { status: 413 });
    parts.push(part);
  }
  return Buffer.concat(parts);
}

export function createApp(rag = createRag()) {
  let doc = null; // { name, pages, index } - one document at a time

  return createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    try {
      if (req.method === "GET" && path === "/") return send(res, 200, await readFile(PAGE), "text/html; charset=utf-8");
      if (req.method === "GET" && path === "/api/status") {
        return send(res, 200, { models: { chat: CHAT_MODEL, embed: EMBED_MODEL }, document: doc && { name: doc.name, pages: doc.pages, chunks: doc.index.length } });
      }

      if (req.method === "POST" && path === "/api/upload") {
        const name = decodeURIComponent(req.headers["x-filename"] ?? "");
        const data = await readBody(req, MAX_UPLOAD);
        const pages = await extractPages(data, name).catch((err) => { throw Object.assign(err, { status: 400 }); });
        const index = await rag.index(pages);
        if (!index.length) return send(res, 400, { error: "No text found. Scanned (image-only) PDFs aren't supported." });
        doc = { name, pages: pages.length, index };
        return send(res, 200, { name, pages: pages.length, chunks: index.length });
      }

      if (req.method === "POST" && path === "/api/ask") {
        if (!doc) return send(res, 400, { error: "Upload a document first." });
        let question;
        try {
          question = String(JSON.parse(await readBody(req, 10_000)).question ?? "").trim();
        } catch {
          return send(res, 400, { error: 'Send JSON like {"question": "..."}' });
        }
        if (!question) return send(res, 400, { error: "Type a question." });
        if (question.length > 500) return send(res, 400, { error: "Keep the question under 500 characters." });
        return send(res, 200, await rag.ask(doc.index, question));
      }

      send(res, 404, { error: "Not found" });
    } catch (err) {
      const status = err.status ?? 500;
      send(res, status, { error: status === 500 ? `Something went wrong: ${err.message}. Is Ollama running?` : err.message });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3001);
  createApp().listen(port, "127.0.0.1", () => console.log(`pdf-chat on http://localhost:${port}`));
}
