# Resume Studio

A personal LaTeX resume workspace with live PDF compilation and optional Google Drive persistence.

Write your resume in LaTeX, compile it on the server, preview the PDF side by side, and optionally connect Google Drive to keep your documents across sessions.

## Features

- **LaTeX editor** with CodeMirror syntax highlighting and keyboard shortcuts
- **Server-side PDF compilation** with Tectonic (or an installed TeX Live engine) — works on mobile and desktop without downloading a compiler to the browser
- **PDF preview** side by side with the editor
- **Manual compile** — compile from the editor toolbar or with `⌘↵` / `Ctrl+Enter`
- **Built-in templates** for resumes, cover letters, and blank documents
- **Session-only workspace** — edit, compile, and download PDFs without signing in
- **Google Drive persistence** — connect Drive to save documents and PDFs across sessions
- **Document management** — create, import `.tex` files, search, duplicate, and delete
- **Autosave** with clear save status and unsaved-change protection
- **Responsive UI** with split, editor-only, and preview-only layouts

## How Storage Works

| Mode | Resume documents | Compiled PDFs |
| --- | --- | --- |
| Without Google Drive | In-memory for the current server session | Cached locally in `data/pdfs` |
| With Google Drive | Saved to a `Resume Studio` folder in your Drive | Uploaded to Drive alongside the document |

Google Drive is the only permanent storage layer. If Drive is not connected, documents are lost when the server restarts. On upload, Resume Studio only requests the `drive.file` scope, so it can only access files it creates.

> **Note:** There is no user login or multi-user authentication. LAN access is unauthenticated and should only be used on a trusted network.

## Prerequisites

- **Node.js 20.12+** and npm
- A LaTeX engine on the machine running the server:
  - [Tectonic](https://tectonic-typesetting.github.io/) (recommended): `brew install tectonic` on macOS, or see the Tectonic install docs for Linux/Windows
  - Alternatively, TeX Live with `pdflatex` or `xelatex` on `PATH`

Resume Studio detects Tectonic first, then `pdflatex`, then `xelatex`. You can force a specific engine with the `LATEX_ENGINE` environment variable. Tectonic fetches missing TeX packages on demand, so the server needs network access the first time a document uses a new package.

No compiler assets are downloaded into the browser. The server compiles each document in an isolated temporary directory with shell escape disabled and stores the resulting PDF in `data/pdfs` (and uploads it to Drive when connected).

Check that the server can see an engine with:

```bash
curl http://localhost:3001/api/health
```

## Quick Start

```bash
git clone https://github.com/falakjatin/latex-website.git
cd latex-website
npm install
# Optional: create .env with Google OAuth credentials to enable Drive saving
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` requests to the backend on port `3001`.

## Production

```bash
npm run build
npm start
```

The production server serves the built frontend from `dist/` and the API on port `3001` by default. Compilation runs in the same Node process using the detected LaTeX engine.

### Deploying on Render

1. Create a **Node Web Service** from the repository.
2. Set the build command to `npm install && npm run build` and the start command to `npm start`.
3. Render needs outbound network access so Tectonic can download TeX packages on first use. The runtime filesystem is ephemeral, so the package cache may need to refill after restarts/redeploys.
4. Check the deployment with `GET /api/health`; it should report `"engine":"tectonic","available":true`.

If no Tectonic is found during `npm install` or `npm run build`, `scripts/install-tectonic.mjs` downloads the static Tectonic 0.17.0 binary for Linux x64/arm64 (or macOS) into the gitignored `bin/` directory. `server/latex.js` automatically searches `bin/`. If the platform already has `tectonic` on `PATH`, the download is skipped. Make sure `LATEX_ENGINE` is not forcing a different engine unless that engine is installed on the server.

## Environment Variables

Create a `.env` file in the project root:

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID. Enables Google Drive saving. |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret. |
| `LATEX_ENGINE` | No | Force the LaTeX engine: `tectonic`, `pdflatex`, or `xelatex`. By default the server checks them in that order. |
| `GOOGLE_REDIRECT_URI` | No | Explicit OAuth callback URL. Defaults to `<origin>/api/auth/google/callback`. |
| `DATA_DIR` | No | Directory for Drive tokens and cached PDFs. Defaults to `./data`. |
| `PORT` | No | API server port. Defaults to `3001`. |
| `HOST` | No | API bind address. Defaults to `0.0.0.0`. |

### Setting Up Google Drive

1. Open the [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Create an OAuth 2.0 Client ID for a web application.
3. Add the authorized redirect URI:
   - Local development: `http://localhost:3001/api/auth/google/callback`
   - Production: `https://your-domain.com/api/auth/google/callback`
4. Add the client ID and secret to `.env`.
5. Restart the server and click **Connect Google Drive** in the sidebar.

Existing in-session resumes are copied into Drive when you connect. Disconnecting copies Drive documents back into the current session.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API with watch mode and the Vite dev server |
| `npm run build` | Type-check and build the frontend |
| `npm start` | Run the production server |
| `npm test` | Run the Vitest suite |
| `npm run typecheck` | Type-check without emitting |
| `npm run lint` | Alias for `tsc -b --noEmit` |

## Project Structure

```text
latex-website/
├── public/
│   └── favicon.svg
├── server/
│   ├── app.js          # Express routes and API
│   ├── auth.js         # Google Drive OAuth helpers
│   ├── drive.js        # Google Drive API client
│   ├── driveStore.js   # Drive-backed resume storage
│   ├── latex.js        # Detect and run the server-side LaTeX engine
│   ├── sessionStore.js # In-memory session storage
│   ├── templates.js    # Built-in resume templates
│   └── index.js        # Server entry point
├── src/
│   ├── components/     # Editor, preview, sidebar, modal
│   ├── api.ts          # API client
│   ├── App.tsx         # Workspace UI
│   └── styles.css      # Application styles
└── vite.config.ts
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘S` / `Ctrl+S` | Save the current document |
| `⌘↵` / `Ctrl+Enter` | Compile to PDF |
