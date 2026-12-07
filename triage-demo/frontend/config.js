// Where the backend lives. After deploying the backend on Render, replace the second URL
// with your Render link (e.g. https://triage-api-xxxx.onrender.com) and push again.
window.API_URL =
  location.hostname === "localhost" || location.hostname === "127.0.0.1"
    ? "http://localhost:3000"
    : "https://REPLACE-WITH-YOUR-RENDER-URL.onrender.com";
