import type { ComponentProps } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Preview } from './Preview'
import type { Resume } from '../types'

type PreviewProps = ComponentProps<typeof Preview>

const NOW = new Date().toISOString()

function makeResume(overrides: Partial<Resume> = {}): Resume {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'My Resume',
    content: '\\documentclass{article}',
    createdAt: NOW,
    updatedAt: NOW,
    compiledAt: null,
    lastCompileOk: null,
    pdfUrl: null,
    ...overrides,
  }
}

function renderPreview(overrides: Partial<PreviewProps> = {}) {
  const props: PreviewProps = {
    resume: makeResume(),
    compiling: false,
    compileError: null,
    onCompile: vi.fn(),
    onDismissError: vi.fn(),
    ...overrides,
  }
  const result = render(<Preview {...props} />)
  return { ...result, props }
}

describe('Preview', () => {
  it('shows an empty state and compiles from it', async () => {
    const user = userEvent.setup()
    const { props } = renderPreview()

    expect(screen.getByText('No PDF yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Compile PDF/ }))
    expect(props.onCompile).toHaveBeenCalled()
  })

  it('renders the compiled PDF in an iframe', () => {
    renderPreview({
      resume: makeResume({
        compiledAt: NOW,
        lastCompileOk: true,
        pdfUrl: '/api/resumes/abc/pdf',
      }),
    })

    const frame = screen.getByTitle('My Resume PDF preview')
    expect(frame).toHaveAttribute('src', '/api/resumes/abc/pdf#view=FitH')
    expect(screen.getByTitle('Open PDF in new tab')).toHaveAttribute(
      'href',
      '/api/resumes/abc/pdf',
    )
    expect(screen.getByText(/Compiled/)).toBeInTheDocument()
  })

  it('recompiles from the toolbar', async () => {
    const user = userEvent.setup()
    const { props } = renderPreview({
      resume: makeResume({ compiledAt: NOW, lastCompileOk: true, pdfUrl: '/pdf' }),
    })

    await user.click(screen.getByTitle('Recompile (⌘↵)'))
    expect(props.onCompile).toHaveBeenCalled()
  })

  it('keeps the current PDF visible while compiling without an overlay', () => {
    renderPreview({
      compiling: true,
      resume: makeResume({ compiledAt: NOW, lastCompileOk: true, pdfUrl: '/pdf' }),
    })

    expect(screen.getByTitle('My Resume PDF preview')).toBeInTheDocument()
    expect(screen.queryByText(/Compiling LaTeX/)).not.toBeInTheDocument()
    expect(screen.getByTitle('Recompile (⌘↵)')).toBeDisabled()
  })

  it('disables the empty-state compile button while compiling, without an overlay', () => {
    renderPreview({ compiling: true })
    expect(screen.getByRole('button', { name: /Compile PDF/ })).toBeDisabled()
    expect(screen.queryByText(/Compiling LaTeX/)).not.toBeInTheDocument()
  })

  it('keeps the previous PDF visible until the replacement has loaded', async () => {
    const first = makeResume({ compiledAt: NOW, lastCompileOk: true, pdfUrl: '/old.pdf' })
    const { container, rerender, props } = renderPreview({ resume: first })

    rerender(<Preview {...props} resume={{ ...first, pdfUrl: '/new.pdf' }} />)

    let frames = container.querySelectorAll('iframe')
    expect(frames).toHaveLength(2)
    expect(frames[0]).toHaveAttribute('src', '/old.pdf#view=FitH')
    expect(frames[1]).toHaveAttribute('src', '/new.pdf#view=FitH')
    expect(frames[1]).toHaveClass('pdf-frame-current')

    fireEvent.load(frames[1])

    await waitFor(() => expect(container.querySelectorAll('iframe')).toHaveLength(1))
    frames = container.querySelectorAll('iframe')
    expect(frames[0]).toHaveAttribute('src', '/new.pdf#view=FitH')
    expect(frames[0]).toHaveClass('is-loaded')
  })

  it('shows compilation errors with an optional log', async () => {
    const user = userEvent.setup()
    const { props } = renderPreview({
      compileError: {
        error: 'Undefined control sequence',
        log: 'line one\\nline two',
      },
    })

    expect(screen.getByText('Compilation failed')).toBeInTheDocument()
    expect(screen.getByText('Undefined control sequence')).toBeInTheDocument()
    expect(screen.queryByText(/line one/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show log' }))
    expect(screen.getByText(/line one/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Hide log' }))
    expect(screen.queryByText(/line one/)).not.toBeInTheDocument()

    await user.click(screen.getByTitle('Dismiss'))
    expect(props.onDismissError).toHaveBeenCalled()
  })

  it('keeps the error panel visible alongside an existing PDF', () => {
    renderPreview({
      resume: makeResume({ compiledAt: NOW, lastCompileOk: false, pdfUrl: '/old.pdf' }),
      compileError: { error: 'New compile failed', log: '' },
    })

    expect(screen.getByTitle('My Resume PDF preview')).toBeInTheDocument()
    expect(screen.getByText('New compile failed')).toBeInTheDocument()
  })
})
