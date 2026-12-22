import { createPreference } from '../preferences/store'

/** Whether operations are timed on this device; on until switched off in the settings. */
export const recordTimings = createPreference<boolean>('record-timings', (raw) => raw !== 'false', true, { scope: 'device' })
