# triage-demo

A small full-stack demo: paste a customer complaint and get its **topic** (billing, technical, account,
shipping, other) and **urgency** (low, medium, high). Website and API are both hosted free on **Vercel**,
with no card needed.

```
 Browser ──► Vercel ── frontend/index.html (static page)
                  └─── api/triage.js       (serverless function, POST /api/triage)
```

| Part | Path | What it is |
|---|---|---|
| Frontend | [frontend/](frontend) | One HTML page with a text box; calls `/api/triage` on the same site |
| API (Vercel) | [api/triage.js](api/triage.js) | Serverless function Vercel runs on each request |
| Rules | [backend/triage.js](backend/triage.js) | Keyword rules + input checks, shared by both servers |
| Local server | [backend/server.js](backend/server.js) | Same API as a plain Node server for running on your PC |

The rules are keywords, not an AI model: free hosting doesn't have the memory to run one.
The AI version is the rest of this repo (Day 1–3, in [../src](../src)).

## Run locally

```bash
cd backend
npm start                 # API on http://localhost:3000
npm test                  # 7 tests (local server + Vercel function)
```

Open `frontend/index.html` through any local web server on `localhost`
(e.g. VS Code "Live Server"); it talks to `http://localhost:3000` automatically.

## Deploy on Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project**, import `ai-agents-lab`.
3. Set **Root Directory** to `triage-demo`, leave **Framework Preset** as **Other**, click **Deploy**.
   [vercel.json](vercel.json) tells Vercel to serve the `frontend` folder; the `api` folder becomes the API.
4. Open the Vercel URL and triage a ticket.

Every push to `main` redeploys automatically.

The page builds results with `textContent`, never `innerHTML`, so API text can't run as code (no XSS).
