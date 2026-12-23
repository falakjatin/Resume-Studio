import { useEffect } from 'react'
import {
  ExternalLink,
  FileText,
  FolderPlus,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'

interface DriveConnectModalProps {
  open: boolean
  onClose: () => void
}

export function DriveConnectModal({ open, onClose }: DriveConnectModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="modal drive-consent"
        role="dialog"
        aria-modal="true"
        aria-label="Connect Google Drive"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>Connect Google Drive</h2>
            <p>Review what Resume Studio will do with your Drive before continuing.</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close">
            <X size={17} />
          </button>
        </div>

        <section className="consent-section">
          <h3>
            <FolderPlus size={15} />
            What Resume Studio will do
          </h3>
          <ul className="consent-list">
            <li>
              <HardDrive size={14} />
              <span>
                Create a <strong>Resume Studio</strong> folder in your Google Drive.
              </span>
            </li>
            <li>
              <FileText size={14} />
              <span>
                Save your resume source files and compiled PDFs in that folder. Creating,
                editing, duplicating, or deleting a document here also changes the matching
                files in the folder.
              </span>
            </li>
            <li>
              <RefreshCw size={14} />
              <span>
                Copy documents from this browser session into Drive when you connect. If
                you disconnect, Drive documents are copied back into the current session.
              </span>
            </li>
            <li>
              <ShieldCheck size={14} />
              <span>
                Keep Google access tokens on this server so they can sync on your behalf.
                Disconnecting revokes the token.
              </span>
            </li>
          </ul>
        </section>

        <section className="consent-section">
          <h3>
            <ShieldCheck size={15} />
            Access we are requesting
          </h3>
          <ul className="consent-list">
            <li>
              <ShieldCheck size={14} />
              <span>
                <strong>Google Drive file access (drive.file).</strong> Resume Studio can
                only create and manage files it creates, or files you explicitly open with
                it. It cannot browse, edit, or delete your other Google Drive files.
              </span>
            </li>
          </ul>
        </section>

        <p className="consent-note">
          You will be sent to Google to sign in and approve this access. You can disconnect
          Google Drive from the sidebar at any time.
        </p>

        <div className="modal-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>
            Cancel
          </button>
          <a className="primary-btn" href="/api/drive/connect">
            <ExternalLink size={15} />
            Continue to Google Drive
          </a>
        </div>
      </div>
    </div>
  )
}
