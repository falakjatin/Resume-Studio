import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DeleteResumeModal } from './DeleteResumeModal'

describe('DeleteResumeModal', () => {
  it('asks for confirmation and names the document', () => {
    render(
      <DeleteResumeModal
        open
        title="My Resume"
        busy={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Delete document' })
    expect(dialog).toHaveTextContent('My Resume')
    expect(dialog).toHaveTextContent(/cannot be undone/i)
    expect(screen.getByRole('button', { name: 'Delete document' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('calls handlers and disables closing while busy', () => {
    const onClose = vi.fn()
    const onConfirm = vi.fn()
    const { rerender } = render(
      <DeleteResumeModal
        open
        title="My Resume"
        busy={false}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete document' }))
    expect(onConfirm).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)

    rerender(
      <DeleteResumeModal
        open
        title="My Resume"
        busy
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )
    expect(screen.getByRole('button', { name: /Deleting/ })).toBeDisabled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
