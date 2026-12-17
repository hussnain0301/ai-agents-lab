// Right panel: pick where to search, ask a question, see answers with their sources.
import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

export default function Chat({ docs, scope, setScope }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef(null);

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, and React must not get it back.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(e) {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setQuestion("");
    setMessages((m) => [...m, { role: "user", text: q }]);
    setBusy(true);
    try {
      const { answer, sources } = await api.ask(q, scope);
      setMessages((m) => [...m, { role: "bot", text: answer, sources }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "bot", text: err.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel chat">
      <div className="scope">
        <label htmlFor="scope">Search in</label>
        <select id="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">All documents ({docs.length})</option>
          {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      <div className="messages">
        {messages.length === 0 && (
          <p className="muted center">Ask anything about your documents. Answers cite the file and page.</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role} ${m.error ? "error" : ""}`}>
            <div>{m.text}</div>
            {m.sources?.length > 0 && (
              <details>
                <summary>{m.sources.length} source(s)</summary>
                <ol>
                  {m.sources.map((s, j) => (
                    <li key={j}>
                      <b>{s.docName}</b>, page {s.page} <span className="muted">(match {s.score.toFixed(2)})</span>
                      <div className="snippet">{s.text.length > 300 ? `${s.text.slice(0, 300)}…` : s.text}</div>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </div>
        ))}
        {busy && <div className="msg bot muted">Thinking… (a local model can take ~30 s)</div>}
        <div ref={bottom} />
      </div>

      <form onSubmit={send}>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={docs.length ? "Ask a question…" : "Upload a document first"}
          maxLength={500}
          disabled={!docs.length}
        />
        <button disabled={busy || !question.trim() || !docs.length}>Ask</button>
      </form>
    </section>
  );
}
