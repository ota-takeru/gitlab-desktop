import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { FeedbackContext, type Feedback } from '../../components/feedbackContext'
import { reportSaveFailure } from '../../lib/saveFailures'
import { SaveFailureNotice } from './SaveFailureNotice'

describe('SaveFailureNotice', () => {
  afterEach(() => vi.useRealTimers())

  it('tells the user at most once a minute that fetched data was not saved', () => {
    vi.useFakeTimers()
    const notify = vi.fn()
    const feedback: Feedback = { choose: vi.fn(), confirm: vi.fn(), notify }
    const { unmount } = render(<FeedbackContext.Provider value={feedback}><SaveFailureNotice /></FeedbackContext.Provider>)
    reportSaveFailure()
    reportSaveFailure()
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning' }))
    vi.advanceTimersByTime(60_000)
    reportSaveFailure()
    expect(notify).toHaveBeenCalledTimes(2)
    unmount()
    reportSaveFailure()
    expect(notify).toHaveBeenCalledTimes(2)
  })
})
