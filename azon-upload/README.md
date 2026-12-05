# AZONS — Private Dungeon Tower Multiplayer Quiz Platform

AZONS combines **Kahoot-style real-time multiplayer quizzes**, a **fantasy dungeon tower progression system**, **Canva-style real-time collaboration**, and **English / Georgian (`EN / ქარ`)** language modes.

---

## Uploading to GitHub (Why Size Was Large)

`client/node_modules` and `server/node_modules` (~115 MB, thousands of files) are **dependencies**, not source code. They are excluded in `.gitignore`.
- **Clean source repository size (without `node_modules` / `dist` / `data`)**: **~1.05 MB**.
- If uploading manually on GitHub.com, **never upload `node_modules/` or `client/dist/` or `server/data/`**.

---

## Run Locally

```bash
npm --prefix server install
npm --prefix client install
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend: `http://localhost:3001`
- Two-user E2E test: `npm test`

---

## Host Online (Live Link) — GitHub Pages + Render

1. **Host the Backend (`server/`)** on [Render](https://render.com) (using `render.yaml`) or Railway/Fly.io:
   - Root Directory: `server` | Build: `npm install` | Start: `npm start`
   - Env vars: `JWT_SECRET` (random 32+ chars), `CLIENT_ORIGIN=https://<your-username>.github.io`
2. **Host the Frontend (`client/`)** on **GitHub Pages**:
   - In GitHub repo: **Settings → Pages → Source: GitHub Actions** (NOT "Deploy from a branch", otherwise GitHub serves raw files and shows a blank page).
   - In **Settings → Secrets and variables → Actions → Variables**, add `VITE_API_URL` and `VITE_WS_URL` set to your Render backend URL.
   - Push to `main` or run the **Deploy AZONS Frontend to GitHub Pages** workflow.
