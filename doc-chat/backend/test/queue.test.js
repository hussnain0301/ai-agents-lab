// The job queue on its own: order, one-at-a-time, status, errors, and the "full" limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createQueue, QueueFullError } from "../src/queue.js";

const tick = () => new Promise((r) => setTimeout(r, 5));

function gate() {
  let open;
  const promise = new Promise((r) => (open = r));
  return { promise, open };
}

test("jobs run one at a time, in the order they were added", async () => {
  const queue = createQueue({ concurrency: 1 });
  const order = [];
  let running = 0, maxRunning = 0;
  const work = (name) => async () => {
    running++; maxRunning = Math.max(maxRunning, running);
    order.push(`start ${name}`); await tick(); order.push(`end ${name}`);
    running--;
    return name;
  };
  const results = await Promise.all([queue.run(work("a")), queue.run(work("b")), queue.run(work("c"))]);
  assert.deepEqual(results, ["a", "b", "c"]);
  assert.equal(maxRunning, 1);
  assert.deepEqual(order, ["start a", "end a", "start b", "end b", "start c", "end c"]);
});

test("tracked jobs report status and their place in line", async () => {
  const queue = createQueue({ concurrency: 1 });
  const g = gate();
  const first = queue.add({ name: "first.pdf" }, () => g.promise.then(() => ({ id: "doc-1" })));
  const second = queue.add({ name: "second.pdf" }, async () => ({ id: "doc-2" }));
  await tick();

  assert.equal(queue.get(first.id).status, "running");
  assert.equal(queue.get(second.id).status, "queued");
  assert.equal(queue.get(second.id).position, 1);

  g.open();
  await queue.idle();
  assert.equal(queue.get(first.id).status, "done");
  assert.deepEqual(queue.get(first.id).result, { id: "doc-1" });
  assert.equal(queue.get(second.id).position, 0);
  assert.ok(queue.get(second.id).finishedAt);
  assert.deepEqual(queue.list().map((j) => j.name), ["second.pdf", "first.pdf"]); // newest first
});

test("a failing job is marked failed and the queue keeps going", async () => {
  const queue = createQueue();
  const bad = queue.add({ name: "bad" }, async () => { throw new Error("Ollama down"); });
  const good = queue.add({ name: "good" }, async () => "ok");
  await queue.idle();
  assert.equal(queue.get(bad.id).status, "failed");
  assert.equal(queue.get(bad.id).error, "Ollama down");
  assert.equal(queue.get(good.id).status, "done");
  await assert.rejects(queue.run(async () => { throw new Error("nope"); }), /nope/);
});

test("refuses new work when too many jobs are waiting", async () => {
  const queue = createQueue({ concurrency: 1, maxWaiting: 2 });
  const g = gate();
  queue.run(() => g.promise); // running
  queue.run(async () => 1);   // waiting 1
  queue.run(async () => 2);   // waiting 2
  assert.throws(() => queue.run(async () => 3), QueueFullError);
  assert.throws(() => queue.add({ name: "x" }, async () => 3), QueueFullError);
  g.open();
  await queue.idle();
  assert.equal(await queue.run(async () => "room again"), "room again");
});

test("keeps only the most recent finished jobs", async () => {
  const queue = createQueue({ keep: 2 });
  for (const name of ["a", "b", "c"]) queue.add({ name }, async () => name);
  await queue.idle();
  assert.deepEqual(queue.list().map((j) => j.name), ["c", "b"]);
});
