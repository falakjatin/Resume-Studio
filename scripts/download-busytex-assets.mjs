import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEST = path.join(ROOT, 'public', 'core', 'busytex')

const RELEASE_BASE =
  'https://github.com/TeXlyre/texlyre-busytex-build/releases/download/' +
  'build_wasm_46ebb6216a5c1fe63dd1dc885831d1a8cef2dc86_31802832436_1'

const FILES = [
  ['busytex.js', 271047],
  ['busytex.wasm', 32507525],
  ['busytex_worker.js', 3123],
  ['busytex_pipeline.js', 36266],
  ['busytex_biber.js', 3688],
  ['biber.js', 1069103],
  ['biber.wasm', 9644474],
  ['biber.data', 21079910],
  ['texlive-basic.js', 2091651],
  ['texlive-basic.data', 92785062],
  ['texlive-extra.js', 7345232],
  ['texlive-extra.data', 341568560],
]

const MB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

async function isComplete(file, size) {
  try {
    return (await stat(file)).size === size
  } catch {
    return false
  }
}

async function download(name, size) {
  const target = path.join(DEST, name)
  if (await isComplete(target, size)) {
    console.log(`  ✓ ${name} (${MB(size)})`)
    return
  }

  const partial = `${target}.part`
  await rm(partial, { force: true })

  const response = await fetch(`${RELEASE_BASE}/${name}`)
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download ${name}: HTTP ${response.status}`)
  }

  const total = Number(response.headers.get('content-length')) || size
  let received = 0
  const body = Readable.fromWeb(response.body)
  body.on('data', (chunk) => {
    received += chunk.length
    if (process.stdout.isTTY && total > 0) {
      const percent = Math.floor((received / total) * 100)
      process.stdout.write(`\r  ↓ ${name} ${percent}% (${MB(received)})   `)
    }
  })

  await pipeline(body, createWriteStream(partial))
  if (process.stdout.isTTY) process.stdout.write('\n')

  const actual = (await stat(partial)).size
  if (actual !== size) {
    await rm(partial, { force: true })
    throw new Error(`Incomplete download for ${name}: got ${actual} bytes, expected ${size}`)
  }

  await rename(partial, target)
  console.log(`  ✓ ${name} (${MB(size)})`)
}

const allPresent = (
  await Promise.all(FILES.map(([name, size]) => isComplete(path.join(DEST, name), size)))
).every(Boolean)

if (allPresent) {
  console.log('BusyTeX assets ready')
} else {
  console.log('Downloading BusyTeX browser assets (one-time, ~487 MB)...')
  await mkdir(DEST, { recursive: true })
  try {
    for (const [name, size] of FILES) {
      await download(name, size)
    }
  } catch (err) {
    console.error(`\n✗ ${err.message}`)
    process.exitCode = 1
  }
}
