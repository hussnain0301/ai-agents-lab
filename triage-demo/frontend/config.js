// Where the API lives.
// - Locally: the Node server in ../backend on port 3000 (run `npm start` there).
// - On Vercel: the same site serves /api/triage, so an empty base URL means "this site".
window.API_URL =
  location.hostname === "localhost" || location.hostname === "127.0.0.1" ? "http://localhost:3000" : "";
