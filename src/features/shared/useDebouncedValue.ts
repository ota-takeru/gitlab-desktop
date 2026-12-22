import { useEffect, useState } from 'react'

/** How long typing has to pause before a search goes to GitLab. */
export const TYPING_PAUSE_MS = 350

/** `value` once it has stayed the same for `delayMs`; the first render gets it at once. */
export function useDebouncedValue<T>(value: T, delayMs = TYPING_PAUSE_MS): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebounced(value), delayMs)
    return () => globalThis.clearTimeout(timer)
  }, [delayMs, value])
  return debounced
}
