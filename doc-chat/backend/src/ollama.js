// Local models through Ollama's REST API (no API keys, nothing leaves the PC).
export const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";
// 1.5b, not the Day 1 0.5b: on the session guide PDF the 0.5b model invented details even with the
// right page in front of it, while 1.5b answered from the sources (see README).
export const CHAT_MODEL = process.env.MODEL ?? "qwen2.5:1.5b";
export const EMBED_MODEL = process.env.EMBED_MODEL ?? "nomic-embed-text";

async function post(path, body) {
  const res = await fetch(`${OLLAMA_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Ollama ${path} failed (${res.status}): ${await res.text()}`);
  return res.json();
}

// Step 2 of RAG: text -> vector of numbers that captures its meaning.
// nomic-embed-text expects a prefix saying whether the text is a document or a question.
export async function embed(texts, kind = "document") {
  const prefix = kind === "query" ? "search_query: " : "search_document: ";
  const vectors = [];
  for (let i = 0; i < texts.length; i += 32) {
    const batch = texts.slice(i, i + 32).map((t) => prefix + t);
    const { embeddings } = await post("/api/embed", { model: EMBED_MODEL, input: batch });
    vectors.push(...embeddings);
  }
  return vectors;
}

export async function chat(messages) {
  const { message } = await post("/api/chat", {
    model: CHAT_MODEL,
    messages,
    stream: false,
    options: { temperature: 0, seed: 42 },
  });
  return message.content;
}
