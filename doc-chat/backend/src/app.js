// REST API (Express). The React frontend calls these; in production this also serves the built frontend.
//   GET    /api/health          models in use
//   GET    /api/documents       list uploaded files
//   POST   /api/documents       upload one file (raw bytes, name in X-Filename) -> 202 + a queued indexing job
//   GET    /api/jobs            recent indexing jobs (queued / running / done / failed)
//   GET    /api/jobs/:id        one job
//   DELETE /api/documents/:id   remove a file and its chunks
//   POST   /api/ask             { question, docId? } -> { answer, sources }  (waits its turn in the same queue)
import express from "express";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { extractPages } from "./pdf.js";
import { CHAT_MODEL, EMBED_MODEL } from "./ollama.js";
import { createQueue } from "./queue.js";

const MAX_UPLOAD = "20mb";
const MAX_QUESTION = 500;
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "../../frontend/dist");

// All model work (indexing and questions) goes through one queue, so Ollama gets one request at a time.
export function createApp(rag, queue = createQueue()) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (req, res) => res.json({ chatModel: CHAT_MODEL, embedModel: EMBED_MODEL, queue: queue.stats() }));

  app.get("/api/documents", async (req, res, next) => {
    try { res.json(await rag.listDocuments()); } catch (err) { next(err); }
  });

  app.post("/api/documents", express.raw({ type: () => true, limit: MAX_UPLOAD }), async (req, res, next) => {
    let name;
    try { name = basename(decodeURIComponent(req.get("X-Filename") ?? "")).trim().slice(0, 200); } catch { name = ""; }
    if (!name) return res.status(400).json({ error: "Missing file name (X-Filename header)." });
    const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!data.length) return res.status(400).json({ error: "The file is empty." });

    let pages;
    try { pages = await extractPages(data, name); } catch (err) { return res.status(400).json({ error: err.message }); }
    if (!pages.some((p) => p.text.trim())) return res.status(400).json({ error: "No text found in this file. Scanned PDFs need OCR first." });

    try {
      // Reply at once; the slow part (embedding every chunk) runs when the job's turn comes.
      const job = queue.add({ name }, async () => {
        try {
          return await rag.addDocument(name, pages);
        } catch (err) {
          throw new Error(`${err.message}. Is Ollama running?`);
        }
      });
      res.status(202).json(job);
    } catch (err) { next(err); }
  });

  app.get("/api/jobs", (req, res) => res.json(queue.list()));
  app.get("/api/jobs/:id", (req, res) => {
    const job = queue.get(req.params.id);
    if (!job) return res.status(404).json({ error: "Job not found." });
    res.json(job);
  });

  app.delete("/api/documents/:id", async (req, res, next) => {
    try {
      if (!(await rag.deleteDocument(req.params.id))) return res.status(404).json({ error: "Document not found." });
      res.status(204).end();
    } catch (err) { next(err); }
  });

  app.post("/api/ask", express.json({ limit: "10kb" }), async (req, res, next) => {
    try {
      const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
      const docId = typeof req.body?.docId === "string" && req.body.docId ? req.body.docId : undefined;
      if (!question) return res.status(400).json({ error: "Type a question." });
      if (question.length > MAX_QUESTION) return res.status(400).json({ error: `Keep the question under ${MAX_QUESTION} characters.` });

      const docs = await rag.listDocuments();
      if (!docs.length) return res.status(400).json({ error: "Upload a document first." });
      if (docId && !docs.some((d) => d.id === docId)) return res.status(404).json({ error: "Document not found." });

      res.json(await queue.run(() => rag.ask(question, { docId })));
    } catch (err) { next(err); }
  });

  if (existsSync(FRONTEND)) {
    app.use(express.static(FRONTEND));
    app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(join(FRONTEND, "index.html")));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: `Something went wrong: ${err.message}. Is Ollama running?` });
  });
  return app;
}
