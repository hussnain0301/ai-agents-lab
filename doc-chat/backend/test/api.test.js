// HTTP API with a fake RAG (no Ollama, no database) and a real job queue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { createQueue } from "../src/queue.js";
import { makePdf } from "./pdf.test.js";

function fakeRag() {
  const docs = [];
  return {
    docs,
    async listDocuments() { return docs; },
    async addDocument(name, pages) {
      if (name.startsWith("fail")) throw new Error("ECONNREFUSED");
      const doc = { id: `id-${docs.length + 1}`, name, pages: pages.length, chunks: pages.length };
      docs.push(doc);
      return doc;
    },
    async deleteDocument(id) {
      const i = docs.findIndex((d) => d.id === id);
      if (i < 0) return false;
      docs.splice(i, 1);
      return true;
    },
    async ask(question, { docId } = {}) {
      if (question === "boom") throw new Error("ECONNREFUSED");
      return { answer: `You asked: ${question}`, sources: [{ docId: docId ?? "id-1", docName: "a.pdf", page: 1, text: "t", score: 0.9 }] };
    },
  };
}

async function withServer(fn, queue = createQueue()) {
  const rag = fakeRag();
  const server = createApp(rag, queue).listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base, rag, queue); } finally { server.close(); }
}

const upload = (base, name, body) =>
  fetch(`${base}/api/documents`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(name) }, body });
const ask = (base, body) =>
  fetch(`${base}/api/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
async function uploadAndWait(base, queue, name, body) {
  const job = await (await upload(base, name, body)).json();
  await queue.idle();
  return (await fetch(`${base}/api/jobs/${job.id}`)).json();
}

test("upload returns a queued job; when it finishes the document is listed; then delete it", async () => {
  await withServer(async (base, rag, queue) => {
    const res = await upload(base, "my notes.pdf", makePdf(["Tokens", "Cache"]));
    assert.equal(res.status, 202);
    const job = await res.json();
    assert.equal(job.name, "my notes.pdf");
    assert.ok(["queued", "running"].includes(job.status));

    await queue.idle();
    const done = await (await fetch(`${base}/api/jobs/${job.id}`)).json();
    assert.equal(done.status, "done");
    assert.deepEqual([done.result.name, done.result.pages], ["my notes.pdf", 2]);
    assert.deepEqual((await (await fetch(`${base}/api/jobs`)).json()).map((j) => j.id), [job.id]);

    assert.deepEqual((await (await fetch(`${base}/api/documents`)).json()).map((d) => d.name), ["my notes.pdf"]);
    assert.equal((await fetch(`${base}/api/documents/${done.result.id}`, { method: "DELETE" })).status, 204);
    assert.equal((await fetch(`${base}/api/documents/${done.result.id}`, { method: "DELETE" })).status, 404);
    assert.equal((await fetch(`${base}/api/jobs/nope`)).status, 404);
  });
});

test("a failed indexing job shows its error with a hint", async () => {
  await withServer(async (base, rag, queue) => {
    const job = await uploadAndWait(base, queue, "fail.txt", Buffer.from("hello"));
    assert.equal(job.status, "failed");
    assert.match(job.error, /ECONNREFUSED.*Is Ollama running/);
  });
});

test("upload rejects missing name, bad types and empty files straight away (no job)", async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/api/documents`, { method: "POST", body: "x" })).status, 400);
    const bad = await upload(base, "photo.png", Buffer.from("x"));
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /PDF, .txt or .md/);
    assert.equal((await upload(base, "empty.txt", Buffer.from("  "))).status, 400);
    assert.deepEqual(await (await fetch(`${base}/api/jobs`)).json(), []);
  });
});

test("a full queue answers 503 busy for uploads and questions", async () => {
  const queue = createQueue({ maxWaiting: 0 });
  let release;
  queue.run(() => new Promise((r) => (release = r))); // occupy the only slot
  await withServer(async (base, rag) => {
    rag.docs.push({ id: "id-1", name: "a.txt", pages: 1, chunks: 1 });
    const up = await upload(base, "a.txt", Buffer.from("hello"));
    assert.equal(up.status, 503);
    assert.match((await up.json()).error, /busy/i);
    assert.equal((await ask(base, { question: "hi" })).status, 503);
    release();
  }, queue);
});

test("ask validates the question and needs at least one document", async () => {
  await withServer(async (base, rag, queue) => {
    assert.equal((await ask(base, { question: "hi" })).status, 400); // no documents yet
    await uploadAndWait(base, queue, "a.txt", Buffer.from("hello"));
    assert.equal((await ask(base, { question: "  " })).status, 400);
    assert.equal((await ask(base, { question: "x".repeat(501) })).status, 400);
    assert.equal((await ask(base, { question: "hi", docId: "missing" })).status, 404);

    const res = await ask(base, { question: "hi", docId: "id-1" });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.answer, "You asked: hi");
    assert.equal(body.sources[0].docId, "id-1");
  });
});

test("model errors become a 500 with a hint", async () => {
  await withServer(async (base, rag) => {
    rag.docs.push({ id: "id-1", name: "a.txt", pages: 1, chunks: 1 });
    const res = await ask(base, { question: "boom" });
    assert.equal(res.status, 500);
    assert.match((await res.json()).error, /Is Ollama running/);
  });
});

test("health shows the models and the queue", async () => {
  await withServer(async (base) => {
    const body = await (await fetch(`${base}/api/health`)).json();
    assert.ok(body.chatModel && body.embedModel);
    assert.deepEqual(body.queue, { running: 0, waiting: 0 });
  });
});
