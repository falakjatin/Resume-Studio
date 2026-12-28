// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const execFileMock = vi.hoisted(() => vi.fn())

vi.mock('node:child_process', () => ({
  execFile: (...args) => execFileMock(...args),
}))

import {
  compileLatex,
  detectEngine,
  extractError,
  formatLog,
} from './latex.js'

const PDF = Buffer.from('%PDF-1.4 compiled')
let dir

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'resume-latex-test-'))
  delete process.env.LATEX_ENGINE
  execFileMock.mockReset().mockImplementation((bin, args, options, callback) => {
    if (args[0] === '--version') {
      callback(null, { stdout: `${bin} version 1.0`, stderr: '' })
      return
    }
    fs.writeFile(path.join(options.cwd, 'main.pdf'), PDF).then(
      () => callback(null, { stdout: 'compiled', stderr: '' }),
      (error) => callback(error),
    )
  })
  await detectEngine(true)
})

afterEach(async () => {
  delete process.env.LATEX_ENGINE
  await fs.rm(dir, { recursive: true, force: true })
})

describe('detectEngine', () => {
  it('prefers tectonic when available', async () => {
    await expect(detectEngine(true)).resolves.toBe('tectonic')
    expect(execFileMock).toHaveBeenCalledWith(
      'tectonic',
      ['--version'],
      expect.objectContaining({ timeout: expect.any(Number) }),
      expect.any(Function),
    )
  })

  it('falls back to pdflatex when tectonic is missing', async () => {
    execFileMock.mockImplementation((bin, args, _options, callback) => {
      if (bin === 'tectonic') {
        callback(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
      } else if (bin === 'pdflatex') {
        callback(null, { stdout: 'pdflatex 1.0', stderr: '' })
      } else {
        callback(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
      }
    })

    await expect(detectEngine(true)).resolves.toBe('pdflatex')
  })

  it('returns null when no engine is installed', async () => {
    execFileMock.mockImplementation((_bin, _args, _options, callback) => {
      callback(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
    })

    await expect(detectEngine(true)).resolves.toBeNull()
  })

  it('adds common install directories to PATH when they are missing', async () => {
    if (process.platform === 'win32') return
    const originalPath = process.env.PATH
    process.env.PATH = ''
    try {
      await detectEngine(true)
      const call = execFileMock.mock.calls.at(-1)
      expect(call[2].env.PATH).toContain('/opt/homebrew/bin')
      expect(call[2].env.PATH).toContain('/usr/local/bin')
    } finally {
      process.env.PATH = originalPath
    }
  })

  it('honors LATEX_ENGINE', async () => {
    process.env.LATEX_ENGINE = 'xelatex'
    await expect(detectEngine(true)).resolves.toBe('xelatex')
    expect(execFileMock).toHaveBeenCalledWith(
      'xelatex',
      ['--version'],
      expect.anything(),
      expect.any(Function),
    )
  })
})

describe('compileLatex', () => {
  it('compiles with tectonic and writes the destination PDF', async () => {
    const dest = path.join(dir, 'nested', 'out.pdf')
    const escapeName = `escape-${process.pid}-${Date.now()}.tex`
    const source = [
      '\\documentclass{article}',
      '\\begin{filecontents*}{sections/body.tex}',
      'Hello',
      '\\end{filecontents*}',
      `\\begin{filecontents*}{../${escapeName}}`,
      'Nope',
      '\\end{filecontents*}',
      '\\begin{document}Hi\\end{document}',
    ].join('\n')

    const result = await compileLatex(source, dest)

    expect(result).toMatchObject({ ok: true, engine: 'tectonic', error: null })
    await expect(fs.readFile(dest)).resolves.toEqual(PDF)
    const compileCall = execFileMock.mock.calls.find((call) => call[1][0] === '--untrusted')
    expect(compileCall?.[0]).toBe('tectonic')
    expect(compileCall?.[1]).toEqual(
      expect.arrayContaining(['--untrusted', '--outdir', expect.any(String), '--keep-logs']),
    )
    expect(compileCall?.[2]).toEqual(
      expect.objectContaining({ cwd: expect.any(String), timeout: 300_000 }),
    )
    const workDir = compileCall[2].cwd
    await expect(fs.readFile(path.join(workDir, 'main.tex'), 'utf8')).resolves.toBe(source)
    await expect(fs.readFile(path.join(workDir, 'sections/body.tex'), 'utf8')).resolves.toContain(
      'Hello',
    )
    await expect(
      fs.access(path.join(path.dirname(workDir), escapeName)),
    ).rejects.toThrow()
  })

  it('runs pdflatex twice with shell escape disabled', async () => {
    execFileMock.mockImplementation((bin, args, options, callback) => {
      if (args[0] === '--version') {
        callback(
          bin === 'pdflatex'
            ? null
            : Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
          { stdout: '', stderr: '' },
        )
        return
      }
      fs.writeFile(path.join(options.cwd, 'main.pdf'), PDF).then(() => {
        callback(null, { stdout: 'ok', stderr: '' })
      })
    })
    await detectEngine(true)
    const dest = path.join(dir, 'out.pdf')

    const result = await compileLatex('hello', dest)
    expect(result).toMatchObject({ ok: true, engine: 'pdflatex' })
    const compileCalls = execFileMock.mock.calls.filter((call) => call[1][0] !== '--version')
    expect(compileCalls).toHaveLength(2)
    for (const call of compileCalls) {
      expect(call[1]).toEqual(
        expect.arrayContaining([
          '-interaction=nonstopmode',
          '-halt-on-error',
          '-no-shell-escape',
          'main.tex',
        ]),
      )
    }
  })

  it('returns the extracted LaTeX error and formatted log on failure', async () => {
    execFileMock.mockImplementation((bin, args, options, callback) => {
      if (args[0] === '--version') {
        callback(null, { stdout: 'tectonic', stderr: '' })
        return
      }
      const log = '! Undefined control sequence.\nl.4 \\badcommand\n\n'
      fs.writeFile(path.join(options.cwd, 'main.log'), log).then(() => {
        callback(
          Object.assign(new Error('Command failed'), {
            stdout: 'compiling',
            stderr: log,
          }),
        )
      })
    })
    await detectEngine(true)
    const dest = path.join(dir, 'out.pdf')

    const result = await compileLatex('bad', dest)

    expect(result.ok).toBe(false)
    expect(result.engine).toBe('tectonic')
    expect(result.error).toContain('Undefined control sequence')
    expect(result.log).toContain('Undefined control sequence')
    await expect(fs.access(dest)).rejects.toThrow()
  })

  it('returns a missing-engine failure without invoking a compiler', async () => {
    execFileMock.mockImplementation((_bin, _args, _options, callback) => {
      callback(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))
    })
    await detectEngine(true)

    const result = await compileLatex('hello', path.join(dir, 'out.pdf'))

    expect(result).toMatchObject({ ok: false, engine: null })
    expect(result.error).toMatch(/brew install tectonic/i)
    expect(execFileMock).not.toHaveBeenCalledWith(
      'tectonic',
      expect.arrayContaining(['--untrusted']),
      expect.anything(),
      expect.anything(),
    )
  })
})

describe('formatting helpers', () => {
  it('extracts common LaTeX error lines', () => {
    expect(extractError('noise\n! LaTeX Error: File missing.\nline 2\n')).toContain(
      'LaTeX Error: File missing.',
    )
    expect(extractError('error: something broke\nmore')).toContain('error: something broke')
    expect(extractError('all good')).toBeNull()
  })

  it('replaces temporary directory paths in logs', () => {
    const tempDir = path.join(os.tmpdir(), 'resume-studio-abc')
    const log = formatLog(`writing ${path.join(tempDir, 'main.pdf')}\n${tempDir}/main.tex:3`)
    expect(log).not.toContain(tempDir)
    expect(log).toContain('<tmp>')
  })

  it('truncates very long logs', () => {
    const log = formatLog('x'.repeat(50_000))
    expect(log.length).toBeLessThan(41_000)
    expect(log).toContain('output truncated')
  })
})
