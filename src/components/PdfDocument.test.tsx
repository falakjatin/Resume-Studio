import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PdfDocument } from './PdfDocument'

const pdfjsMocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
}))

vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: '/pdf.worker.min.mjs',
}))

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: pdfjsMocks.getDocument,
}))

function makeFakeDocument(numPages = 2) {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: 800 * scale,
    }),
    render: vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() })),
  }
  return {
    numPages,
    getPage: vi.fn().mockResolvedValue(page),
    destroy: vi.fn().mockResolvedValue(undefined),
  }
}

describe('PdfDocument', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      {} as CanvasRenderingContext2D,
    )
    pdfjsMocks.getDocument.mockReturnValue({
      promise: Promise.resolve(makeFakeDocument()),
      destroy: vi.fn().mockResolvedValue(undefined),
    })
  })

  it('renders every page and reports readiness and page changes', async () => {
    const onReady = vi.fn()
    const onPageChange = vi.fn()

    const { container } = render(
      <PdfDocument
        url="/doc.pdf"
        title="Resume"
        onReady={onReady}
        onPageChange={onPageChange}
      />,
    )

    await waitFor(() => expect(onReady).toHaveBeenCalled())
    expect(onPageChange).toHaveBeenCalledWith(1, 2)
    expect(container.querySelectorAll('canvas')).toHaveLength(2)
    expect(screen.getByLabelText('Resume PDF preview')).toBeInTheDocument()
    expect(screen.queryByLabelText('Page 1 of 2')).not.toBeInTheDocument()
  })

  it('updates the current page as the preview scrolls', async () => {
    const onPageChange = vi.fn()
    const { container } = render(
      <PdfDocument url="/doc.pdf" title="Resume" onReady={vi.fn()} onPageChange={onPageChange} />,
    )

    await waitFor(() => expect(container.querySelectorAll('canvas')).toHaveLength(2))
    const scroll = container.querySelector('.pdf-scroll') as HTMLElement
    const pages = container.querySelectorAll<HTMLElement>('[data-pdf-page]')
    Object.defineProperty(scroll, 'clientHeight', { value: 400, configurable: true })
    vi.spyOn(scroll, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    vi.spyOn(pages[0], 'getBoundingClientRect').mockReturnValue({ top: -100 } as DOMRect)
    vi.spyOn(pages[1], 'getBoundingClientRect').mockReturnValue({ top: 100 } as DOMRect)

    fireEvent.scroll(scroll)

    await waitFor(() => expect(onPageChange).toHaveBeenLastCalledWith(2, 2))
  })

  it('shows an error when the PDF cannot be loaded', async () => {
    pdfjsMocks.getDocument.mockReturnValue({
      promise: Promise.reject(new Error('broken pdf')),
      destroy: vi.fn().mockResolvedValue(undefined),
    })

    render(<PdfDocument url="/bad.pdf" title="Broken" onReady={vi.fn()} />)

    expect(await screen.findByText('Could not render this PDF preview.')).toBeInTheDocument()
  })
})
