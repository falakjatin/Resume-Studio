import { execFileSync } from 'node:child_process'
import { promises as fs, accessSync, constants } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const VERSION = '0.17.0'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const binDir = path.join(ROOT, 'bin')
const executable = process.platform === 'win32' ? 'tectonic.exe' : 'tectonic'
const target = path.join(binDir, executable)

function onPath() {
  const dirs = [
    ...(process.env.PATH || '').split(path.delimiter),
    ...(process.platform === 'win32'
      ? []
      : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']),
  ].filter(Boolean)
  for (const dir of dirs) {
    const candidate = path.join(dir, executable)
    try {
      accessSync(candidate, constants.X_OK)
      return true
    } catch {
      /* keep looking */
    }
  }
  return false
}

function releaseTarget() {
  const key = `${process.platform}-${process.arch}`
  if (key === 'darwin-x64') return 'x86_64-apple-darwin'
  if (key === 'darwin-arm64') return 'aarch64-apple-darwin'
  if (key === 'linux-x64') return 'x86_64-unknown-linux-musl'
  if (key === 'linux-arm64') return 'aarch64-unknown-linux-musl'
  return null
}

async function main() {
  const force = process.argv.includes('--force')

  if (!force && onPath()) {
    console.log('Tectonic already available; skipping download.')
    return
  }

  try {
    await fs.access(target, constants.X_OK)
    if (!force) {
      console.log('Using project-local Tectonic.')
      return
    }
  } catch {
    /* not installed locally yet */
  }

  const platformTarget = releaseTarget()
  if (!platformTarget) {
    console.warn(
      `Tectonic auto-install does not support ${process.platform}/${process.arch}. Install Tectonic manually.`,
    )
    return
  }

  const asset = `tectonic-${VERSION}-${platformTarget}.tar.gz`
  const url = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${VERSION}/${asset}`
  console.log(`Downloading Tectonic ${VERSION} for ${process.platform}/${process.arch}...`)

  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok) {
    throw new Error(`Failed to download Tectonic (${response.status} ${response.statusText}) from ${url}`)
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tectonic-install-'))
  try {
    const archive = path.join(tempDir, asset)
    const bytes = Buffer.from(await response.arrayBuffer())
    await fs.writeFile(archive, bytes)

    const extracted = path.join(tempDir, 'extracted')
    await fs.mkdir(extracted)
    execFileSync('tar', ['-xzf', archive, '-C', extracted])

    await fs.mkdir(binDir, { recursive: true })
    await fs.copyFile(path.join(extracted, executable), target)
    await fs.chmod(target, 0o755)
    console.log(`Installed Tectonic to ${path.relative(ROOT, target)}`)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
}

await main()
