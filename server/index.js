import os from 'node:os'
import { existsSync } from 'node:fs'

import { createApp } from './app.js'
import { detectEngine } from './latex.js'
import { isDriveConfigured } from './auth.js'

if (existsSync('.env')) process.loadEnvFile()

const PORT = Number(process.env.PORT) || 3001
const HOST = process.env.HOST || '0.0.0.0'

function lanUrls(port) {
  const urls = []
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) {
        urls.push(`http://${address.address}:${port}`)
      }
    }
  }
  return urls
}

const app = createApp()

app.listen(PORT, HOST, async () => {
  const engine = await detectEngine()
  const driveConfigured = isDriveConfigured()
  console.log(`\n  Resume Studio API  http://localhost:${PORT}`)
  if (HOST !== '127.0.0.1') {
    for (const url of lanUrls(PORT)) {
      console.log(`  On your network    ${url}`)
    }
    console.log('  LAN access is enabled without login — use a trusted network.')
  }
  console.log(
    driveConfigured
      ? '  Google Drive:      enabled (connect to save resumes across sessions)'
      : '  Google Drive:      disabled — resumes stay in this session only (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable saving)',
  )
  console.log(
    engine
      ? `  LaTeX compiler:    ${engine} (runs on the server)`
      : '  LaTeX compiler:    none found — install Tectonic with "brew install tectonic"',
  )
  if (process.env.NODE_ENV === 'production') {
    console.log(`  UI: http://localhost:${PORT}\n`)
  } else {
    console.log('')
  }
})
