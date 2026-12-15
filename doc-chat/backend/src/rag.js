// RAG over many documents:
//   addDocument(): pages -> chunks -> vectors -> saved in LanceDB   (once per file)
//   ask():         question -> vector -> nearest chunks (all files or one) -> model answer with [n] citations
import { randomUUID } from "node:crypto";
import { chunkPages } from "./chunk.js";
import { chat as ollamaChat, embed as ollamaEmbed } from "./ollama.js";

export const NOT_FOUND = "I couldn't find that in your documents.";
// Below this similarity a chunk is treated as unrelated; if none pass, the model is not asked at all.
export const MIN_SCORE = Number(process.env.MIN_SCORE ?? 0.5);

const SYSTEM =
  "You answer questions using ONLY the numbered sources given. Each source names its file and page. " +
  "Cite the sources you used like [1] or [2]. Keep the answer to 1-3 sentences. " +
  `If the sources do not contain the answer, reply exactly: ${NOT_FOUND}`;

export function buildPrompt(question, hits) {
  const sources = hits.map((h, i) => `[${i + 1}] (${h.docName}, page ${h.page}) ${h.text}`).join("\n\n");
  return `Sources:\n${sources}\n\nQuestion: ${question}`;
}

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

export function createRag({ store, embed = ollamaEmbed, chat = ollamaChat }) {
  return {
    listDocuments: () => store.listDocuments(),
    deleteDocument: (id) => store.deleteDocument(id),

    async addDocument(name, pages) {
      const chunks = chunkPages(pages);
      if (!chunks.length) throw badRequest("No text found in this file. Scanned PDFs need OCR first.");
      const vectors = await embed(chunks.map((c) => c.text), "document");
      const doc = { id: randomUUID(), name, pages: pages.length, chunks: chunks.length, createdAt: new Date().toISOString() };
      await store.addDocument(doc, chunks.map((c, i) => ({ ...c, vector: vectors[i] })));
      return doc;
    },

    async ask(question, { docId, k = 4, minScore = MIN_SCORE } = {}) {
      const [queryVector] = await embed([question], "query");
      const sources = (await store.search(queryVector, { k, docId })).filter((h) => h.score >= minScore);
      if (!sources.length) return { answer: NOT_FOUND, sources };

      const answer = (await chat([
        { role: "system", content: SYSTEM },
        { role: "user", content: buildPrompt(question, sources) },
      ])).trim();
      // The model said the answer isn't there: don't show sources that look like evidence.
      if (answer.includes("couldn't find that")) return { answer: NOT_FOUND, sources: [] };
      return { answer, sources };
    },
  };
}
