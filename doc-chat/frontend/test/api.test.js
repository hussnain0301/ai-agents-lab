// The API client, with a fake fetch (no backend needed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../src/api.js";

function fakeFetch(status, body) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({ url, ...init });
    return { ok: status < 400, status, json: async () => body };
  };
  return { fetch, calls };
}

test("uploadDocument sends raw bytes with the encoded file name", async () => {
  const { fetch, calls } = fakeFetch(201, { id: "1", name: "my notes.pdf" });
  const file = { name: "my notes.pdf", type: "application/pdf" };
  const doc = await createApi(fetch).uploadDocument(file);
  assert.equal(doc.id, "1");
  assert.equal(calls[0].url, "/api/documents");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers["X-Filename"], "my%20notes.pdf");
  assert.equal(calls[0].body, file);
});

test("ask sends the question and only includes docId when one is chosen", async () => {
  const { fetch, calls } = fakeFetch(200, { answer: "a", sources: [] });
  const api = createApi(fetch);
  await api.ask("why?");
  await api.ask("why?", "doc-1");
  assert.deepEqual(JSON.parse(calls[0].body), { question: "why?" });
  assert.deepEqual(JSON.parse(calls[1].body), { question: "why?", docId: "doc-1" });
});

test("errors from the backend are thrown with its message", async () => {
  const { fetch } = fakeFetch(400, { error: "Upload a document first." });
  await assert.rejects(createApi(fetch).ask("hi"), /Upload a document first/);
});

test("deleteDocument handles the empty 204 reply", async () => {
  const fetch = async () => ({ ok: true, status: 204, json: async () => { throw new Error("no body"); } });
  assert.equal(await createApi(fetch).deleteDocument("1"), null);
});

test("a backend that is down gives a friendly message", async () => {
  const fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(createApi(fetch).listDocuments(), /Can't reach the backend/);
});

test("listJobs reads the indexing queue", async () => {
  const { fetch, calls } = fakeFetch(200, [{ id: "j1", status: "queued", position: 1 }]);
  const jobs = await createApi(fetch).listJobs();
  assert.equal(calls[0].url, "/api/jobs");
  assert.equal(jobs[0].position, 1);
});
