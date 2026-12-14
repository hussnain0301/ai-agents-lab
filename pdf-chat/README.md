# pdf-chat

Upload a PDF and ask it questions. The answers come only from your document, with page numbers,
and everything runs on your own PC with free Ollama models. Nothing is sent to the internet.

This is **RAG (Retrieval-Augmented Generation)**: find the right part of the document first, then let
the model answer from that part.

```
 PREPARE (once per document)
   PDF ──> text per page ──> chunks (~800 chars, 150 overlap) ──> nomic-embed-text ──> vectors in memory
           src/pdf.js        src/chunk.js                          src/ollama.js

 ASK (every question)
   question ──> vector ──> 4 closest chunks (cosine similarity) ──> qwen2.5:1.5b + "answer only from these" ──> answer + pages
                           src/search.js                             src/rag.js
                           if even the best chunk scores < 0.5: "I couldn't find that in the document." (model not called)
```

| File | Role |
|---|---|
| [src/pdf.js](src/pdf.js) | PDF → text per page (pdfjs-dist). `.txt` / `.md` also work |
| [src/chunk.js](src/chunk.js) | Splits pages into overlapping chunks that keep their page number |
| [src/ollama.js](src/ollama.js) | Embeddings (`nomic-embed-text`) and chat (`qwen2.5:1.5b`) through Ollama |
| [src/search.js](src/search.js) | Cosine similarity + top-k |
| [src/rag.js](src/rag.js) | `index()` and `ask()`: retrieval, grounded prompt with numbered sources, "not found" guard |
| [server.js](server.js) + [public/index.html](public/index.html) | Local website: upload a file, chat with it |
| [cli.js](cli.js) | Same thing in the terminal |
| [test/](test) | 14 tests with a fake model (no Ollama needed): chunking, search, prompt, PDF reading, API |

## Run it

```bash
ollama pull nomic-embed-text      # 274 MB, turns text into vectors
ollama pull qwen2.5:1.5b          # ~1 GB, writes the answers

cd pdf-chat
npm install                       # pdfjs-dist, for reading PDFs
npm start                         # http://localhost:3001: upload a PDF and ask
npm run ask -- notes.pdf "What is the KV cache?"   # or from the terminal
npm test
```

## Results on the Session-1 LLM Engineering guide (18 pages, Roman Urdu + English)

Indexing: 47 chunks in ~15 s on CPU. Search found the right page for every question below.

| Question | qwen2.5:0.5b | qwen2.5:1.5b |
|---|---|---|
| What is the KV cache? | Wrong: invented "GPU ↔ CPU transfer" details | Right: stores keys and values to avoid recalculating |
| What temperature for JSON extraction? | "Not found" (the answer was on page 6) | Right: temperature 0 |
| What is speculative decoding? | Wrong | Half right: says faster, misses the small draft model |
| Who won the cricket world cup? | Not found ✓ | Not found ✓ |

What we learned:

- **Retrieval was never the problem; the answering model was.** The 0.5B model invented details even with the
  right page in front of it, so the default is 1.5B (about 25–30 s per answer on CPU).
- **The "not found" guard matters.** "Cricket" matches the document's cricket analogy (score 0.61), so the
  score check alone doesn't catch it. The instruction "say not found if the sources don't contain it" did.
- **Limits:** scanned (image-only) PDFs have no text to read. One document at a time, kept in memory.
