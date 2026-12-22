import { useEffect } from 'react'

import { getRuntimeInfo, isTauri } from '../../lib/runtime'
import { noteAppVersion, startTimings } from '../../lib/timings/recorder'
import { usePreference } from '../preferences/store'
import { followNavigation } from './followNavigation'
import { recordTimings } from './timingPreference'

/** Records how long operations take while the setting is on. Draws nothing. */
export function TimingRecorder() {
  const [enabled] = usePreference(recordTimings)
  useEffect(() => {
    if (!enabled || !isTauri()) return
    const stop = startTimings('')
    const unfollow = followNavigation()
    getRuntimeInfo().then((info) => noteAppVersion(info.appVersion)).catch(() => undefined)
    return () => { unfollow(); stop() }
  }, [enabled])
  return null
}
