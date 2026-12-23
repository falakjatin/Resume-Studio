import { useEffect } from 'react'
import {
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldOff,
  Unplug,
  X,
} from 'lucide-react'

interface DisconnectDriveModalProps {
  open: boolean
  busy: boolean
  onClose: () => void
  onConfirm: () => void
}

export function DisconnectDriveModal({
  open,
  busy,
  onClose,
  onConfirm,
}: DisconnectDriveModalProps) {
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
        className="modal drive-consent"
        role="dialog"
        aria-modal="true"
        aria-label="Disconnect Google Drive"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>Disconnect Google Drive?</h2>
            <p>Review what happens before disconnecting.</p>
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

        <section className="consent-section">
          <ul className="consent-list">
            <li>
              <HardDrive size={14} />
              <span>
                Your resume files and PDFs <strong>stay in your Google Drive</strong>.
              </span>
            </li>
            <li>
              <RefreshCw size={14} />
              <span>
                Drive documents are copied into this session so you can keep working. New
                edits will stay in this session only until you reconnect.
              </span>
            </li>
            <li>
              <ShieldOff size={14} />
              <span>
                Resume Studio&apos;s Google access token is revoked on this server. You can
                reconnect Google Drive at any time.
              </span>
            </li>
          </ul>
        </section>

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
              <Unplug size={15} />
            )}
            {busy ? 'Disconnecting…' : 'Disconnect Google Drive'}
          </button>
        </div>
      </div>
    </div>
  )
}
