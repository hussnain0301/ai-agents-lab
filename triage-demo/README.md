# triage-demo

A small full-stack demo: paste a customer complaint and get its **topic** (billing, technical, account,
shipping, other) and **urgency** (low, medium, high).

```
 Browser ──► frontend (Vercel, static HTML/JS) ──fetch──► backend (Render, Node API) ──► JSON result
```

| Part | Folder | Hosted on | What it is |
|---|---|---|---|
| Frontend | [frontend/](frontend) | Vercel (free) | One HTML page with a text box; calls the API |
| Backend | [backend/](backend) | Render (free) | Node API, no dependencies: `GET /health`, `POST /api/triage` |

The backend uses keyword rules, not an AI model: free hosting doesn't have the memory to run one.
The AI version is the rest of this repo (Day 1–3, in [../src](../src)).

## Run locally

```bash
cd backend
npm start                 # API on http://localhost:3000
npm test                  # 5 tests
```

Open `frontend/index.html` through any local web server on `localhost`
(e.g. VS Code "Live Server"); it talks to `http://localhost:3000` automatically.

```bash
curl -X POST http://localhost:3000/api/triage \
  -H "Content-Type: application/json" \
  -d '{"ticket": "I was charged twice, please refund me."}'
# {"category":"billing","priority":"high","summary":"I was charged twice, please refund me.", ...}
```

## Deploy

**1. Backend → Render**
1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint**, pick the `ai-agents-lab` repo. Render reads [render.yaml](../render.yaml) at the repo root
   and creates `triage-api`.
   (Or **New → Web Service**: root directory `triage-demo/backend`, start command `npm start`, plan Free.)
3. When it's live, copy its URL, e.g. `https://triage-api-xxxx.onrender.com`, and check `/health`.

**2. Point the frontend at it**
In [frontend/config.js](frontend/config.js), replace `https://REPLACE-WITH-YOUR-RENDER-URL.onrender.com`
with that URL, then commit and push.

**3. Frontend → Vercel**
1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project**, import `ai-agents-lab`, set **Root Directory** to `triage-demo/frontend`, framework **Other**, deploy.
3. Open the Vercel URL and triage a ticket.

Every push to `main` redeploys both automatically.

**Notes**
- Render's free service sleeps after ~15 minutes idle; the first request after that takes ~30 seconds.
- To allow only your site to call the API, set `ALLOWED_ORIGIN` to your Vercel URL in Render's environment settings.
- The page builds results with `textContent`, never `innerHTML`, so API text can't run as code (no XSS).
