// Page layout: documents on the left, chat on the right. Holds the shared state.
import { useCallback, useEffect, useState } from "react";
import { api } from "./api.js";
import Documents from "./Documents.jsx";
import Chat from "./Chat.jsx";

export default function App() {
  const [docs, setDocs] = useState([]);
  const [models, setModels] = useState(null);
  const [scope, setScope] = useState(""); // "" = search all documents, otherwise one document id
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setDocs(await api.listDocuments());
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    api.health().then(setModels).catch(() => {});
  }, [refresh]);

  // If the chosen document was deleted, fall back to searching all of them.
  useEffect(() => {
    if (scope && !docs.some((d) => d.id === scope)) setScope("");
  }, [docs, scope]);

  return (
    <div className="app">
      <header>
        <h1>Doc Chat</h1>
        <span className="muted">Ask questions across your documents. Runs 100% locally.</span>
        {models && <span className="badge">{models.chatModel} · {models.embedModel}</span>}
      </header>
      {error && <div className="error banner">{error}</div>}
      <main>
        <Documents docs={docs} onChange={refresh} />
        <Chat docs={docs} scope={scope} setScope={setScope} />
      </main>
    </div>
  );
}
