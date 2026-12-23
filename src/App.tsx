import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  FileText,
  HardDrive,
  Loader2,
  Menu,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Zap,
} from 'lucide-react'

import { api } from './api'
import { compileLatex, preloadLatexEngine } from './latex'
import type {
  DriveStatus,
  Resume,
  ResumeSummary,
  Template,
} from './types'
import { Editor } from './components/Editor'
import { Sidebar } from './components/Sidebar'
import { Preview, type CompileError } from './components/Preview'
import { NewResumeModal } from './components/NewResumeModal'
import { DriveConnectModal } from './components/DriveConnectModal'
import { DisconnectDriveModal } from './components/DisconnectDriveModal'
import { DeleteResumeModal } from './components/DeleteResumeModal'
import { slugify } from './utils'

type ViewMode = 'split' | 'editor' | 'preview'
type Toast = { message: string; tone: 'ok' | 'error' }

const VIEW_MODES: { mode: ViewMode; label: string; icon: typeof Columns2 }[] = [
  { mode: 'split', label: 'Split view', icon: Columns2 },
  { mode: 'editor', label: 'Editor only', icon: Code2 },
  { mode: 'preview', label: 'Preview only', icon: Eye },
]

const AUTO_COMPILE_DELAY = 1200

function summaryOf(resume: Resume): ResumeSummary {
  const { id, title, createdAt, updatedAt, compiledAt, lastCompileOk } = resume
  return { id, title, createdAt, updatedAt, compiledAt, lastCompileOk }
}

export default function App() {
  const [loadingWorkspace, setLoadingWorkspace] = useState(true)
  const [resumes, setResumes] = useState<ResumeSummary[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [drive, setDrive] = useState<DriveStatus | null>(null)
  const [driveBusy, setDriveBusy] = useState(false)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [resume, setResume] = useState<Resume | null>(null)
  const [doc, setDoc] = useState('')
  const [title, setTitle] = useState('')
  const [loadingResume, setLoadingResume] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [compiling, setCompiling] = useState(false)
  const [compileError, setCompileError] = useState<CompileError | null>(null)
  const [engineReady, setEngineReady] = useState(false)
  const [autoCompile, setAutoCompile] = useState(() => {
    const stored = localStorage.getItem('resume-studio:auto-compile')
    return stored !== 'off'
  })

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const stored = localStorage.getItem('resume-studio:view')
    return stored === 'editor' || stored === 'preview' || stored === 'split'
      ? stored
      : 'split'
  })
  const [query, setQuery] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const [modalOpen, setModalOpen] = useState(false)
  const [driveConsentOpen, setDriveConsentOpen] = useState(false)
  const [disconnectOpen, setDisconnectOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null)
  const [deletingResume, setDeletingResume] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const compilingRef = useRef(false)
  const autoCompileRef = useRef(autoCompile)
  autoCompileRef.current = autoCompile
  const autoCompileTimer = useRef<number | undefined>(undefined)
  const pendingAutoCompileRef = useRef(false)
  const lastCompiledRef = useRef<{ id: string; source: string } | null>(null)
  const docRef = useRef(doc)
  docRef.current = doc
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const compileRef = useRef<((options?: { auto?: boolean }) => Promise<void>) | null>(null)

  const flash = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    window.clearTimeout(toastTimer.current)
    setToast({ message, tone })
    toastTimer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  useEffect(() => {
    let cancelled = false
    const preload = preloadLatexEngine as typeof preloadLatexEngine | undefined
    if (typeof preload !== 'function') {
      setEngineReady(true)
      return
    }
    preload()
      .then(() => {
        if (!cancelled) setEngineReady(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    localStorage.setItem('resume-studio:auto-compile', autoCompile ? 'on' : 'off')
  }, [autoCompile])

  useEffect(() => {
    if (autoCompile) return
    window.clearTimeout(autoCompileTimer.current)
    autoCompileTimer.current = undefined
    pendingAutoCompileRef.current = false
  }, [autoCompile])

  useEffect(() => {
    window.clearTimeout(autoCompileTimer.current)
    autoCompileTimer.current = undefined
    pendingAutoCompileRef.current = false
  }, [selectedId])

  useEffect(
    () => () => {
      window.clearTimeout(autoCompileTimer.current)
      autoCompileTimer.current = undefined
      pendingAutoCompileRef.current = false
    },
    [],
  )

  useEffect(() => {
    const url = new URL(window.location.href)
    const connected = url.searchParams.get('drive')
    const error = url.searchParams.get('drive_error')
    if (!connected && !error) return

    if (error) flash(error, 'error')
    else flash('Google Drive connected')

    url.searchParams.delete('drive')
    url.searchParams.delete('drive_error')
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
  }, [flash])

  const handleDisconnectDrive = useCallback(async () => {
    setDriveBusy(true)
    try {
      await api.disconnectDrive()
      setDrive((prev) => (prev ? { ...prev, connected: false, folderName: null } : prev))
      const list = await api.listResumes()
      setResumes(list.resumes)
      setSelectedId(list.resumes[0]?.id ?? null)
      flash('Google Drive disconnected')
      return true
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not disconnect Google Drive.', 'error')
      return false
    } finally {
      setDriveBusy(false)
    }
  }, [flash])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [list, templateResult, driveResult] = await Promise.allSettled([
        api.listResumes(),
        api.listTemplates(),
        api.getDriveStatus(),
      ])
      if (cancelled) return

      if (list.status === 'fulfilled') {
        setResumes(list.value.resumes)
        if (list.value.resumes[0]) setSelectedId(list.value.resumes[0].id)
      } else {
        setLoadError(list.reason instanceof Error ? list.reason.message : 'Failed to load.')
      }

      if (templateResult.status === 'fulfilled') setTemplates(templateResult.value.templates)
      if (driveResult.status === 'fulfilled') setDrive(driveResult.value)
      setLoadingWorkspace(false)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setResume(null)
      setDoc('')
      setTitle('')
      return
    }

    let cancelled = false
    setLoadingResume(true)
    setLoadError(null)
    api
      .getResume(selectedId)
      .then(({ resume: loaded }) => {
        if (cancelled) return
        setResume(loaded)
        setDoc(loaded.content)
        setTitle(loaded.title)
        setSaveError(false)
        setCompileError(null)
        lastCompiledRef.current = loaded.compiledAt
          ? { id: loaded.id, source: loaded.content }
          : null
        setLoadingResume(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Failed to load document.')
        setLoadingResume(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedId, reloadToken])

  useEffect(() => {
    document.title = title ? `${title} · Resume Studio` : 'Resume Studio'
  }, [title])

  useEffect(() => {
    localStorage.setItem('resume-studio:view', viewMode)
  }, [viewMode])

  const dirty = Boolean(resume) && (doc !== resume?.content || title !== resume?.title)
  const driveConnected = Boolean(drive?.connected)

  const persist = useCallback(async (): Promise<boolean> => {
    if (!resume || resume.id !== selectedId) return false
    setSaving(true)
    setSaveError(false)
    try {
      const { resume: saved } = await api.updateResume(resume.id, {
        title,
        content: doc,
      })
      setResume((prev) => (prev && prev.id === saved.id ? { ...prev, ...saved } : prev))
      setResumes((prev) =>
        prev.map((item) => (item.id === saved.id ? { ...item, ...summaryOf(saved) } : item)),
      )
      setTitle((prev) => (prev.trim() === '' ? saved.title : prev))
      return true
    } catch {
      setSaveError(true)
      return false
    } finally {
      setSaving(false)
    }
  }, [resume, selectedId, title, doc])

  useEffect(() => {
    if (!resume || resume.id !== selectedId || loadingResume) return
    if (doc === resume.content && title === resume.title) return
    const timer = window.setTimeout(() => {
      void persist()
    }, 900)
    return () => window.clearTimeout(timer)
  }, [doc, title, resume, selectedId, loadingResume, persist])

  const markCompileFailed = useCallback(async (id: string) => {
    setResume((prev) =>
      prev && prev.id === id ? { ...prev, lastCompileOk: false } : prev,
    )
    setResumes((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, lastCompileOk: false } : item,
      ),
    )
    await api.markCompileFailed(id).catch(() => {})
  }, [])

  const compile = useCallback(
    async (options?: { auto?: boolean }) => {
      const auto = options?.auto === true
      if (!resume || resume.id !== selectedId) return
      if (auto) {
        if (!autoCompileRef.current || !doc.trim()) return
        const last = lastCompiledRef.current
        if (last && last.id === resume.id && last.source === doc) return
      }
      if (compilingRef.current) {
        if (auto) pendingAutoCompileRef.current = true
        return
      }
      compilingRef.current = true
      const id = resume.id
      const source = doc
      const needsSave = doc !== resume.content || title !== resume.title
      const savePromise = needsSave ? persist() : null
      const isStaleAuto = () =>
        auto && (docRef.current !== source || selectedIdRef.current !== id)

      try {
        setCompiling(true)
        setCompileError(null)

        let result
        try {
          result = await compileLatex(source)
        } catch (err) {
          if (isStaleAuto()) return
          setCompileError({
            error: err instanceof Error ? err.message : 'LaTeX compilation failed.',
            log: '',
          })
          await markCompileFailed(id)
          return
        }

        if (isStaleAuto()) return

        if (!result.ok) {
          setCompileError({ error: result.error, log: result.log })
          await markCompileFailed(id)
          return
        }

        if (savePromise) {
          const savedDoc = await savePromise
          if (!savedDoc) return
        }

        if (isStaleAuto()) return

        let saved
        try {
          saved = await api.savePdf(id, result.pdf)
        } catch (err) {
          setCompileError({
            error: err instanceof Error ? err.message : 'Could not save the compiled PDF.',
            log: '',
          })
          await markCompileFailed(id)
          return
        }

        lastCompiledRef.current = { id, source }
        setResume((prev) =>
          prev && prev.id === id
            ? {
                ...prev,
                pdfUrl: saved.pdfUrl,
                compiledAt: saved.compiledAt,
                lastCompileOk: true,
              }
            : prev,
        )
        setResumes((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  compiledAt: saved.compiledAt,
                  lastCompileOk: true,
                }
              : item,
          ),
        )
        if (!auto) flash('PDF compiled')
      } finally {
        compilingRef.current = false
        setCompiling(false)
        if (pendingAutoCompileRef.current) {
          pendingAutoCompileRef.current = false
          if (docRef.current !== source) {
            void compileRef.current?.({ auto: true })
          }
        }
      }
    },
    [resume, selectedId, doc, title, persist, markCompileFailed, flash],
  )

  compileRef.current = compile

  const scheduleAutoCompile = useCallback(() => {
    window.clearTimeout(autoCompileTimer.current)
    if (!autoCompileRef.current) return
    autoCompileTimer.current = window.setTimeout(() => {
      autoCompileTimer.current = undefined
      void compileRef.current?.({ auto: true })
    }, AUTO_COMPILE_DELAY)
  }, [])

  const handleDocChange = useCallback(
    (value: string) => {
      if (value === docRef.current) return
      docRef.current = value
      setDoc(value)
      scheduleAutoCompile()
    },
    [scheduleAutoCompile],
  )

  const actionsRef = useRef({
    save: () => {},
    compile: () => {},
    enabled: true,
  })
  actionsRef.current = {
    save: () => {
      void persist()
    },
    compile: () => {
      void compile()
    },
    enabled: !modalOpen && !driveConsentOpen && !disconnectOpen && !deleteTarget,
  }

  const handleCompileClick = useCallback(() => {
    void actionsRef.current.compile()
  }, [])

  const handleSave = useCallback(() => {
    void actionsRef.current.save()
  }, [])

  const dismissCompileError = useCallback(() => setCompileError(null), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.defaultPrevented) return
      if (!actionsRef.current.enabled) return
      if (event.key.toLowerCase() === 's') {
        event.preventDefault()
        actionsRef.current.save()
      } else if (event.key === 'Enter') {
        event.preventDefault()
        actionsRef.current.compile()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const selectResume = useCallback(
    (id: string) => {
      if (id === selectedId) return
      if (resume && (doc !== resume.content || title !== resume.title)) {
        void api.updateResume(resume.id, { title, content: doc }).catch(() => {})
      }
      setSelectedId(id)
    },
    [selectedId, resume, doc, title],
  )

  const handleCreate = useCallback(
    async (input: { title: string; templateId: string }) => {
      setCreating(true)
      setCreateError(null)
      try {
        const { resume: created } = await api.createResume({
          title: input.title || undefined,
          templateId: input.templateId,
        })
        setResumes((prev) => [summaryOf(created), ...prev])
        setModalOpen(false)
        setResume(created)
        setDoc(created.content)
        setTitle(created.title)
        setSaveError(false)
        setCompileError(null)
        setSelectedId(created.id)
        flash('Document created')
      } catch (err) {
        setCreateError(err instanceof Error ? err.message : 'Could not create document.')
      } finally {
        setCreating(false)
      }
    },
    [flash],
  )

  const handleDuplicate = useCallback(async () => {
    if (!resume) return
    if (doc !== resume.content || title !== resume.title) {
      const saved = await persist()
      if (!saved) return
    }
    try {
      const { resume: copy } = await api.duplicateResume(resume.id)
      const list = await api.listResumes()
      setResumes(list.resumes)
      setResume(copy)
      setDoc(copy.content)
      setTitle(copy.title)
      setSaveError(false)
      setCompileError(null)
      setSelectedId(copy.id)
      flash('Document duplicated')
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not duplicate.', 'error')
    }
  }, [resume, doc, title, persist, flash])

  const requestDelete = useCallback((target: { id: string; title: string }) => {
    setDeleteTarget(target)
  }, [])

  const closeDeleteModal = useCallback(() => {
    setDeleteTarget(null)
  }, [])

  const confirmDeleteResume = useCallback(async () => {
    if (!deleteTarget) return
    setDeletingResume(true)
    try {
      await api.deleteResume(deleteTarget.id)
      const remaining = resumes.filter((item) => item.id !== deleteTarget.id)
      setResumes(remaining)
      if (selectedId === deleteTarget.id) {
        setSelectedId(remaining[0]?.id ?? null)
      }
      flash('Document deleted')
      setDeleteTarget(null)
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Could not delete.', 'error')
    } finally {
      setDeletingResume(false)
    }
  }, [deleteTarget, resumes, selectedId, flash])

  const handleDelete = useCallback(async () => {
    if (!resume) return
    requestDelete(resume)
  }, [resume, requestDelete])

  const handleDeleteFromSidebar = useCallback(
    (target: ResumeSummary) => {
      requestDelete(target)
    },
    [requestDelete],
  )

  const handleDownloadFromSidebar = useCallback(
    (target: ResumeSummary) => {
      if (!target.compiledAt) return
      const anchor = document.createElement('a')
      anchor.href = `/api/resumes/${encodeURIComponent(target.id)}/pdf?v=${encodeURIComponent(
        target.compiledAt,
      )}`
      anchor.download = `${slugify(target.title)}.pdf`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
    },
    [],
  )

  const handleDownload = useCallback(() => {
    if (!resume?.pdfUrl) return
    const anchor = document.createElement('a')
    anchor.href = resume.pdfUrl
    anchor.download = `${slugify(title)}.pdf`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }, [resume, title])

  const handleImportFile = useCallback(
    async (file: File) => {
      if (file.size > 1_000_000) {
        flash('File is too large (max 1 MB).', 'error')
        return
      }
      try {
        const content = await file.text()
        if (!content.trim()) {
          flash('That file is empty.', 'error')
          return
        }
        const title = file.name.replace(/\.(tex|latex|txt)$/i, '') || 'Imported document'
        const { resume: imported } = await api.createResume({ title, content })
        setResumes((prev) => [summaryOf(imported), ...prev])
        setResume(imported)
        setDoc(imported.content)
        setTitle(imported.title)
        setSaveError(false)
        setCompileError(null)
        setSelectedId(imported.id)
        flash(`Imported “${imported.title}”`)
      } catch (err) {
        flash(err instanceof Error ? err.message : 'Import failed.', 'error')
      }
    },
    [flash],
  )

  const openNew = useCallback(() => {
    setCreateError(null)
    setModalOpen(true)
  }, [])

  const closeSidebar = useCallback(() => setSidebarOpen(false), [])
  const openImport = useCallback(() => fileInputRef.current?.click(), [])
  const requestDisconnectDrive = useCallback(() => setDisconnectOpen(true), [])
  const closeDisconnect = useCallback(() => setDisconnectOpen(false), [])
  const confirmDisconnectDrive = useCallback(async () => {
    if (await handleDisconnectDrive()) setDisconnectOpen(false)
  }, [handleDisconnectDrive])
  const openDriveConsent = useCallback(() => {
    setSidebarOpen(false)
    setDriveConsentOpen(true)
  }, [])
  const closeDriveConsent = useCallback(() => setDriveConsentOpen(false), [])

  const showDocument = Boolean(selectedId) && Boolean(resume) && resume?.id === selectedId && !loadError

  if (loadingWorkspace) {
    return (
      <div className="app">
        <main className="main">
          <div className="loading-state">
            <Loader2 size={22} className="spin" />
            <span>Opening workspace…</span>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="app">
      <Sidebar
        resumes={resumes}
        selectedId={selectedId}
        query={query}
        onQueryChange={setQuery}
        onSelect={selectResume}
        onNew={openNew}
        onImport={openImport}
        onDeleteResume={handleDeleteFromSidebar}
        onDownloadResume={handleDownloadFromSidebar}
        open={sidebarOpen}
        onClose={closeSidebar}
        drive={drive}
        driveBusy={driveBusy}
        onConnectDrive={openDriveConsent}
        onDisconnectDrive={requestDisconnectDrive}
      />

      <main className="main">
        {!selectedId && !loadError && (
          <div className="empty-state">
            <button
              className="icon-btn menu-btn floating-menu"
              onClick={() => setSidebarOpen(true)}
              title="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="empty-art">
              <div className="empty-icon">
                <FileText size={30} />
              </div>
              <span className="empty-rule r1" />
              <span className="empty-rule r2" />
              <span className="empty-rule r3" />
            </div>
            <h1>Your LaTeX resume workspace</h1>
            <p>
              Write in LaTeX and compile to PDF right in your browser. Connect Google Drive
              to save your resumes across sessions; otherwise documents stay in this session
              only.
            </p>
            <button className="primary-btn large" onClick={openNew}>
              <Plus size={16} />
              Create your first document
            </button>
            {drive?.available && !drive.connected && (
              <a
                className="empty-drive-link"
                href="/api/drive/connect"
                onClick={(event) => {
                  event.preventDefault()
                  openDriveConsent()
                }}
              >
                <HardDrive size={14} />
                Connect Google Drive to save permanently
              </a>
            )}
            <span className="empty-hint">
              Tip: press <kbd>⌘</kbd> + <kbd>↵</kbd> to compile from the editor.
            </span>
          </div>
        )}

        {loadError && (
          <div className="empty-state">
            <div className="empty-icon error">
              <AlertCircle size={28} />
            </div>
            <h1>{selectedId ? 'Couldn’t load this document' : 'Couldn’t load your workspace'}</h1>
            <p>{loadError}</p>
            <button
              className="primary-btn"
              onClick={() => {
                if (selectedId) {
                  setLoadError(null)
                  setReloadToken((value) => value + 1)
                } else {
                  window.location.reload()
                }
              }}
            >
              <RefreshCw size={15} />
              Try again
            </button>
          </div>
        )}

        {!loadError && selectedId && !showDocument && (
          <div className="loading-state">
            <Loader2 size={22} className="spin" />
            <span>Opening document…</span>
          </div>
        )}

        {!loadError && showDocument && resume && (
          <>
            <header className="doc-header">
              <button
                className="icon-btn menu-btn"
                onClick={() => setSidebarOpen(true)}
                title="Open menu"
              >
                <Menu size={18} />
              </button>

              <div className="doc-heading">
                <input
                  className="title-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Untitled Resume"
                  spellCheck={false}
                  maxLength={120}
                  aria-label="Document title"
                />
                <div
                  className={`save-status${
                    saveError ? ' error' : dirty || saving ? ' pending' : ''
                  }`}
                >
                  {saving ? (
                    <Loader2 size={12} className="spin" />
                  ) : saveError ? (
                    <AlertCircle size={12} />
                  ) : (
                    <span className={`dot ${dirty ? 'dot-warn' : 'dot-ok'}`} />
                  )}
                  {saving
                    ? 'Saving…'
                    : saveError
                      ? 'Save failed'
                      : dirty
                        ? 'Unsaved changes'
                        : driveConnected
                          ? 'Saved to Google Drive'
                          : 'Saved for this session'}
                </div>
              </div>

              <div className="header-actions">
                <div className="segmented" role="group" aria-label="Layout">
                  {VIEW_MODES.map(({ mode, label, icon: Icon }) => (
                    <button
                      key={mode}
                      className={`seg-btn${viewMode === mode ? ' active' : ''}`}
                      onClick={() => setViewMode(mode)}
                      title={label}
                      aria-pressed={viewMode === mode}
                    >
                      <Icon size={15} />
                    </button>
                  ))}
                </div>
                <button
                  className="icon-btn"
                  onClick={handleDownload}
                  disabled={!resume.pdfUrl}
                  title="Download PDF"
                >
                  <Download size={16} />
                </button>
                <button className="icon-btn" onClick={() => void handleDuplicate()} title="Duplicate">
                  <Copy size={16} />
                </button>
                <button
                  className="icon-btn danger"
                  onClick={() => void handleDelete()}
                  title="Delete document"
                >
                  <Trash2 size={16} />
                </button>
                <button
                  type="button"
                  className={`auto-compile-btn${autoCompile ? ' active' : ''}`}
                  onClick={() => setAutoCompile((value) => !value)}
                  aria-pressed={autoCompile}
                  title="Auto-compile"
                >
                  <Zap size={14} />
                  Auto
                </button>
                <button
                  className="compile-btn"
                  onClick={handleCompileClick}
                  disabled={compiling}
                >
                  {compiling ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <Play size={15} />
                  )}
                  {compiling ? 'Compiling…' : 'Compile'}
                  <kbd>⌘↵</kbd>
                </button>
              </div>
            </header>

            <div className={`workspace mode-${viewMode}`}>
              <section className="editor-pane">
                <header className="pane-head">
                  <div className="pane-title">
                    <Code2 size={14} />
                    main.tex
                  </div>
                  <div className="pane-actions">
                    <span className="file-hint">
                      LaTeX · {driveConnected ? 'saved to Drive' : 'session only'}
                    </span>
                  </div>
                </header>
                <div className="editor-scroll">
                  <Editor
                    key={resume.id}
                    value={doc}
                    onChange={handleDocChange}
                    onSave={handleSave}
                    onCompile={handleCompileClick}
                  />
                </div>
              </section>

              <Preview
                resume={resume}
                compiling={compiling}
                engineReady={engineReady}
                compileError={compileError}
                onCompile={handleCompileClick}
                onDismissError={dismissCompileError}
              />
            </div>
          </>
        )}
      </main>

      <NewResumeModal
        open={modalOpen}
        templates={templates}
        creating={creating}
        error={createError}
        onClose={() => setModalOpen(false)}
        onCreate={(input) => void handleCreate(input)}
      />

      <DriveConnectModal open={driveConsentOpen} onClose={closeDriveConsent} />

      <DisconnectDriveModal
        open={disconnectOpen}
        busy={driveBusy}
        onClose={closeDisconnect}
        onConfirm={() => void confirmDisconnectDrive()}
      />

      <DeleteResumeModal
        open={Boolean(deleteTarget)}
        title={deleteTarget?.title ?? ''}
        busy={deletingResume}
        onClose={closeDeleteModal}
        onConfirm={() => void confirmDeleteResume()}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".tex,.latex,.txt,text/plain"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void handleImportFile(file)
        }}
      />

      {toast && (
        <div className={`toast ${toast.tone}`}>
          {toast.tone === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          {toast.message}
        </div>
      )}

      {loadingResume && showDocument && <div className="top-progress" aria-hidden="true" />}
    </div>
  )
}
