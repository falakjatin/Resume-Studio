import type { XeLatex } from 'texlyre-busytex'

import { BASIC_TEX_PACKAGES } from './busytex-packages'

export type CompileResult =
  | { ok: true; pdf: Uint8Array; error: null; log: string }
  | { ok: false; pdf: null; error: string; log: string }

type DataTier = 'basic' | 'extra'

const DATA_PACKAGE_FILES: Record<DataTier, string> = {
  basic: 'texlive-basic.js',
  extra: 'texlive-extra.js',
}

let enginePromise: Promise<XeLatex> | null = null

function assetBase() {
  const base = import.meta.env.BASE_URL ?? '/'
  return `${base.replace(/\/?$/, '/')}core/busytex`
}

function usedPackages(source: string) {
  const packages: string[] = []
  for (const line of source.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('\\usepackage')) continue
    for (const match of trimmed.matchAll(/\\usepackage(\[.*?\])?\{(.+?)\}/g)) {
      for (const name of match[2].split(',')) {
        const normalized = name.trim().toLowerCase()
        if (normalized) packages.push(normalized)
      }
    }
  }
  return packages
}

export function selectDataTier(source: string): DataTier {
  return usedPackages(source).every((name) => BASIC_TEX_PACKAGES.has(name)) ? 'basic' : 'extra'
}

export function needsRerun(source: string): boolean {
  const code = source.replace(/(^|[^\\])%.*$/gm, '$1')
  return /\\(?:tableofcontents|listoffigures|listoftables|ref|pageref|eqref|autoref|cref|Cref|nameref|cite[a-zA-Z]*|bibliography|addbibresource|printbibliography|makeindex|printindex)\b/.test(
    code,
  )
}

function embeddedFiles(source: string) {
  const files: { path: string; content: string }[] = []
  const pattern = /\\begin\{filecontents\*?\}\{([^}]+)\}\r?\n([\s\S]*?)\\end\{filecontents\*?\}/g
  for (const match of source.matchAll(pattern)) {
    const path = match[1].trim()
    if (path) files.push({ path, content: match[2] })
  }
  return files
}

async function getEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const base = assetBase()
      const { BusyTexRunner, XeLatex } = await import('texlyre-busytex')
      const runner = new BusyTexRunner({
        busytexBasePath: base,
        preloadDataPackages: [`${base}/${DATA_PACKAGE_FILES.basic}`],
        catalogDataPackages: [
          `${base}/${DATA_PACKAGE_FILES.basic}`,
          `${base}/${DATA_PACKAGE_FILES.extra}`,
        ],
      })
      await runner.initialize(true)
      return new XeLatex(runner)
    })().catch((err) => {
      enginePromise = null
      const detail = err instanceof Error ? err.message : String(err)
      throw new Error(
        `Could not load the in-browser LaTeX engine. Run "npm run assets" and reload. (${detail})`,
      )
    })
  }
  return enginePromise
}

export function preloadLatexEngine(): Promise<void> {
  return getEngine().then(() => undefined)
}

export function extractError(log: string) {
  const lines = log.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim()
    if (!line) continue
    if (/^!\s/.test(line) || /^! LaTeX Error/.test(line) || /^error:/i.test(line) || /^ERROR\s*-/i.test(line)) {
      const parts = [lines[i].trim()]
      for (let j = i + 1; j < lines.length && parts.length < 3; j += 1) {
        const next = lines[j].trim()
        if (!next || /^error:/i.test(next)) break
        parts.push(next)
      }
      return parts.join('\n').slice(0, 1200)
    }
  }
  return null
}

export function formatLog(raw: string) {
  const text = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()
  return text.length > 40_000 ? `${text.slice(0, 40_000)}\n… output truncated …` : text
}

export async function compileLatex(source: string): Promise<CompileResult> {
  const engine = await getEngine()
  const tier = selectDataTier(source)
  const result = await engine.compile({
    input: source,
    rerun: needsRerun(source),
    verbose: 'silent',
    dataPackagesJs: [`${assetBase()}/${DATA_PACKAGE_FILES[tier]}`],
    additionalFiles: embeddedFiles(source),
  })

  const log = formatLog(result.log ?? '')
  if (!result.success || !result.pdf) {
    return {
      ok: false,
      pdf: null,
      error: extractError(log) || 'LaTeX compilation failed.',
      log,
    }
  }

  return { ok: true, pdf: result.pdf, error: null, log }
}
