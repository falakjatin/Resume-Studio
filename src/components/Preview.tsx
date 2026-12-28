import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ExternalLink,
  FileText,
  Loader2,
  Play,
  RefreshCw,
  X,
} from 'lucide-react'
import type { Resume } from '../types'
import { timeAgo } from '../utils'
import { PdfDocument } from './PdfDocument'

export interface CompileError {
  error: string
  log: string
}

interface PreviewProps {
  resume: Resume
  compiling: boolean
  compileError: CompileError | null
  onCompile: () => void
  onDismissError: () => void
}

interface PdfLayer {
  key: string
  resumeId: string
  url: string
  loaded: boolean
}

const PDF_FADE_MS = 220

export const Preview = memo(function Preview({
  resume,
  compiling,
  compileError,
  onCompile,
  onDismissError,
}: PreviewProps) {
  const [showLog, setShowLog] = useState(false)
  const [pageInfo, setPageInfo] = useState<{ url: string; page: number; total: number } | null>(
    null,
  )
  const hasPdf = Boolean(resume.pdfUrl)
  const pdfUrl = resume.pdfUrl ?? null
  const [layers, setLayers] = useState<PdfLayer[]>(() =>
    pdfUrl
      ? [
          {
            key: `${resume.id}:${pdfUrl}`,
            resumeId: resume.id,
            url: pdfUrl,
            loaded: false,
          },
        ]
      : [],
  )
  const layersRef = useRef(layers)
  layersRef.current = layers

  useLayoutEffect(() => {
    setPageInfo(null)
    if (!pdfUrl) {
      if (layersRef.current.length > 0) {
        layersRef.current = []
        setLayers([])
      }
      return
    }
    const key = `${resume.id}:${pdfUrl}`
    if (layersRef.current.some((layer) => layer.key === key)) return
    const nextLayer: PdfLayer = { key, resumeId: resume.id, url: pdfUrl, loaded: false }
    const latest = layersRef.current[layersRef.current.length - 1]
    const next = latest && latest.resumeId === resume.id ? [...layersRef.current, nextLayer] : [nextLayer]
    layersRef.current = next
    setLayers(next)
  }, [pdfUrl, resume.id])

  const handleFrameLoad = useCallback((key: string) => {
    setLayers((prev) => {
      const next = prev.map((layer) =>
        layer.key === key && !layer.loaded ? { ...layer, loaded: true } : layer,
      )
      layersRef.current = next
      return next
    })
  }, [])

  useEffect(() => {
    if (layers.length <= 1) return
    const newest = layers[layers.length - 1]
    if (!newest.loaded) return
    const timer = window.setTimeout(() => {
      setLayers((prev) => {
        const last = prev[prev.length - 1]
        if (!last?.loaded) return prev
        const next = [last]
        layersRef.current = next
        return next
      })
    }, PDF_FADE_MS)
    return () => window.clearTimeout(timer)
  }, [layers])

  return (
    <section className="preview-pane">
      <header className="pane-head">
        <div className="pane-title">
          <span className="live-dot" />
          PDF Preview
        </div>
        <div className="pane-actions">
          {pageInfo?.url === pdfUrl && pageInfo.total > 0 && (
            <span
              className="pdf-page-counter"
              aria-label={`Page ${pageInfo.page} of ${pageInfo.total}`}
            >
              {pageInfo.page} / {pageInfo.total}
            </span>
          )}
          {resume.compiledAt && (
            <span className="compiled-at">Compiled {timeAgo(resume.compiledAt)}</span>
          )}
          {hasPdf && (
            <a
              className="icon-btn"
              href={resume.pdfUrl ?? '#'}
              target="_blank"
              rel="noreferrer"
              title="Open PDF in new tab"
            >
              <ExternalLink size={15} />
            </a>
          )}
          <button
            className="icon-btn"
            onClick={onCompile}
            disabled={compiling}
            title="Recompile (⌘↵)"
          >
            <RefreshCw size={15} className={compiling ? 'spin' : undefined} />
          </button>
        </div>
      </header>

      <div className="preview-body">
        {layers.length > 0 ? (
          layers.map((layer, index) => {
            const isCurrent = index === layers.length - 1
            return (
              <div
                key={layer.key}
                className={`pdf-layer${
                  isCurrent ? ' pdf-layer-current' : ' pdf-layer-previous'
                }${layer.loaded ? ' is-loaded' : ''}`}
                style={{ zIndex: index + 1 }}
                aria-hidden={isCurrent ? undefined : true}
              >
                <PdfDocument
                  url={layer.url}
                  title={isCurrent ? resume.title : ''}
                  onReady={() => handleFrameLoad(layer.key)}
                  onPageChange={
                    isCurrent
                      ? (page, total) => setPageInfo({ url: layer.url, page, total })
                      : undefined
                  }
                />
              </div>
            )
          })
        ) : (
          <div className="preview-empty">
            <div className="preview-empty-icon">
              <FileText size={26} />
            </div>
            <h3>No PDF yet</h3>
            <p>Compile your LaTeX document to see the result here.</p>
            <button className="primary-btn" onClick={onCompile} disabled={compiling}>
              {compiling ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Play size={15} />
              )}
              Compile PDF
            </button>
          </div>
        )}

        {compileError && (
          <div className="error-panel">
            <div className="error-head">
              <span className="error-title">
                <AlertCircle size={15} />
                Compilation failed
              </span>
              <div className="error-actions">
                <button
                  className="link-btn"
                  onClick={() => setShowLog((v) => !v)}
                >
                  {showLog ? 'Hide log' : 'Show log'}
                </button>
                <button
                  className="icon-btn small"
                  onClick={onDismissError}
                  title="Dismiss"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            <pre className="error-message">{compileError.error}</pre>
            {showLog && compileError.log && (
              <pre className="error-log">{compileError.log}</pre>
            )}
          </div>
        )}
      </div>
    </section>
  )
})
