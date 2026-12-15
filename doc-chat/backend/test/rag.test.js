// RAG flow with a real LanceDB but a fake embedder and fake chat model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";
import { buildPrompt, createRag, NOT_FOUND } from "../src/rag.js";
import { fakeEmbed, tempDir } from "./helpers.js";

async function setup(chat = async () => "Answer [1]") {
  const { dir, cleanup } = tempDir();
  const calls = [];
  const rag = createRag({
    store: await createStore(dir),
    embed: fakeEmbed,
    chat: async (messages) => { calls.push(messages); return chat(messages); },
  });
  return { rag, calls, cleanup };
}

test("buildPrompt numbers sources with file name and page", () => {
  const prompt = buildPrompt("Why?", [{ docName: "a.pdf", page: 3, text: "Because." }]);
  assert.equal(prompt, "Sources:\n[1] (a.pdf, page 3) Because.\n\nQuestion: Why?");
});

test("addDocument chunks, embeds and stores a file; ask answers from the right file", async () => {
  const { rag, calls, cleanup } = await setup();
  try {
    const doc = await rag.addDocument("ml.pdf", [{ page: 1, text: "A token is a piece of text." }, { page: 2, text: "Temperature makes output random." }]);
    await rag.addDocument("food.pdf", [{ page: 1, text: "Pizza has cheese." }]);
    assert.deepEqual([doc.name, doc.pages, doc.chunks], ["ml.pdf", 2, 2]);
    assert.match(doc.id, /^[0-9a-f-]{36}$/);

    const result = await rag.ask("What does temperature do to random output?");
    assert.equal(result.answer, "Answer [1]");
    assert.deepEqual([result.sources[0].docName, result.sources[0].page], ["ml.pdf", 2]);
    assert.match(calls[0][1].content, /\[1\] \(ml\.pdf, page 2\)/);
  } finally { cleanup(); }
});

test("ask can be limited to one document", async () => {
  const { rag, cleanup } = await setup();
  try {
    const ml = await rag.addDocument("ml.pdf", [{ page: 1, text: "Pizza token text." }]);
    await rag.addDocument("food.pdf", [{ page: 1, text: "Pizza cheese pizza." }]);
    const { sources } = await rag.ask("pizza", { docId: ml.id, minScore: 0 });
    assert.ok(sources.length > 0);
    assert.ok(sources.every((s) => s.docId === ml.id));
  } finally { cleanup(); }
});

test("ask returns NOT_FOUND without calling the model when nothing is close enough", async () => {
  const { rag, calls, cleanup } = await setup();
  try {
    await rag.addDocument("ml.pdf", [{ page: 1, text: "A token is a piece of text." }]);
    const result = await rag.ask("cheese pizza", { minScore: 0.9 });
    assert.equal(result.answer, NOT_FOUND);
    assert.equal(calls.length, 0);
  } finally { cleanup(); }
});

test("the model's NOT_FOUND reply hides the sources", async () => {
  const { rag, cleanup } = await setup(async () => NOT_FOUND);
  try {
    await rag.addDocument("ml.pdf", [{ page: 1, text: "A token is a piece of text." }]);
    const result = await rag.ask("token", { minScore: 0 });
    assert.deepEqual(result, { answer: NOT_FOUND, sources: [] });
  } finally { cleanup(); }
});

test("addDocument rejects files with no text", async () => {
  const { rag, cleanup } = await setup();
  try {
    await assert.rejects(rag.addDocument("scan.pdf", [{ page: 1, text: "   " }]), /No text found/);
  } finally { cleanup(); }
});
