// The vector store against a real LanceDB in a temp folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";
import { tempDir } from "./helpers.js";

const chunk = (docId, page, text, vector) => ({ docId, page, text, vector });

test("search on an empty store returns nothing", async () => {
  const { dir, cleanup } = tempDir();
  try {
    const store = await createStore(dir);
    assert.deepEqual(await store.search([1, 0, 0]), []);
    assert.deepEqual(await store.listDocuments(), []);
  } finally { cleanup(); }
});

test("adds documents, finds the closest chunks with a 0..1 score, and filters by document", async () => {
  const { dir, cleanup } = tempDir();
  try {
    const store = await createStore(dir);
    await store.addDocument({ id: "d1", name: "a.pdf", pages: 2 }, [chunk("d1", 1, "about tokens", [1, 0, 0]), chunk("d1", 2, "about cache", [0, 1, 0])]);
    await store.addDocument({ id: "d2", name: "b.pdf", pages: 1 }, [chunk("d2", 1, "tokens again", [0.9, 0.1, 0])]);

    const hits = await store.search([1, 0, 0], { k: 2 });
    assert.deepEqual(hits.map((h) => [h.docId, h.docName, h.page]), [["d1", "a.pdf", 1], ["d2", "b.pdf", 1]]);
    assert.ok(hits[0].score > 0.99 && hits[0].score <= 1);
    assert.ok(!("vector" in hits[0]));

    const only = await store.search([1, 0, 0], { k: 5, docId: "d2" });
    assert.deepEqual(only.map((h) => h.docId), ["d2"]);

    const docs = await store.listDocuments();
    assert.deepEqual(docs.map((d) => [d.id, d.name, d.pages, d.chunks]), [["d1", "a.pdf", 2, 2], ["d2", "b.pdf", 1, 1]]);
  } finally { cleanup(); }
});

test("data survives a restart (a new store on the same folder)", async () => {
  const { dir, cleanup } = tempDir();
  try {
    const first = await createStore(dir);
    await first.addDocument({ id: "d1", name: "a.pdf", pages: 1 }, [chunk("d1", 1, "hello", [1, 0])]);
    const second = await createStore(dir);
    assert.equal((await second.listDocuments()).length, 1);
    assert.equal((await second.search([1, 0]))[0].text, "hello");
  } finally { cleanup(); }
});

test("deleteDocument removes the document and its chunks", async () => {
  const { dir, cleanup } = tempDir();
  try {
    const store = await createStore(dir);
    await store.addDocument({ id: "d1", name: "a.pdf", pages: 1 }, [chunk("d1", 1, "x", [1, 0])]);
    await store.addDocument({ id: "d2", name: "b.pdf", pages: 1 }, [chunk("d2", 1, "y", [0, 1])]);
    assert.equal(await store.deleteDocument("d1"), true);
    assert.equal(await store.deleteDocument("d1"), false);
    assert.deepEqual((await store.listDocuments()).map((d) => d.id), ["d2"]);
    assert.deepEqual((await store.search([1, 0], { k: 5 })).map((h) => h.docId), ["d2"]);
  } finally { cleanup(); }
});

test("ids with quotes cannot break the filter", async () => {
  const { dir, cleanup } = tempDir();
  try {
    const store = await createStore(dir);
    await store.addDocument({ id: "d1", name: "a.pdf", pages: 1 }, [chunk("d1", 1, "x", [1, 0])]);
    assert.deepEqual(await store.search([1, 0], { docId: "x' OR '1'='1" }), []);
    assert.equal(await store.deleteDocument("x' OR '1'='1"), false);
    assert.equal((await store.listDocuments()).length, 1);
  } finally { cleanup(); }
});
