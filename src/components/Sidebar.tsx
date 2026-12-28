import {
  AlertTriangle,
  Download,
  FileText,
  HardDrive,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unplug,
  Upload,
  X,
} from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import type { DriveStatus, Health, ResumeSummary } from '../types'
import { timeAgo } from '../utils'

interface SidebarProps {
  resumes: ResumeSummary[]
  selectedId: string | null
  query: string
  onQueryChange: (value: string) => void
  onSelect: (id: string) => void
  onNew: () => void
  onImport: () => void
  onDeleteResume?: (resume: ResumeSummary) => void
  onDownloadResume?: (resume: ResumeSummary) => void
  health: Health | null
  checkingHealth: boolean
  onRecheck: () => void
  open: boolean
  onClose: () => void
  drive?: DriveStatus | null
  driveBusy?: boolean
  onConnectDrive?: () => void
  onDisconnectDrive?: () => void
}

function CompileDot({ resume }: { resume: ResumeSummary }) {
  if (!resume.compiledAt) {
    return <span className="dot dot-idle" title="Never compiled" />
  }
  if (resume.lastCompileOk === false) {
    return <span className="dot dot-error" title="Last compile failed" />
  }
  return <span className="dot dot-ok" title="Compiled successfully" />
}

export const Sidebar = memo(function Sidebar({
  resumes,
  selectedId,
  query,
  onQueryChange,
  onSelect,
  onNew,
  onImport,
  onDeleteResume,
  onDownloadResume,
  health,
  checkingHealth,
  onRecheck,
  open,
  onClose,
  drive,
  driveBusy = false,
  onConnectDrive,
  onDisconnectDrive,
}: SidebarProps) {
  const [menuId, setMenuId] = useState<string | null>(null)
  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? resumes.filter((r) => r.title.toLowerCase().includes(needle))
    : resumes

  useEffect(() => {
    if (!menuId) return
    const onPointerDown = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('.doc-actions')) return
      setMenuId(null)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuId(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuId])

  useEffect(() => {
    setMenuId(null)
  }, [query])

  return (
    <>
      <div
        className={`sidebar-backdrop${open ? ' visible' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">
            <FileText size={18} />
          </div>
          <div className="brand-text">
            <span className="brand-title">Resume Studio</span>
            <span className="brand-sub">LaTeX workspace</span>
          </div>
          <button className="icon-btn sidebar-close" onClick={onClose} title="Close menu">
            <X size={16} />
          </button>
        </div>

        <button className="new-btn" onClick={onNew}>
          <Plus size={16} />
          New document
        </button>

        <button className="import-btn" onClick={onImport}>
          <Upload size={14} />
          Import .tex file
        </button>

        <div className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search documents"
            spellCheck={false}
          />
          {query && (
            <button
              className="search-clear"
              onClick={() => onQueryChange('')}
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="sidebar-section-label">
          <span>Documents</span>
          <span className="count">{resumes.length}</span>
        </div>

        <nav className="doc-list">
          {filtered.length === 0 && (
            <p className="empty-list">
              {resumes.length === 0
                ? 'No documents yet. Create your first resume.'
                : 'No matches for your search.'}
            </p>
          )}
          {filtered.map((resume) => (
            <div
              key={resume.id}
              className={`doc-item${resume.id === selectedId ? ' active' : ''}`}
            >
              <button
                className="doc-main"
                onClick={() => {
                  setMenuId(null)
                  onSelect(resume.id)
                  onClose()
                }}
                title={resume.title}
              >
                <span className="doc-icon">
                  <FileText size={15} />
                </span>
                <span className="doc-info">
                  <span className="doc-title">{resume.title}</span>
                  <span className="doc-meta">Edited {timeAgo(resume.updatedAt)}</span>
                </span>
                <CompileDot resume={resume} />
              </button>
              {(onDeleteResume || onDownloadResume) && (
                <div className={`doc-actions${menuId === resume.id ? ' open' : ''}`}>
                  <button
                    className="doc-more"
                    onClick={(event) => {
                      event.stopPropagation()
                      setMenuId((current) => (current === resume.id ? null : resume.id))
                    }}
                    title="More actions"
                    aria-label="More actions"
                    aria-haspopup="menu"
                    aria-expanded={menuId === resume.id}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                  {menuId === resume.id && (
                    <div className="doc-menu" role="menu">
                      <button
                        className="doc-menu-item"
                        role="menuitem"
                        disabled={!resume.compiledAt}
                        onClick={() => {
                          setMenuId(null)
                          onDownloadResume?.(resume)
                        }}
                      >
                        <Download size={14} />
                        Download PDF
                      </button>
                      <button
                        className="doc-menu-item danger"
                        role="menuitem"
                        onClick={() => {
                          setMenuId(null)
                          onDeleteResume?.(resume)
                        }}
                      >
                        <Trash2 size={14} />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          {health === null && (
            <div className="engine-chip">
              <Loader2 size={14} className="spin" />
              <span>Checking LaTeX…</span>
            </div>
          )}

          {health?.available && (
            <div className="engine-chip ok">
              <span className="dot dot-ok" />
              <span>
                {health.engine} <span className="engine-note">server</span>
              </span>
            </div>
          )}

          {health && !health.available && (
            <div className="engine-warning">
              <div className="engine-warning-title">
                <AlertTriangle size={14} />
                LaTeX not found
              </div>
              <p>{health.message}</p>
              <button className="ghost-btn" onClick={onRecheck} disabled={checkingHealth}>
                {checkingHealth ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <RefreshCw size={13} />
                )}
                Recheck
              </button>
            </div>
          )}

          {drive?.available && (
            drive.connected ? (
              <div className="drive-chip connected">
                <span className="drive-icon">
                  <HardDrive size={15} />
                </span>
                <span className="drive-info">
                  <span className="drive-title">Google Drive</span>
                  <span className="drive-sub">
                    {drive.folderName ?? 'Resume Studio'} · synced
                  </span>
                </span>
                {onDisconnectDrive && (
                  <button
                    className="icon-btn drive-action"
                    onClick={onDisconnectDrive}
                    disabled={driveBusy}
                    title="Disconnect Google Drive"
                    aria-label="Disconnect Google Drive"
                  >
                    {driveBusy ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <Unplug size={14} />
                    )}
                  </button>
                )}
              </div>
            ) : (
              <a
                className="drive-chip connect"
                href="/api/drive/connect"
                onClick={(event) => {
                  if (!onConnectDrive) return
                  event.preventDefault()
                  onConnectDrive()
                }}
              >
                <span className="drive-icon">
                  <HardDrive size={15} />
                </span>
                <span className="drive-info">
                  <span className="drive-title">Connect Google Drive</span>
                  <span className="drive-sub">Required to save across sessions</span>
                </span>
              </a>
            )
          )}

          <p className="footer-hint">
            {drive?.connected
              ? 'Saving to your Google Drive'
              : drive?.available
                ? 'In-session only — connect Google Drive to save permanently'
                : 'In-session LaTeX → PDF only — Google Drive is not configured'}
          </p>
        </div>
      </aside>
    </>
  )
})
