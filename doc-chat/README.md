# Day 7 — Doc Chat: RAG with a real vector database

Day 6 ([pdf-chat](../pdf-chat)) chatted with one PDF held in memory, so it was gone after a restart.
Doc Chat is the proper version: a **React frontend**, a **Node/Express backend**, and **LanceDB** as the
vector database. You upload many files once. They stay on disk, and every question searches all of
them or just one. Everything runs locally with Ollama.

```
 React UI (Vite)  ──/api──►  Express API  ──►  Job queue (one at a time)  ──►  Ollama: nomic-embed-text, qwen2.5:1.5b
                                  │
                                  ▼
                       LanceDB (backend/data/)
                       documents: one row per file
                       chunks:    text + page + file + vector
```

**Upload:** the file is split into pages, then into 800-character chunks. Each chunk becomes a vector, and the vectors are saved in LanceDB.

**Ask:** the question becomes a vector, and LanceDB returns the 4 closest chunks. A search can be limited
to one file with a `doc_id` filter. Chunks scoring below 0.5 are dropped. The model answers only from
the remaining chunks and cites `[n]` with the file name and page, or replies "not found".

## Job queue

Indexing a file takes about 15 s, and local Ollama handles one request at a time. Without a queue, five uploads at
once would all hit the model together and every request would hang. With the queue:

- **An upload returns at once** (`202`) with a **job**. The slow part, embedding every chunk, runs in the background when
  that job's turn comes.
- **Jobs run one at a time, in arrival order.** Each job goes `queued (#2 in line)` → `running` → `done` or `failed`. The UI
  checks `/api/jobs` every second while something is waiting and shows each file's status.
- **Questions wait in the same line**, so Ollama never gets two requests at once.
- **Backpressure:** if 20 jobs are already waiting, new work gets `503 busy, try again` instead of piling up.
- **A failed job doesn't stop the line:** it is marked `failed` with the reason, and the next job starts.

This queue is kept in memory (`backend/src/queue.js`), so waiting jobs are lost if the backend restarts. A production
system would use Redis with BullMQ, or RabbitMQ or SQS. The idea is the same, but jobs survive restarts and many workers can share
the line.

## Run it

```bash
ollama pull nomic-embed-text
ollama pull qwen2.5:1.5b

# Backend (http://localhost:3002)
cd doc-chat/backend && npm install && npm start

# Frontend, in a second terminal (http://localhost:5173, forwards /api to the backend)
cd doc-chat/frontend && npm install && npm run dev
```

To run everything as one app, run `npm run build` in `frontend/`, then restart the backend. It serves the built UI
on http://localhost:3002.

Settings (environment variables for the backend): `PORT`, `DATA_DIR`, `MODEL`, `EMBED_MODEL`, `MIN_SCORE`, `OLLAMA_URL`.

## API

| Method | Path | What it does |
|--------|------|--------------|
| GET | `/api/health` | Models in use, plus how many jobs are running and waiting |
| GET | `/api/documents` | List uploaded files |
| POST | `/api/documents` | Upload one file: raw bytes, name in the `X-Filename` header. Limit 20 MB; PDF, .txt or .md. Returns `202` with a queued job |
| GET | `/api/jobs` | Recent indexing jobs and their status |
| GET | `/api/jobs/:id` | One job (`queued`, with its `position` in line, then `running`, then `done` with the document or `failed` with the error) |
| DELETE | `/api/documents/:id` | Remove a file and its chunks |
| POST | `/api/ask` | `{ question, docId? }` → `{ answer, sources: [{ docName, page, score, text }] }` |

## Files

| File | Job |
|------|-----|
| `backend/src/queue.js` | Job queue: one at a time, status, place in line, 503 when full |
| `backend/src/store.js` | LanceDB: create tables, add or delete documents, vector search with optional file filter |
| `backend/src/rag.js` | Chunk, embed and store a file; answer a question from the nearest chunks |
| `backend/src/app.js` | Express routes, input checks, error handling; serves `frontend/dist` if it was built |
| `backend/src/chunk.js`, `pdf.js`, `ollama.js` | Reused from Day 6 |
| `frontend/src/App.jsx` | Layout and shared state |
| `frontend/src/Documents.jsx` | Upload (several at once), live job status, list, delete |
| `frontend/src/Chat.jsx` | "Search in" picker, chat, collapsible sources |
| `frontend/src/api.js` | Client for the REST API |

## Tests

```bash
cd backend && npm test    # 30 tests: queue, a real LanceDB in a temp folder and a fake embedder (no Ollama needed)
cd frontend && npm test   # 6 tests for the API client
```

## Results

The test used two files: the Session-1 LLM guide PDF (18 pages, 47 chunks, indexed in about 14 s) and a short office handbook.

| Question | Searched | Answer | Time |
|----------|----------|--------|------|
| How many days of paid leave? | All files | "20 days of paid leave per year", from handbook.md (score 0.80) | 9 s |
| What is the KV cache? | All files | Correct, from PDF pages 11–12 | 13 s |
| How many days of paid leave? | Only the PDF | "Not found" (correct: the answer is in the other file) | 7 s |
| Who won the 2011 cricket world cup? | All files | "Not found" | 7 s |

**Queue test:** 3 files were uploaded at once (PDF, handbook, PDF again). Each upload answered in under 0.25 s, the
jobs list showed `running | #1 | #2`, and all 3 were indexed one after another in 32 s.

After deleting the handbook and restarting the backend, only the PDF was still listed, so the data persisted.

**Limits:** scanned PDFs need OCR first. Search covers meaning only; keyword search is not added yet. The 1.5B model is
slow on CPU and sometimes gives long answers.
