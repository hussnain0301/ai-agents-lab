// A job queue: work waits in line and runs a few at a time (default: one), in arrival order.
//
// Why: indexing a file takes ~15 s and the local Ollama model handles one request at a time. Without a
// queue, five uploads at once would all hit Ollama together, get slow, and the browser would wait on
// each request. With it, an upload returns at once as a "job", runs in the background when its turn
// comes, and the UI shows its status: queued (with place in line) -> running -> done / failed.
//
//   add(meta, fn) -> tracked job (uploads): status can be read later with get(id) / list()
//   run(fn)       -> promise of fn's result (questions): waits in the same line, not tracked
//
// This queue lives in memory, so it is lost on restart. Production systems use Redis + BullMQ,
// RabbitMQ or SQS for that, with the same idea.
import { randomUUID } from "node:crypto";

export class QueueFullError extends Error {
  constructor() {
    super("The server is busy right now. Try again in a minute.");
    this.status = 503;
  }
}

export function createQueue({ concurrency = 1, maxWaiting = 20, keep = 50 } = {}) {
  const waiting = []; // { fn, job?, resolve, reject }
  const jobs = new Map(); // tracked jobs, oldest first
  let running = 0;
  let idleWaiters = [];

  const now = () => new Date().toISOString();
  const view = (job) => ({ ...job, position: job.status === "queued" ? waiting.findIndex((w) => w.job === job) + 1 : 0 });

  function enqueue(fn, job) {
    // Backpressure: past a limit, say "busy" instead of piling up work nobody will wait for.
    if (running >= concurrency && waiting.length >= maxWaiting) throw new QueueFullError();
    return new Promise((resolve, reject) => {
      waiting.push({ fn, job, resolve, reject });
      pump();
    });
  }

  function pump() {
    while (running < concurrency && waiting.length) {
      const { fn, job, resolve, reject } = waiting.shift();
      running++;
      if (job) Object.assign(job, { status: "running", startedAt: now() });
      Promise.resolve()
        .then(fn)
        .then(
          (result) => { if (job) Object.assign(job, { status: "done", result, finishedAt: now() }); resolve(result); },
          (err) => { if (job) Object.assign(job, { status: "failed", error: err.message, finishedAt: now() }); reject(err); },
        )
        .finally(() => {
          running--;
          forgetOldJobs();
          pump();
          if (!running && !waiting.length) idleWaiters.splice(0).forEach((done) => done());
        });
    }
  }

  function forgetOldJobs() {
    const finished = [...jobs.values()].filter((j) => j.status === "done" || j.status === "failed");
    for (const job of finished.slice(0, Math.max(0, finished.length - keep))) jobs.delete(job.id);
  }

  return {
    add(meta, fn) {
      const job = { id: randomUUID(), ...meta, status: "queued", createdAt: now(), startedAt: null, finishedAt: null, result: null, error: null };
      enqueue(fn, job).catch(() => {}); // the outcome is stored on the job itself
      jobs.set(job.id, job);
      return view(job);
    },
    run: (fn) => enqueue(fn),
    get: (id) => (jobs.has(id) ? view(jobs.get(id)) : null),
    list: () => [...jobs.values()].reverse().map(view),
    stats: () => ({ running, waiting: waiting.length }),
    idle: () => (!running && !waiting.length ? Promise.resolve() : new Promise((r) => idleWaiters.push(r))),
  };
}
