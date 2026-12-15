// Small client for the backend REST API. fetch is injectable so it can be tested without a server.
export function createApi(fetchFn = (...args) => fetch(...args)) {
  async function call(url, init) {
    let res;
    try {
      res = await fetchFn(url, init);
    } catch {
      throw new Error("Can't reach the backend. Is it running on port 3002?");
    }
    if (res.status === 204) return null;
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
    return body;
  }

  return {
    health: () => call("/api/health"),
    listDocuments: () => call("/api/documents"),
    listJobs: () => call("/api/jobs"),
    uploadDocument: (file) =>
      call("/api/documents", {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream", "X-Filename": encodeURIComponent(file.name) },
        body: file,
      }),
    deleteDocument: (id) => call(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" }),
    ask: (question, docId) =>
      call("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(docId ? { question, docId } : { question }),
      }),
  };
}

export const api = createApi();
