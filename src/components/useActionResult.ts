import { useState } from 'react'
import { useAction, type Action } from './useAction'

/** Keep only a completed action's display result, never its request or credentials. */
export function useActionResult<T>() {
  const action = useAction()
  const [result, setResult] = useState<T>()
  const run = (work: Action<T>) => action.run({
    ...work,
    done: value => {
      setResult(() => value)
      work.done?.(value)
    },
  })
  return { ...action, run, result, clear: () => setResult(undefined) }
}
