// RAG = Retrieval-Augmented Generation: find the right part of the document, then let the model
// answer from that part only.
//   index(): pages -> chunks -> vectors          (once per document)
//   ask():   question -> vector -> top chunks -> model answer with [n] citations
import { chunkPages } from "./chunk.js";
import { topK } from "./search.js";
import { chat as ollamaChat, embed as ollamaEmbed } from "./ollama.js";

export const NOT_FOUND = "I couldn't find that in the document.";
// Below this similarity the best chunk is treated as unrelated, and the model is not asked at all.
export const MIN_SCORE = Number(process.env.MIN_SCORE ?? 0.5);

const SYSTEM =
  "You answer questions about a document using ONLY the numbered sources given. " +
  "Cite the sources you used like [1] or [2]. Keep the answer to 1-3 sentences. " +
  `If the sources do not contain the answer, reply exactly: ${NOT_FOUND}`;

export function buildPrompt(question, hits) {
  const sources = hits.map((h, i) => `[${i + 1}] (page ${h.page}) ${h.text}`).join("\n\n");
  return `Sources:\n${sources}\n\nQuestion: ${question}`;
}

export function createRag({ embed = ollamaEmbed, chat = ollamaChat } = {}) {
  return {
    async index(pages, options) {
      const chunks = chunkPages(pages, options);
      const vectors = await embed(chunks.map((c) => c.text), "document");
      return chunks.map((c, i) => ({ ...c, vector: vectors[i] }));
    },

    async ask(index, question, { k = 4, minScore = MIN_SCORE } = {}) {
      const [queryVector] = await embed([question], "query");
      const hits = topK(queryVector, index, k).filter((h) => h.score >= minScore);
      const sources = hits.map(({ vector, ...hit }) => hit);
      if (!hits.length) return { answer: NOT_FOUND, sources };

      const answer = await chat([
        { role: "system", content: SYSTEM },
        { role: "user", content: buildPrompt(question, hits) },
      ]);
      return { answer: answer.trim(), sources };
    },
  };
}
