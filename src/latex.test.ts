import { describe, expect, it } from 'vitest'

import { extractError, formatLog, needsRerun, selectDataTier } from './latex'

describe('extractError', () => {
  it('extracts a TeX error and its context line', () => {
    const log = 'This is XeTeX\n! Undefined control sequence.\nl.3 \\badcommand\n'
    expect(extractError(log)).toBe('! Undefined control sequence.\nl.3 \\badcommand')
  })

  it('extracts a LaTeX package error', () => {
    const log = '...\n! LaTeX Error: File `missing.sty` not found.\n\nType X to quit...'
    expect(extractError(log)).toBe('! LaTeX Error: File `missing.sty` not found.')
  })

  it('extracts a Biber error', () => {
    const log = 'INFO - This is Biber\nERROR - Cannot find \'refs.bib\'!\nINFO - ERRORS: 1'
    expect(extractError(log)).toBe("ERROR - Cannot find 'refs.bib'!\nINFO - ERRORS: 1")
  })

  it('returns null when no error is present', () => {
    expect(extractError('This is XeTeX\nOutput written on main.pdf')).toBeNull()
    expect(extractError('')).toBeNull()
  })
})

describe('selectDataTier', () => {
  it('uses the basic package for documents with basic packages only', () => {
    const source = [
      '\\documentclass{article}',
      '\\usepackage[margin=1in]{geometry}',
      '\\usepackage{color,hyperref}',
      '\\begin{document}Lorem ipsum\\end{document}',
    ].join('\n')
    expect(selectDataTier(source)).toBe('basic')
  })

  it('uses the extra package when any package is outside the basic bundle', () => {
    expect(selectDataTier('\\documentclass{article}\n\\usepackage{xcolor}')).toBe('extra')
    expect(selectDataTier('\\documentclass{article}\n\\usepackage{enumitem}')).toBe('extra')
    expect(selectDataTier('\\documentclass{article}\n\\usepackage{titlesec}')).toBe('extra')
  })

  it('normalizes package names and ignores commented-out packages', () => {
    const source = [
      '\\documentclass{article}',
      '% \\usepackage{xcolor}',
      '  \\usepackage[utf8]{INPUTENC}  ',
    ].join('\n')
    expect(selectDataTier(source)).toBe('basic')
  })
})

describe('needsRerun', () => {
  it('skips reruns for plain documents without references', () => {
    const source = [
      '\\documentclass{article}',
      '\\begin{document}',
      'Hello world',
      '\\end{document}',
    ].join('\n')
    expect(needsRerun(source)).toBe(false)
  })

  it('requests a rerun when references, citations, or a TOC are present', () => {
    expect(needsRerun('\\tableofcontents')).toBe(true)
    expect(needsRerun('See \\ref{section:one}.')).toBe(true)
    expect(needsRerun('\\cite{knuth1984}')).toBe(true)
    expect(needsRerun('\\bibliography{refs}')).toBe(true)
    expect(needsRerun('\\printindex')).toBe(true)
  })

  it('ignores commented-out rerun triggers', () => {
    expect(needsRerun('% \\tableofcontents\n% \\cite{foo}\nHello')).toBe(false)
  })
})

describe('formatLog', () => {
  it('normalizes line endings and trims surrounding whitespace', () => {
    expect(formatLog('  first\r\nsecond  \r\n')).toBe('first\nsecond')
  })

  it('truncates extremely long output', () => {
    const cleaned = formatLog('x'.repeat(45_000))
    expect(cleaned).toContain('output truncated')
    expect(cleaned.length).toBeLessThan(41_000)
  })
})
