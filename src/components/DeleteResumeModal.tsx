import { useEffect } from 'react'
import { Loader2, Trash2, X } from 'lucide-react'

interface DeleteResumeModalProps {
  open: boolean
  title: string
  busy: boolean
  onClose: () => void
  onConfirm: () => void
}

export function DeleteResumeModal({
  open,
  title,
  busy,
  onClose,
  onConfirm,
}: DeleteResumeModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!busy) onClose()
      }}
      role="presentation"
    >
      <div
        className="modal delete-confirm"
        role="dialog"
        aria-modal="true"
        aria-label="Delete document"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>Delete document?</h2>
            <p>This action cannot be undone.</p>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            title="Close"
          >
            <X size={17} />
          </button>
        </div>

        <p className="delete-confirm-body">
          Delete <strong>“{title || 'Untitled Resume'}”</strong>? The document and its
          compiled PDF will be permanently removed.
        </p>

        <div className="modal-actions">
          <button
            type="button"
            className="ghost-btn"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="primary-btn danger"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Trash2 size={15} />
            )}
            {busy ? 'Deleting…' : 'Delete document'}
          </button>
        </div>
      </div>
    </div>
  )
}
