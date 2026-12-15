# TALK3D — Hoststack Production Deployment Guide (Mobile-Friendly)

This guide deploys **TALK3D** reliably on a **1 GB RAM / 5 GB Storage** Hoststack Node.js server (`http://178.93.119.39:25570`) **without** running Vite or `npm run build` on Hoststack, and **without** needing a PC.

---

## Architecture (Why This Never Hits Exit Code 137 / OOM)

```text
GitHub Actions (7 GB Cloud RAM)
   │  npm run lint + npm run build
   ▼
Pre-built static dist/ + start.mjs + lean package.json (only 3 deps)
   │  Download ZIP on Android → Upload to Hoststack File Manager
   ▼
Hoststack Server (1 GB RAM, Node.js 25)
   │  node start.mjs  (Main File: start.mjs)
   ▼
Express serves dist/ + /api/health + /api/transcribe on http://0.0.0.0:25570
```

- **Zero Vite on Hoststack** — Vite is never imported in `start.mjs`.
- **Zero `ts-node` / TypeScript compilation on Hoststack** — `start.mjs` is pure Node.js ESM JavaScript compatible with Node.js 20, 22, and 25.
- **Only 3 backend dependencies** on Hoststack: `express`, `dotenv`, `@google/genai`.
- **All 3D rendering, lip-sync, audio decoding, and MP4 export run in the user's browser**, keeping Hoststack RAM usage well below 100 MB.

---

## Exact Hoststack Panel Settings

| Setting | Value |
|---|---|
| **Main File** | `start.mjs` |
| **Port** | `25570` (automatic fallback even if `PORT` env var is not set) |
| **Bind Host** | `0.0.0.0` |
| **NODE_ENV** | `production` |
| **GEMINI_API_KEY** | *(Optional)* Your Gemini API key for server-side auto-subtitles. Leave blank if you only use live mic captions or manual subtitles. |

---

## Step-by-Step Deployment From an Android Phone

### Option A — Deploy Directly Using the Ready Hoststack ZIP (`talk3d-hoststack-deploy.zip`)

1. Open your **Hoststack Control Panel** in Chrome on your phone.
2. Stop the server first (press **Stop**).
3. Open **Files (File Manager)**:
   - Delete old broken `dist/`, `node_modules/`, `server.ts`, or `vite.config.ts` from the Hoststack root folder (keep `.env` if you already created one).
4. Tap **Upload** and upload **`talk3d-hoststack-deploy.zip`**.
5. Tap the `...` menu next to `talk3d-hoststack-deploy.zip` → **Unarchive / Extract**.
   - Verify these exact files are in the server root folder:
     - `start.mjs`
     - `package.json`
     - `dist/index.html`
     - `dist/assets/...`
     - `.env.example`
6. Open **Startup** tab in Hoststack:
   - Set **Main File** to: `start.mjs`
   - Do **NOT** run `npm run build` or `vite` in Startup commands.
   - Make sure `npm install` runs once for the 3 lightweight backend packages (`express`, `dotenv`, `@google/genai`) — Hoststack usually installs `package.json` dependencies automatically on boot.
7. *(Optional)* In **Files**, create `.env` (copy from `.env.example`) if you want to add `GEMINI_API_KEY`:
   ```env
   NODE_ENV=production
   PORT=25570
   GEMINI_API_KEY=your_real_gemini_key_here
   ```
8. Press **Start** in Hoststack.
9. Verify in Chrome on your phone:
   - Open `http://178.93.119.39:25570/api/health`
   - You must see:
     ```json
     {
       "ok": true,
       "environment": "production",
       "frontendReady": true,
       "transcriptionConfigured": false,
       "port": 25570
     }
     ```
   - Open `http://178.93.119.39:25570/` — TALK3D loads with all 8 3D characters, voice recording, audio upload auto lip-sync, and video export.

---

### Option B — Future Updates via GitHub Actions (No PC Required)

1. Push/upload your source repo to GitHub (including `.github/workflows/build.yml`).
2. On your Android phone, open your GitHub repo → **Actions** tab → **Build TALK3D Production & Hoststack Package** → tap **Run workflow**.
3. Wait ~1–2 minutes for the green checkmark.
4. Scroll to **Artifacts** at the bottom of the workflow run and download **`talk3d-hoststack-deploy`**.
5. Upload that ZIP to Hoststack File Manager, extract it, and restart the server.

---

## Important Browser Notes for `http://178.93.119.39:25570`

1. **Google Sign-In (Firebase Auth)**:
   - TALK3D works **100% in Guest Mode** without sign-in (projects & audio are stored locally in IndexedDB/localStorage).
   - If you want Google Sign-In to work on `178.93.119.39`, open **Firebase Console → Authentication → Settings → Authorized domains** and add `178.93.119.39` (or your custom domain).
2. **Microphone Recording on Plain HTTP**:
   - Mobile browsers restrict `navigator.mediaDevices.getUserMedia` (live microphone) to **HTTPS** or `localhost`.
   - On plain HTTP (`http://178.93.119.39:25570`), **Audio Upload (MP3/WAV/M4A with automatic 3D lip-sync)** works immediately without HTTPS. For live browser microphone recording on mobile, put an HTTPS domain (e.g. Cloudflare proxy / Nginx + Let's Encrypt) in front of `178.93.119.39:25570`.

---

## Local Development (AI Studio / Dev Machine)

```bash
npm install
npm run dev       # Starts Vite + Express dev server on http://0.0.0.0:3000
npm run lint      # Runs TypeScript checks (tsc --noEmit)
npm run build     # Builds production frontend into dist/
npm run start:prod # Starts pure-ESM production server on http://0.0.0.0:25570
```
