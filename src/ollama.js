// Minimal client for a local Ollama server (https://github.com/ollama/ollama/blob/main/docs/api.md).
// Uses only Node's built-in fetch, so the project has zero npm dependencies.

export const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";
export const MODEL = process.env.MODEL ?? "qwen2.5:0.5b";

/**
 * Send a chat request and return the assistant's text.
 * @param {Array<{role: string, content: string}>} messages
 * @param {{json?: boolean, temperature?: number}} opts
 */
export async function chat(messages, { json = false, temperature = 0 } = {}) {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages,
      stream: false,
      ...(json ? { format: "json" } : {}),
      options: { temperature, seed: 42 },
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama returned ${res.status}: ${await res.text()}`);
  }
  const body = await res.json();
  return body.message.content;
}
