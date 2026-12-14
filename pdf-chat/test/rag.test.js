// Unit tests: no Ollama needed. A fake embedder turns text into word-count vectors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "../src/chunk.js";
import { cosine, topK } from "../src/search.js";
import { buildPrompt, createRag, NOT_FOUND } from "../src/rag.js";

const VOCAB = ["temperature", "random", "token", "text", "cache", "memory", "pizza"];
const fakeEmbed = async (texts) =>
  texts.map((t) => VOCAB.map((w) => (t.toLowerCase().match(new RegExp(w, "g")) || []).length));

const PAGES = [
  { page: 1, text: "A token is a small piece of text. Models read text as tokens." },
  { page: 2, text: "Temperature controls how random the answer is. Low temperature means less random." },
  { page: 3, text: "The KV cache keeps old keys and values in memory so the model is faster." },
];

test("chunkPages keeps page numbers and splits long pages with overlap", () => {
  const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
  const chunks = chunkPages([{ page: 7, text: long }], { size: 200, overlap: 50 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.page === 7 && c.text.length <= 200));
  // overlap: the start of each chunk repeats text from the end of the previous one
  assert.ok(chunks[0].text.includes(chunks[1].text.split(" ").slice(0, 3).join(" ")));
});

test("chunkPages drops empty pages and squashes whitespace", () => {
  const chunks = chunkPages([{ page: 1, text: "  \n " }, { page: 2, text: "a\n\n  b" }]);
  assert.deepEqual(chunks.map((c) => [c.page, c.text]), [[2, "a b"]]);
});

test("cosine and topK rank the closest chunks first", () => {
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.equal(cosine([0, 0], [1, 1]), 0);
  const hits = topK([1, 0], [{ id: "a", vector: [0, 1] }, { id: "b", vector: [1, 0.1] }], 1);
  assert.deepEqual(hits.map((h) => h.id), ["b"]);
});

test("buildPrompt numbers the sources with their pages", () => {
  const prompt = buildPrompt("What is a token?", [{ page: 3, text: "A token is a piece of text." }]);
  assert.match(prompt, /\[1\] \(page 3\) A token is a piece of text\./);
  assert.match(prompt, /Question: What is a token\?/);
});

test("ask retrieves the right page and passes it to the model", async () => {
  let seen;
  const chat = async (messages) => { seen = messages.at(-1).content; return "It controls randomness [1]."; };
  const rag = createRag({ embed: fakeEmbed, chat });
  const index = await rag.index(PAGES);
  const result = await rag.ask(index, "What does temperature do?", { k: 1 });
  assert.equal(result.answer, "It controls randomness [1].");
  assert.equal(result.sources[0].page, 2);
  assert.match(seen, /page 2/);
});

test("ask says not found without calling the model when nothing is relevant", async () => {
  let called = false;
  const rag = createRag({ embed: fakeEmbed, chat: async () => { called = true; return "made up"; } });
  const index = await rag.index(PAGES);
  const result = await rag.ask(index, "Best pizza?");
  assert.equal(result.answer, NOT_FOUND);
  assert.equal(called, false);
});
