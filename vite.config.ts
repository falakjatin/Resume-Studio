/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// The BusyTeX compiler assets in public/core are ~485 MB. They are served
// directly by the Express server in production and by Vite in development,
// so there is no reason to duplicate them into dist on every build.
function emitFavicon(): Plugin {
  return {
    name: 'resume-studio:emit-favicon',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'favicon.svg',
        source: readFileSync(new URL('./public/favicon.svg', import.meta.url)),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), emitFavicon()],
  build: {
    target: 'es2022',
    copyPublicDir: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('texlyre-busytex')) return 'busytex'
          if (
            id.includes('/@codemirror/') ||
            id.includes('/codemirror/') ||
            id.includes('/@lezer/') ||
            id.includes('/style-mod/') ||
            id.includes('/w3c-keyname/') ||
            id.includes('/crelt/')
          ) {
            return 'codemirror'
          }
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) {
            return 'react'
          }
          return undefined
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
        xfwd: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.js'],
    restoreMocks: true,
    clearMocks: true,
    unstubGlobals: true,
  },
})
