import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

interface PdfDocumentProps {
  url: string
  title: string
  onReady: () => void
  onPageChange?: (page: number, total: number) => void
}

interface PdfPageProps {
  doc: PDFDocumentProxy
  pageNumber: number
  width: number
  onRendered: (pageNumber: number) => void
}

function PdfPage({ doc, pageNumber, width, onRendered }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null

    ;(async () => {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return

        const base = page.getViewport({ scale: 1 })
        const scale = width / base.width
        const cssWidth = Math.floor(base.width * scale)
        const cssHeight = Math.floor(base.height * scale)
        setSize({ width: cssWidth, height: cssHeight })

        const canvas = canvasRef.current
        if (!canvas) return
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale: scale * dpr })
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)

        const ctx = canvas.getContext('2d')
        if (!ctx) return
        renderTask = page.render({ canvasContext: ctx, viewport })
        await renderTask.promise
        if (!cancelled) onRendered(pageNumber)
      } catch (err) {
        if (
          !cancelled &&
          (err as { name?: string } | null)?.name !== 'RenderingCancelledException'
        ) {
          // The viewer will show an empty page if rendering fails.
        }
      }
    })()

    return () => {
      cancelled = true
      renderTask?.cancel()
    }
  }, [doc, pageNumber, width, onRendered])

  return (
    <div
      className="pdf-page"
      data-pdf-page={pageNumber}
      style={size ? { width: size.width, height: size.height } : undefined}
    >
      <canvas ref={canvasRef} aria-label={`Page ${pageNumber}`} />
    </div>
  )
}

export function PdfDocument({ url, title, onReady, onPageChange }: PdfDocumentProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState(false)
  const [width, setWidth] = useState(0)
  const renderedRef = useRef(new Set<number>())
  const readyRef = useRef(false)
  const docRef = useRef<PDFDocumentProxy | null>(null)
  const onReadyRef = useRef(onReady)
  const onPageChangeRef = useRef(onPageChange)
  onReadyRef.current = onReady
  onPageChangeRef.current = onPageChange

  useEffect(() => {
    let cancelled = false
    let loadingTask: { destroy: () => Promise<void> } | null = null
    renderedRef.current = new Set()
    readyRef.current = false
    docRef.current = null
    setDoc(null)
    setError(false)

    ;(async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        if (cancelled) return
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
        const task = pdfjs.getDocument({ url })
        loadingTask = task
        const loaded = await task.promise
        if (cancelled) return
        docRef.current = loaded
        setDoc(loaded)
      } catch {
        if (!cancelled) setError(true)
      }
    })()

    return () => {
      cancelled = true
      void loadingTask?.destroy()
    }
  }, [url])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return

    const measure = () => {
      const styles = window.getComputedStyle(container)
      const padding =
        (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0)
      const next = container.clientWidth - padding
      setWidth(Math.max(200, next > 0 ? next : 600))
    }

    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const reportPage = useCallback(() => {
    const container = scrollRef.current
    const currentDoc = docRef.current
    if (!container || !currentDoc) return
    const pages = container.querySelectorAll<HTMLElement>('[data-pdf-page]')
    if (!pages.length) return

    const top = container.getBoundingClientRect().top
    const threshold = top + container.clientHeight * 0.4
    let page = 1
    pages.forEach((el, index) => {
      if (el.getBoundingClientRect().top <= threshold) page = index + 1
    })
    onPageChangeRef.current?.(page, currentDoc.numPages)
  }, [])

  useEffect(() => {
    if (!doc) return
    onPageChangeRef.current?.(1, doc.numPages)
  }, [doc])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const onScroll = () => reportPage()
    container.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      container.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [reportPage])

  const handlePageRendered = useCallback((pageNumber: number) => {
    renderedRef.current.add(pageNumber)
    const currentDoc = docRef.current
    if (
      !readyRef.current &&
      currentDoc &&
      renderedRef.current.size >= currentDoc.numPages
    ) {
      readyRef.current = true
      onReadyRef.current()
    }
  }, [])

  return (
    <div className="pdf-viewer">
      <div
        className="pdf-scroll"
        ref={scrollRef}
        role="region"
        aria-label={`${title} PDF preview`}
      >
        {error && <div className="pdf-viewer-error">Could not render this PDF preview.</div>}
        {doc &&
          width > 0 &&
          Array.from({ length: doc.numPages }, (_, index) => (
            <PdfPage
              key={index}
              doc={doc}
              pageNumber={index + 1}
              width={width}
              onRendered={handlePageRendered}
            />
          ))}
      </div>
    </div>
  )
}
