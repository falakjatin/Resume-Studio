import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LOCAL_BIN = fileURLToPath(new URL('../bin', import.meta.url))

const execFileAsync = promisify(execFile)

const ENGINES = {
  tectonic: {
    bin: 'tectonic',
    versionArgs: ['--version'],
    timeout: 300_000,
  },
  pdflatex: {
    bin: 'pdflatex',
    versionArgs: ['--version'],
    timeout: 120_000,
  },
  xelatex: {
    bin: 'xelatex',
    versionArgs: ['--version'],
    timeout: 120_000,
  },
}

let cachedEngine

function childEnv() {
  const fallbackDirs = [
    LOCAL_BIN,
    ...(process.platform === 'win32'
      ? []
      : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']),
  ]
  const current = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  const merged = [...new Set([...current, ...fallbackDirs])]
  return { ...process.env, PATH: merged.join(path.delimiter) }
}

async function engineWorks(id) {
  const engine = ENGINES[id]
  try {
    await execFileAsync(engine.bin, engine.versionArgs, {
      timeout: 15_000,
      env: childEnv(),
    })
    return true
  } catch {
    return false
  }
}

export async function detectEngine(force = false) {
  if (!force && cachedEngine !== undefined) return cachedEngine

  const preferred = process.env.LATEX_ENGINE
  const order =
    preferred && ENGINES[preferred] ? [preferred] : ['tectonic', 'pdflatex', 'xelatex']

  let found = null
  for (const id of order) {
    if (await engineWorks(id)) {
      found = id
      break
    }
  }

  cachedEngine = found
  return cachedEngine
}

export function extractError(log) {
  const lines = log.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line) continue
    if (
      /^!\s/.test(line) ||
      /^! LaTeX Error/.test(line) ||
      /^error:/i.test(line) ||
      /^ERROR\s*-/i.test(line)
    ) {
      const parts = [lines[i].trim()]
      for (let j = i + 1; j < lines.length && parts.length < 3; j += 1) {
        const next = lines[j].trim()
        if (!next || /^(?:error:|ERROR\s*-)/i.test(next)) break
        parts.push(next)
      }
      return parts.join('\n').slice(0, 1200)
    }
  }
  return null
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const TEMP_PATH_RE = new RegExp(
  `(?:${[
    os.tmpdir().replace(/[\\/]+$/, ''),
    '/tmp',
    '/private/tmp',
    '/var/folders',
    '/private/var/folders',
  ]
    .map(escapeRegExp)
    .join('|')})[\\\\/]\\S+`,
  'g',
)

export function formatLog(raw) {
  const text = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(TEMP_PATH_RE, '<tmp>').trimEnd())
    .join('\n')
    .trim()
  return text.length > 40_000 ? `${text.slice(0, 40_000)}\n… output truncated …` : text
}

function embeddedFiles(source) {
  const files = []
  const pattern =
    /\\begin\{filecontents\*?\}\{([^}]+)\}\r?\n([\s\S]*?)\\end\{filecontents\*?\}/g
  for (const match of source.matchAll(pattern)) {
    const filePath = match[1].trim()
    if (filePath) files.push({ path: filePath, content: match[2] })
  }
  return files
}

async function writeEmbeddedFiles(dir, source) {
  for (const file of embeddedFiles(source)) {
    const target = path.resolve(dir, file.path)
    if (target === dir || !target.startsWith(`${dir}${path.sep}`)) continue
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, file.content, 'utf8')
  }
}

async function readLogFile(dir) {
  for (const name of ['main.log', 'texput.log']) {
    try {
      return await fs.readFile(path.join(dir, name), 'utf8')
    } catch {
      /* keep looking */
    }
  }
  return ''
}

export async function compileLatex(tex, destPdf) {
  const engine = await detectEngine()
  if (!engine) {
    return {
      ok: false,
      engine: null,
      error:
        'No LaTeX engine found. Install Tectonic with "brew install tectonic" (or install TeX Live), then try again.',
      log: '',
    }
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'resume-studio-'))
  const collected = []

  try {
    await fs.writeFile(path.join(dir, 'main.tex'), tex, 'utf8')
    await writeEmbeddedFiles(dir, tex)

    if (engine === 'tectonic') {
      const { stdout, stderr } = await execFileAsync(
        'tectonic',
        [
          '--untrusted',
          '--outdir',
          dir,
          '--keep-logs',
          '--chatter',
          'minimal',
          'main.tex',
        ],
        {
          cwd: dir,
          timeout: ENGINES.tectonic.timeout,
          maxBuffer: 32 * 1024 * 1024,
          env: childEnv(),
        },
      )
      collected.push(stdout, stderr)
    } else {
      const args = [
        '-interaction=nonstopmode',
        '-halt-on-error',
        '-no-shell-escape',
        '-output-directory',
        dir,
        'main.tex',
      ]
      for (let pass = 0; pass < 2; pass += 1) {
        const { stdout, stderr } = await execFileAsync(engine, args, {
          cwd: dir,
          timeout: ENGINES[engine].timeout,
          maxBuffer: 32 * 1024 * 1024,
          env: childEnv(),
        })
        collected.push(stdout, stderr)
      }
    }

    const pdf = await fs.readFile(path.join(dir, 'main.pdf'))
    await fs.mkdir(path.dirname(destPdf), { recursive: true })
    await fs.writeFile(destPdf, pdf)

    return {
      ok: true,
      engine,
      error: null,
      log: formatLog(collected.join('\n')),
    }
  } catch (err) {
    const logFile = await readLogFile(dir)
    const raw = [
      collected.join('\n'),
      String(err?.stdout ?? ''),
      String(err?.stderr ?? ''),
      logFile,
    ].join('\n')
    return {
      ok: false,
      engine,
      error:
        extractError(raw) ||
        (err instanceof Error ? err.message : `${engine} exited with an error.`),
      log: formatLog(raw),
    }
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
