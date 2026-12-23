# Resume Studio

A personal LaTeX resume workspace with live PDF compilation and optional Google Drive persistence.

Write your resume in LaTeX, compile it right in your browser, preview the PDF side by side, and optionally connect Google Drive to keep your documents across sessions.

## Features

- **LaTeX editor** with CodeMirror syntax highlighting and keyboard shortcuts
- **In-browser PDF preview** compiled with TeX Live (BusyTeX WebAssembly) — no local LaTeX installation required
- **Debounced auto-compile** — compiles as you type, serializing runs and always compiling the latest edit, with an Auto toggle in the header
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
- A modern browser with WebAssembly support

No local LaTeX engine is needed. The first `npm run dev` or `npm run build` downloads the browser compiler assets into `public/core/busytex` (~487 MB, gitignored). You can also fetch them explicitly with `npm run assets`.

On page load, Resume Studio preloads the compiler and the TeX Live basic bundle (~120 MB total) into the browser's cache so the first compile is ready immediately. Documents that use packages outside the basic bundle pull the full TeX Live bundle once, so later compiles are fast.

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

The production server serves the built frontend from `dist/`, the BusyTeX compiler assets directly from `public/core` (so builds stay under 1 MB), and the API on port `3001` by default.

## Environment Variables

Create a `.env` file in the project root:

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID. Enables Google Drive saving. |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret. |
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
| `npm run assets` | Download the browser LaTeX compiler assets |
| `npm run dev` | Start the API with watch mode and the Vite dev server |
| `npm run build` | Type-check and build the frontend |
| `npm start` | Run the production server |
| `npm test` | Run the Vitest suite |
| `npm run typecheck` | Type-check without emitting |
| `npm run lint` | Alias for `tsc -b --noEmit` |

## Project Structure

```text
latex-website/
├── scripts/
│   └── download-busytex-assets.mjs # Browser compiler asset downloader
├── public/
│   └── core/busytex/   # Downloaded BusyTeX assets (gitignored)
├── server/
│   ├── app.js          # Express routes and API
│   ├── auth.js         # Google Drive OAuth helpers
│   ├── drive.js        # Google Drive API client
│   ├── driveStore.js   # Drive-backed resume storage
│   ├── sessionStore.js # In-memory session storage
│   ├── templates.js    # Built-in resume templates
│   └── index.js        # Server entry point
├── src/
│   ├── components/     # Editor, preview, sidebar, modal
│   ├── api.ts          # API client
│   ├── App.tsx         # Workspace UI
│   ├── latex.ts        # In-browser BusyTeX compiler wrapper
│   ├── busytex-packages.ts # Basic TeX Live package list
│   └── styles.css      # Application styles
└── vite.config.ts
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `⌘S` / `Ctrl+S` | Save the current document |
| `⌘↵` / `Ctrl+Enter` | Compile to PDF |
