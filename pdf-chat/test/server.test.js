// API tests with a fake RAG (no Ollama): upload -> ask, plus the error paths.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";

let server, base;
const fakeRag = {
  async index(pages) { return pages.filter((p) => p.text.trim()).map((p) => ({ id: "x", page: p.page, text: p.text })); },
  async ask(index, question) { return { answer: `You asked: ${question}`, sources: [{ page: 1, score: 0.9, text: index[0].text }] }; },
};

before(async () => {
  server = createApp(fakeRag).listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const upload = (body, name) => fetch(`${base}/api/upload`, { method: "POST", headers: { "X-Filename": encodeURIComponent(name) }, body });
const ask = (body) => fetch(`${base}/api/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body });

test("asking before uploading is a clear 400", async () => {
  const res = await ask(JSON.stringify({ question: "hi" }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Upload a document first/);
});

test("wrong file type is rejected with 400", async () => {
  const res = await upload("x", "photo.png");
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /PDF, .txt or .md/);
});

test("upload then ask returns the answer and its sources", async () => {
  const up = await upload("The KV cache saves memory.", "my notes.md");
  assert.equal(up.status, 200);
  assert.deepEqual(await up.json(), { name: "my notes.md", pages: 1, chunks: 1 });

  const res = await ask(JSON.stringify({ question: "What is the KV cache?" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.answer, "You asked: What is the KV cache?");
  assert.equal(body.sources[0].page, 1);
});

test("bad JSON and empty questions are 400s", async () => {
  assert.equal((await ask("not json")).status, 400);
  assert.equal((await ask(JSON.stringify({ question: "  " }))).status, 400);
});

test("the page is served at /", async () => {
  const res = await fetch(base);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Chat with your PDF/);
});
