import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DriveConnectModal } from './DriveConnectModal'

describe('DriveConnectModal', () => {
  it('explains what happens to Drive and which access is requested', () => {
    render(<DriveConnectModal open onClose={vi.fn()} />)

    const dialog = screen.getByRole('dialog', { name: 'Connect Google Drive' })
    expect(dialog).toHaveTextContent(/Create a Resume Studio folder/i)
    expect(dialog).toHaveTextContent(/Save your resume source files and compiled PDFs/i)
    expect(dialog).toHaveTextContent(/Copy documents from this browser session/i)
    expect(dialog).toHaveTextContent(/drive\.file/i)
    expect(dialog).toHaveTextContent(/cannot browse, edit, or delete your other Google Drive files/i)
    expect(screen.getByRole('link', { name: /Continue to Google Drive/ })).toHaveAttribute(
      'href',
      '/api/drive/connect',
    )
  })

  it('closes from cancel, the close button, and Escape', () => {
    const onClose = vi.fn()
    const { rerender } = render(<DriveConnectModal open onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.click(screen.getByTitle('Close'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(3)

    rerender(<DriveConnectModal open={false} onClose={onClose} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
