import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { FeedbackProvider } from './Feedback'
import { useNotify } from './feedbackContext'

it('shows an error notification with the danger tone and the error icon', () => {
  function ErrorTrigger() {
    const notify = useNotify()
    return <button onClick={() => notify({ message: '接続に失敗しました', severity: 'error' })} type="button">notify</button>
  }
  render(<FeedbackProvider><ErrorTrigger /></FeedbackProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'notify' }))
  const toast = screen.getByRole('dialog', { description: '接続に失敗しました' })
  expect(toast).toHaveAttribute('data-tone', 'danger')
  expect(toast).toContainElement(screen.getByTestId('ErrorOutlineIcon'))
})

function Trigger({ celebrate }: { celebrate?: boolean }) {
  const notify = useNotify()
  return <button onClick={() => notify({ celebrate, message: '!42 を承認しました', severity: 'success' })} type="button">notify</button>
}

// Base UI's Toast makes each toast a non-modal dialog inside the "通知" region, which announces it, in place of
// MUI's role="alert"; the test finds the toast in that region by its message.
it('fills a milestone notice and pops its mark in, and keeps an ordinary one outlined', () => {
  const { unmount } = render(<FeedbackProvider><Trigger celebrate /></FeedbackProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'notify' }))
  const toast = screen.getByRole('dialog', { description: '!42 を承認しました' })
  expect(screen.getByRole('region', { name: '通知' })).toContainElement(toast)
  expect(toast).toHaveAttribute('data-variant', 'solid')
  expect(toast.querySelector('[data-testid="CheckCircleRoundedIcon"]')).toBeInTheDocument()
  unmount()

  render(<FeedbackProvider><Trigger /></FeedbackProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'notify' }))
  expect(screen.getByRole('dialog', { description: '!42 を承認しました' })).toHaveAttribute('data-variant', 'outline')
})

it('keeps a persistent notice with a close button beside its action, and tells closing from taking the action', () => {
  vi.useFakeTimers()
  try {
    const onAction = vi.fn()
    const onDismiss = vi.fn()
    function Ask() {
      const notify = useNotify()
      return <button onClick={() => notify({ actionLabel: '設定', message: '設定しますか', onAction, onDismiss, persistent: true })} type="button">ask</button>
    }
    render(<FeedbackProvider><Ask /></FeedbackProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'ask' }))
    act(() => { vi.advanceTimersByTime(60_000) })
    fireEvent.click(screen.getByRole('button', { name: '設定' }))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onDismiss).not.toHaveBeenCalled()

    act(() => { vi.advanceTimersByTime(1_000) })
    fireEvent.click(screen.getByRole('button', { name: 'ask' }))
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})
