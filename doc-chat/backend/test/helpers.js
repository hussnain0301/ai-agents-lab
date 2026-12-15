// Shared test helpers: a temp folder for a throwaway LanceDB, and a fake embedder (no Ollama needed).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "doc-chat-test-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// Turns text into word-count vectors over a tiny vocabulary, so similar texts get similar vectors.
const VOCAB = ["temperature", "random", "token", "text", "cache", "memory", "pizza", "cheese"];
export const fakeEmbed = async (texts) =>
  texts.map((t) => VOCAB.map((w) => (t.toLowerCase().match(new RegExp(w, "g")) || []).length + 0.01));
