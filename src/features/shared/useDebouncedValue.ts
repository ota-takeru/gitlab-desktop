import { useEffect, useState } from 'react'

/** How long typing has to pause before a search goes to GitLab. */
export const TYPING_PAUSE_MS = 350

/** `value` once it has stayed the same for `TYPING_PAUSE_MS`; the first render gets it at once. */
export function useDebouncedValue<T>(value: T): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebounced(value), TYPING_PAUSE_MS)
    return () => globalThis.clearTimeout(timer)
  }, [value])
  return debounced
}
