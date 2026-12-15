// Left panel: upload files (one or many), watch them move through the indexing queue,
// and see/delete what is in the vector database.
import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

const ACTIVE = new Set(["queued", "running"]);

export default function Documents({ docs, onChange }) {
  const input = useRef(null);
  const [jobs, setJobs] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const active = jobs.some((j) => ACTIVE.has(j.status));

  async function loadJobs() {
    try {
      setJobs(await api.listJobs());
    } catch {
      /* the banner in App already shows when the backend is down */
    }
  }

  useEffect(() => {
    loadJobs();
  }, []);

  // While anything is queued or running, check the queue every second.
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(loadJobs, 1000);
    return () => clearInterval(timer);
  }, [active]);

  // When a job finishes, the document list has changed.
  const doneCount = jobs.filter((j) => j.status === "done").length;
  useEffect(() => {
    if (doneCount) onChange();
  }, [doneCount, onChange]);

  async function upload(files) {
    setError("");
    setSending(true);
    // Each upload returns straight away with a job; the server indexes them one by one.
    for (const file of files) {
      try {
        await api.uploadDocument(file);
      } catch (err) {
        setError(`${file.name}: ${err.message}`);
      }
    }
    setSending(false);
    if (input.current) input.current.value = "";
    loadJobs();
  }

  async function remove(doc) {
    if (!window.confirm(`Delete "${doc.name}" from the database?`)) return;
    try {
      await api.deleteDocument(doc.id);
    } catch (err) {
      setError(err.message);
    }
    onChange();
  }

  const shownJobs = jobs.filter((j) => ACTIVE.has(j.status) || j.status === "failed").slice(0, 10);

  return (
    <aside className="panel">
      <h2>Your documents</h2>
      <label className={`upload ${sending ? "disabled" : ""}`}>
        <input ref={input} type="file" accept=".pdf,.txt,.md" multiple disabled={sending} onChange={(e) => upload([...e.target.files])} />
        {sending ? "Sending…" : "+ Upload PDF, .txt or .md"}
      </label>
      {error && <div className="error">{error}</div>}

      {shownJobs.length > 0 && (
        <ul className="jobs">
          {shownJobs.map((j) => (
            <li key={j.id} className={j.status}>
              <span className="name" title={j.name}>{j.name}</span>
              <span className="status">
                {j.status === "queued" && `In line (#${j.position})`}
                {j.status === "running" && "Indexing…"}
                {j.status === "failed" && `Failed: ${j.error}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      {docs.length === 0 ? (
        <p className="muted">No documents yet. Upload one to start.</p>
      ) : (
        <ul className="docs">
          {docs.map((d) => (
            <li key={d.id}>
              <div>
                <div className="name" title={d.name}>{d.name}</div>
                <div className="muted small">{d.pages} page(s) · {d.chunks} chunks</div>
              </div>
              <button className="icon" title="Delete" onClick={() => remove(d)}>✕</button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
