import type { ComponentProps } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Preview } from './Preview'
import type { Resume } from '../types'

vi.mock('./PdfDocument', async () => {
  const React = await import('react')
  return {
    PdfDocument: ({
      url,
      title,
      onReady,
      onPageChange,
    }: {
      url: string
      title: string
      onReady: () => void
      onPageChange?: (page: number, total: number) => void
    }) =>
      React.createElement(
        'div',
        {
          'data-testid': 'pdf-document',
          'data-url': url,
          'aria-label': title ? `${title} PDF preview` : undefined,
        },
        React.createElement(
          'button',
          { type: 'button', onClick: onReady },
          `ready ${url}`,
        ),
        React.createElement(
          'button',
          { type: 'button', onClick: () => onPageChange?.(2, 3) },
          `pages ${url}`,
        ),
      ),
  }
})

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

  it('renders the compiled PDF in the custom viewer', () => {
    renderPreview({
      resume: makeResume({
        compiledAt: NOW,
        lastCompileOk: true,
        pdfUrl: '/api/resumes/abc/pdf',
      }),
    })

    expect(screen.getByLabelText('My Resume PDF preview')).toHaveAttribute(
      'data-url',
      '/api/resumes/abc/pdf',
    )
    expect(screen.getByTitle('Open PDF in new tab')).toHaveAttribute(
      'href',
      '/api/resumes/abc/pdf',
    )
    expect(screen.getByText(/Compiled/)).toBeInTheDocument()
    expect(screen.queryByText(/Compiling LaTeX/)).not.toBeInTheDocument()
  })

  it('shows the current page on the right side of the header', async () => {
    const user = userEvent.setup()
    const { container } = renderPreview({
      resume: makeResume({
        compiledAt: NOW,
        lastCompileOk: true,
        pdfUrl: '/pdf',
      }),
    })

    expect(screen.queryByLabelText('Page 2 of 3')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'pages /pdf' }))

    const counter = screen.getByLabelText('Page 2 of 3')
    expect(counter).toHaveTextContent('2 / 3')
    expect(container.querySelector('.pane-head')).toContainElement(counter)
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

    expect(screen.getByLabelText('My Resume PDF preview')).toBeInTheDocument()
    expect(screen.queryByText(/Compiling LaTeX/)).not.toBeInTheDocument()
    expect(screen.getByTitle('Recompile (⌘↵)')).toBeDisabled()
  })

  it('disables the empty-state compile button while compiling, without an overlay', () => {
    renderPreview({ compiling: true })
    expect(screen.getByRole('button', { name: /Compile PDF/ })).toBeDisabled()
    expect(screen.queryByText(/Compiling LaTeX/)).not.toBeInTheDocument()
  })

  it('keeps the previous PDF visible until the replacement has loaded', async () => {
    const user = userEvent.setup()
    const first = makeResume({ compiledAt: NOW, lastCompileOk: true, pdfUrl: '/old.pdf' })
    const { container, rerender, props } = renderPreview({ resume: first })

    rerender(<Preview {...props} resume={{ ...first, pdfUrl: '/new.pdf' }} />)

    let layers = container.querySelectorAll('.pdf-layer')
    expect(layers).toHaveLength(2)
    expect(layers[0]).toHaveClass('pdf-layer-previous')
    expect(layers[1]).toHaveClass('pdf-layer-current')
    expect(layers[1]).not.toHaveClass('is-loaded')
    expect(layers[1].querySelector('[data-testid="pdf-document"]')).toHaveAttribute(
      'data-url',
      '/new.pdf',
    )

    await user.click(screen.getByRole('button', { name: 'ready /new.pdf' }))

    await waitFor(() => expect(container.querySelectorAll('.pdf-layer')).toHaveLength(1))
    layers = container.querySelectorAll('.pdf-layer')
    expect(layers[0]).toHaveClass('is-loaded')
    expect(layers[0].querySelector('[data-testid="pdf-document"]')).toHaveAttribute(
      'data-url',
      '/new.pdf',
    )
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

    expect(screen.getByLabelText('My Resume PDF preview')).toBeInTheDocument()
    expect(screen.getByText('New compile failed')).toBeInTheDocument()
  })
})
