// Starts the API. Data lives in backend/data (LanceDB files) unless DATA_DIR says otherwise.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { createRag } from "./rag.js";
import { createStore } from "./store.js";
import { CHAT_MODEL, EMBED_MODEL } from "./ollama.js";

const PORT = Number(process.env.PORT ?? 3002);
const DATA_DIR = process.env.DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "../data");

const store = await createStore(DATA_DIR);
createApp(createRag({ store })).listen(PORT, "127.0.0.1", () => {
  console.log(`doc-chat API on http://localhost:${PORT}  (chat: ${CHAT_MODEL}, embed: ${EMBED_MODEL}, data: ${DATA_DIR})`);
});
