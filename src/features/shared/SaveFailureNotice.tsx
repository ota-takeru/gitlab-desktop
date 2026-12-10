import { useEffect } from 'react'

import { useNotify } from '../../components/feedbackContext'
import { translate } from '../../i18n/i18n'
import { onSaveFailure } from '../../lib/saveFailures'

/** How long, at most, one notice stands for the saves that fail after it, in milliseconds. */
const NOTICE_INTERVAL = 60_000

/** Tells the user, at most once a minute, that fetched data could not be saved locally. */
export function SaveFailureNotice(): null {
  const notify = useNotify()
  useEffect(() => {
    let lastShown = -Infinity
    return onSaveFailure(() => {
      const now = Date.now()
      if (now - lastShown < NOTICE_INTERVAL) return
      lastShown = now
      notify({ message: translate('common.storage.saveFailed'), severity: 'warning' })
    })
  }, [notify])
  return null
}
