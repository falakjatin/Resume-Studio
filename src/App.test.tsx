import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Resume, ResumeSummary, Template } from './types'

vi.mock('./components/Editor', () => ({
  Editor: ({
    value,
    onChange,
  }: {
    value: string
    onChange: (value: string) => void
  }) => (
    <textarea
      data-testid="editor"
      aria-label="LaTeX editor"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}))

vi.mock('./latex', () => ({
  compileLatex: vi.fn(),
  preloadLatexEngine: vi.fn().mockResolvedValue(undefined),
}))

const apiMocks = vi.hoisted(() => ({
  getDriveStatus: vi.fn(),
  disconnectDrive: vi.fn(),
  listTemplates: vi.fn(),
  listResumes: vi.fn(),
  getResume: vi.fn(),
  createResume: vi.fn(),
  updateResume: vi.fn(),
  deleteResume: vi.fn(),
  duplicateResume: vi.fn(),
  savePdf: vi.fn(),
  markCompileFailed: vi.fn(),
}))

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return { ...actual, api: apiMocks }
})

import App from './App'
import { ApiError } from './api'
import { compileLatex, preloadLatexEngine, type CompileResult } from './latex'

const NOW = '2026-06-15T12:00:00.000Z'
const BASE_ID = '11111111-1111-4111-8111-111111111111'
const SECOND_ID = '22222222-2222-4222-8222-222222222222'
const NEW_ID = '33333333-3333-4333-8333-333333333333'
const BASE_CONTENT = '\\documentclass{article}\n\\begin{document}\nHello\n\\end{document}'

const templates: Template[] = [
  { id: 'classic', name: 'Classic Resume', description: 'Classic', content: 'classic' },
  { id: 'cover-letter', name: 'Cover Letter', description: 'Cover', content: 'cover' },
  { id: 'blank', name: 'Blank Document', description: 'Blank', content: 'blank' },
]

function makeResume(overrides: Partial<Resume> = {}): Resume {
  return {
    id: BASE_ID,
    title: 'My Resume',
    content: BASE_CONTENT,
    createdAt: NOW,
    updatedAt: NOW,
    compiledAt: null,
    lastCompileOk: null,
    pdfUrl: null,
    ...overrides,
  }
}

function summaryOf(resume: Resume): ResumeSummary {
  return {
    id: resume.id,
    title: resume.title,
    createdAt: resume.createdAt,
    updatedAt: resume.updatedAt,
    compiledAt: resume.compiledAt,
    lastCompileOk: resume.lastCompileOk,
  }
}

let documents: Map<string, Resume>

beforeEach(() => {
  const initial = makeResume()
  documents = new Map([[initial.id, initial]])
  localStorage.clear()
  document.title = 'Resume Studio'
  window.history.replaceState({}, '', '/')

  apiMocks.getDriveStatus.mockReset().mockResolvedValue({
    available: false,
    connected: false,
    folderName: null,
  })
  apiMocks.disconnectDrive.mockReset().mockResolvedValue({ ok: true })
  apiMocks.listTemplates.mockReset().mockResolvedValue({ templates })
  apiMocks.listResumes.mockReset().mockImplementation(async () => ({
    resumes: [...documents.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(summaryOf),
  }))
  apiMocks.getResume.mockReset().mockImplementation(async (id: string) => {
    const resume = documents.get(id)
    if (!resume) throw new ApiError('Resume not found.', 404, { error: 'Resume not found.' })
    return { resume }
  })
  apiMocks.createResume.mockReset().mockImplementation(
    async (input: { title?: string; templateId?: string; content?: string }) => {
      const templateName =
        input.templateId === 'blank'
          ? 'Blank Document'
          : input.templateId === 'cover-letter'
            ? 'Cover Letter'
            : 'Classic Resume'
      const created = makeResume({
        id: NEW_ID,
        title: input.title || templateName,
        content: input.content ?? 'new template content',
      })
      documents.set(created.id, created)
      return { resume: created }
    },
  )
  apiMocks.updateResume.mockReset().mockImplementation(
    async (
      id: string,
      patch: { title?: string; content?: string },
    ) => {
      const existing = documents.get(id)
      if (!existing) throw new ApiError('Resume not found.', 404, {})
      const updated: Resume = {
        ...existing,
        ...(typeof patch.title === 'string'
          ? { title: patch.title.trim().slice(0, 120) || 'Untitled Resume' }
          : {}),
        ...(typeof patch.content === 'string' ? { content: patch.content } : {}),
        updatedAt: new Date().toISOString(),
      }
      documents.set(id, updated)
      return { resume: updated }
    },
  )
  apiMocks.deleteResume.mockReset().mockImplementation(async (id: string) => {
    documents.delete(id)
    return { ok: true }
  })
  apiMocks.duplicateResume.mockReset().mockImplementation(async (id: string) => {
    const original = documents.get(id)
    if (!original) throw new ApiError('Resume not found.', 404, {})
    const copy = makeResume({
      id: NEW_ID,
      title: `${original.title} (copy)`.slice(0, 120),
      content: original.content,
    })
    documents.set(copy.id, copy)
    return { resume: copy }
  })
  vi.mocked(compileLatex).mockReset().mockResolvedValue({
    ok: true,
    pdf: new Uint8Array([37, 80, 68, 70, 45]),
    error: null,
    log: '',
  })
  apiMocks.savePdf.mockReset().mockImplementation(async (id: string) => {
    const existing = documents.get(id)
    if (!existing) throw new ApiError('Resume not found.', 404, {})
    documents.set(id, { ...existing, compiledAt: NOW, lastCompileOk: true })
    return {
      ok: true,
      engine: 'busytex',
      compiledAt: NOW,
      pdfUrl: `/api/resumes/${id}/pdf?v=2`,
    }
  })
  apiMocks.markCompileFailed.mockReset().mockImplementation(async (id: string) => {
    const existing = documents.get(id)
    if (!existing) throw new ApiError('Resume not found.', 404, {})
    documents.set(id, { ...existing, lastCompileOk: false })
    return { ok: true }
  })
})

afterEach(() => {
  vi.useRealTimers()
})

function compileButton() {
  return screen.getAllByRole('button', { name: /^Compile/ })[0]
}

describe('App', () => {
  it('loads the list and opens the most recent document', async () => {
    render(<App />)

    expect(await screen.findByDisplayValue('My Resume')).toBeInTheDocument()
    expect(screen.getByTestId('editor')).toHaveValue(BASE_CONTENT)
    expect(screen.getByText('Saved for this session')).toBeInTheDocument()
    expect(screen.getByText('Resume Studio')).toBeInTheDocument()
    expect(apiMocks.getResume).toHaveBeenCalledWith(BASE_ID)
    expect(preloadLatexEngine).toHaveBeenCalled()
    await waitFor(() => {
      expect(document.title).toBe('My Resume · Resume Studio')
    })
  })

  it('shows the empty state and creates a document from a template', async () => {
    const user = userEvent.setup()
    documents.clear()
    render(<App />)

    expect(await screen.findByText('Your LaTeX resume workspace')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Create your first document/ }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Title'), 'New Resume')
    await user.click(within(dialog).getByRole('button', { name: /Create document/ }))

    await waitFor(() => {
      expect(apiMocks.createResume).toHaveBeenCalledWith({
        title: 'New Resume',
        templateId: 'classic',
      })
    })
    expect(await screen.findByDisplayValue('New Resume')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('autosaves editor changes after a short delay', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    fireEvent.change(screen.getByTestId('editor'), {
      target: { value: 'Updated body' },
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    await waitFor(
      () => {
        expect(apiMocks.updateResume).toHaveBeenCalledWith(BASE_ID, {
          title: 'My Resume',
          content: 'Updated body',
        })
      },
      { timeout: 2_500 },
    )
    await waitFor(() => {
      expect(screen.getByText('Saved for this session')).toBeInTheDocument()
    })
  })

  it('renames the document and saves immediately with ⌘S', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    fireEvent.change(screen.getByLabelText('Document title'), {
      target: { value: 'Renamed Resume' },
    })
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 's', metaKey: true })

    await waitFor(() => {
      expect(apiMocks.updateResume).toHaveBeenCalledWith(BASE_ID, {
        title: 'Renamed Resume',
        content: BASE_CONTENT,
      })
    })
    expect(await screen.findByDisplayValue('Renamed Resume')).toBeInTheDocument()
  })

  it('normalizes a blank title after saving', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    fireEvent.change(screen.getByLabelText('Document title'), { target: { value: '   ' } })
    fireEvent.keyDown(window, { key: 's', metaKey: true })

    expect(await screen.findByDisplayValue('Untitled Resume')).toBeInTheDocument()
  })

  it('compiles and shows the PDF preview', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(compileButton())

    await waitFor(() => {
      expect(compileLatex).toHaveBeenCalledWith(BASE_CONTENT)
    })
    expect(apiMocks.savePdf).toHaveBeenCalledWith(BASE_ID, expect.any(Uint8Array))
    expect(await screen.findByTitle('My Resume PDF preview')).toBeInTheDocument()
    expect(screen.getByText('PDF compiled')).toBeInTheDocument()
  })

  it('compiles with the keyboard shortcut', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    fireEvent.keyDown(window, { key: 'Enter', metaKey: true })

    await waitFor(() => {
      expect(compileLatex).toHaveBeenCalledWith(BASE_CONTENT)
    })
    expect(await screen.findByTitle('My Resume PDF preview')).toBeInTheDocument()
  })

  it('auto-compiles the latest edits after typing stops', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')
    vi.useFakeTimers()

    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'first edit' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900)
    })
    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'latest edit' } })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_199)
    })
    expect(compileLatex).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(compileLatex).toHaveBeenCalledTimes(1)
    expect(compileLatex).toHaveBeenCalledWith('latest edit')
    expect(apiMocks.savePdf).toHaveBeenCalledWith(BASE_ID, expect.any(Uint8Array))
    vi.useRealTimers()
  })

  it('serializes auto-compiles and recompiles edits made while compiling', async () => {
    let resolveFirst: ((value: CompileResult) => void) | null = null
    vi.mocked(compileLatex).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
    )
    render(<App />)
    await screen.findByDisplayValue('My Resume')
    vi.useFakeTimers()

    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'first source' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_200)
    })
    expect(compileLatex).toHaveBeenCalledTimes(1)
    expect(compileLatex).toHaveBeenLastCalledWith('first source')

    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'second source' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_200)
    })
    expect(compileLatex).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFirst?.({
        ok: true,
        pdf: new Uint8Array([37, 80, 68, 70, 45]),
        error: null,
        log: '',
      })
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(compileLatex).toHaveBeenCalledTimes(2)
    expect(compileLatex).toHaveBeenLastCalledWith('second source')
    vi.useRealTimers()
  })

  it('can disable auto-compile from the header', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Auto-compile'))
    expect(screen.getByTitle('Auto-compile')).toHaveAttribute('aria-pressed', 'false')
    expect(localStorage.getItem('resume-studio:auto-compile')).toBe('off')

    vi.useFakeTimers()
    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'manual only' } })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })

    expect(compileLatex).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('shows compilation errors and logs', async () => {
    const user = userEvent.setup()
    vi.mocked(compileLatex).mockResolvedValue({
      ok: false,
      pdf: null,
      error: 'Undefined control sequence',
      log: 'full compiler output',
    })
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(compileButton())

    expect(await screen.findByText('Compilation failed')).toBeInTheDocument()
    expect(screen.getByText('Undefined control sequence')).toBeInTheDocument()
    expect(apiMocks.markCompileFailed).toHaveBeenCalledWith(BASE_ID)

    await user.click(screen.getByRole('button', { name: 'Show log' }))
    expect(screen.getByText('full compiler output')).toBeInTheDocument()

    await user.click(screen.getByTitle('Dismiss'))
    expect(screen.queryByText('Compilation failed')).not.toBeInTheDocument()
  })

  it('switches between documents', async () => {
    const user = userEvent.setup()
    documents.set(
      SECOND_ID,
      makeResume({ id: SECOND_ID, title: 'Second Resume', content: 'second body' }),
    )
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByRole('button', { name: /Second Resume/ }))

    expect(await screen.findByDisplayValue('Second Resume')).toBeInTheDocument()
    expect(screen.getByTestId('editor')).toHaveValue('second body')
    expect(apiMocks.getResume).toHaveBeenCalledWith(SECOND_ID)
  })

  it('deletes a document after confirmation and selects the next one', async () => {
    const user = userEvent.setup()
    documents.set(
      SECOND_ID,
      makeResume({ id: SECOND_ID, title: 'Second Resume', content: 'second body' }),
    )
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Delete document'))
    const dialog = await screen.findByRole('dialog', { name: 'Delete document' })
    expect(dialog).toHaveTextContent('My Resume')
    await user.click(within(dialog).getByRole('button', { name: 'Delete document' }))

    await waitFor(() => {
      expect(apiMocks.deleteResume).toHaveBeenCalledWith(BASE_ID)
    })
    expect(await screen.findByDisplayValue('Second Resume')).toBeInTheDocument()
    expect(screen.getByText('Document deleted')).toBeInTheDocument()
  })

  it('does not delete when confirmation is declined', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Delete document'))
    const dialog = await screen.findByRole('dialog', { name: 'Delete document' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Delete document' })).not.toBeInTheDocument()
    expect(apiMocks.deleteResume).not.toHaveBeenCalled()
  })

  it('duplicates the current document', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Duplicate'))

    await waitFor(() => {
      expect(apiMocks.duplicateResume).toHaveBeenCalledWith(BASE_ID)
    })
    expect(await screen.findByDisplayValue('My Resume (copy)')).toBeInTheDocument()
    expect(screen.getByText('Document duplicated')).toBeInTheDocument()
  })

  it('imports a .tex file', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['\\documentclass{article}\nImported body'], 'imported.tex', {
      type: 'text/plain',
    })
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => {
      expect(apiMocks.createResume).toHaveBeenCalledWith({
        title: 'imported',
        content: '\\documentclass{article}\nImported body',
      })
    })
    expect(await screen.findByDisplayValue('imported')).toBeInTheDocument()
  })

  it('rejects an empty import', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, {
      target: { files: [new File(['   '], 'empty.tex', { type: 'text/plain' })] },
    })

    expect(await screen.findByText('That file is empty.')).toBeInTheDocument()
    expect(apiMocks.createResume).not.toHaveBeenCalled()
  })

  it('shows an error when the in-browser engine fails to load', async () => {
    const user = userEvent.setup()
    vi.mocked(compileLatex).mockRejectedValue(new Error('Could not load the engine.'))
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(compileButton())

    expect(await screen.findByText('Compilation failed')).toBeInTheDocument()
    expect(screen.getByText('Could not load the engine.')).toBeInTheDocument()
    expect(apiMocks.markCompileFailed).toHaveBeenCalledWith(BASE_ID)
  })

  it('reports save failures', async () => {
    apiMocks.updateResume.mockRejectedValue(new Error('offline'))
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    fireEvent.change(screen.getByTestId('editor'), { target: { value: 'cannot save' } })
    fireEvent.keyDown(window, { key: 's', metaKey: true })

    expect(await screen.findByText('Save failed')).toBeInTheDocument()
  })

  it('switches view modes and remembers the choice', async () => {
    const user = userEvent.setup()
    const { container } = render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Preview only'))

    expect(container.querySelector('.workspace')).toHaveClass('mode-preview')
    expect(localStorage.getItem('resume-studio:view')).toBe('preview')
  })

  it('starts in the saved view mode', async () => {
    localStorage.setItem('resume-studio:view', 'editor')
    const { container } = render(<App />)
    await screen.findByDisplayValue('My Resume')

    expect(container.querySelector('.workspace')).toHaveClass('mode-editor')
  })

  it('downloads an existing PDF', async () => {
    const user = userEvent.setup()
    documents.set(
      BASE_ID,
      makeResume({
        compiledAt: NOW,
        lastCompileOk: true,
        pdfUrl: `/api/resumes/${BASE_ID}/pdf`,
      }),
    )
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Download PDF'))

    expect(clickSpy).toHaveBeenCalled()
    clickSpy.mockRestore()
  })

  it('disables download until a PDF exists', async () => {
    render(<App />)
    await screen.findByDisplayValue('My Resume')
    expect(screen.getByTitle('Download PDF')).toBeDisabled()
  })

  it('surfaces document load failures', async () => {
    apiMocks.getResume.mockRejectedValue(new Error('Could not load document.'))
    render(<App />)

    expect(await screen.findByText('Couldn’t load this document')).toBeInTheDocument()
    expect(screen.getByText('Could not load document.')).toBeInTheDocument()
  })

  it('deletes a document from the sidebar menu', async () => {
    const user = userEvent.setup()
    documents.set(
      SECOND_ID,
      makeResume({ id: SECOND_ID, title: 'Second Resume', content: 'second body' }),
    )
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    const secondItem = screen.getByText('Second Resume').closest('.doc-item')
    expect(secondItem).not.toBeNull()
    const actions = secondItem!.querySelector('.doc-more') as HTMLButtonElement
    await user.click(actions)
    await user.click(screen.getByRole('menuitem', { name: /Delete/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete document' })
    expect(dialog).toHaveTextContent('Second Resume')
    await user.click(within(dialog).getByRole('button', { name: 'Delete document' }))

    await waitFor(() => {
      expect(apiMocks.deleteResume).toHaveBeenCalledWith(SECOND_ID)
    })
    expect(await screen.findByDisplayValue('My Resume')).toBeInTheDocument()
    expect(screen.queryByText('Second Resume')).not.toBeInTheDocument()
  })

  it('downloads a sidebar document PDF without opening it', async () => {
    const user = userEvent.setup()
    documents.set(
      SECOND_ID,
      makeResume({
        id: SECOND_ID,
        title: 'Second Resume',
        content: 'second body',
        compiledAt: NOW,
        lastCompileOk: true,
      }),
    )
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    const secondItem = screen.getByText('Second Resume').closest('.doc-item')
    const actions = secondItem!.querySelector('.doc-more') as HTMLButtonElement
    await user.click(actions)
    await user.click(screen.getByRole('menuitem', { name: /Download PDF/ }))

    expect(clickSpy).toHaveBeenCalled()
    expect(apiMocks.getResume).not.toHaveBeenCalledWith(SECOND_ID)
    clickSpy.mockRestore()
  })

  it('confirms Google Drive disconnection with a modal instead of a browser popup', async () => {
    const user = userEvent.setup()
    apiMocks.getDriveStatus.mockResolvedValue({
      available: true,
      connected: true,
      folderName: 'Resume Studio',
    })
    render(<App />)
    await screen.findByDisplayValue('My Resume')

    await user.click(screen.getByTitle('Disconnect Google Drive'))
    const dialog = await screen.findByRole('dialog', { name: 'Disconnect Google Drive' })
    expect(within(dialog).getByText(/stay in your Google Drive/i)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Disconnect Google Drive' }))
    await waitFor(() => {
      expect(apiMocks.disconnectDrive).toHaveBeenCalled()
    })
    expect(await screen.findByText('Google Drive disconnected')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

})
