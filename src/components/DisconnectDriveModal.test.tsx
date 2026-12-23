import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DisconnectDriveModal } from './DisconnectDriveModal'

describe('DisconnectDriveModal', () => {
  it('explains what happens before disconnecting', () => {
    render(
      <DisconnectDriveModal open busy={false} onClose={vi.fn()} onConfirm={vi.fn()} />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Disconnect Google Drive' })
    expect(dialog).toHaveTextContent(/stay in your Google Drive/i)
    expect(dialog).toHaveTextContent(/copied into this session/i)
    expect(dialog).toHaveTextContent(/access token is revoked/i)
    expect(
      screen.getByRole('button', { name: 'Disconnect Google Drive' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('calls handlers and disables closing while busy', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    const { rerender } = render(
      <DisconnectDriveModal open busy={false} onClose={onClose} onConfirm={onConfirm} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect Google Drive' }))
    expect(onConfirm).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)

    rerender(
      <DisconnectDriveModal open busy onClose={onClose} onConfirm={onConfirm} />,
    )
    expect(screen.getByRole('button', { name: /Disconnecting/ })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
