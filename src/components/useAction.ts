import { useId, useRef, useState } from 'react'
import { useAutoUpdateSafety } from './autoUpdateSafetyContext'

export interface Action<T> {
  id: string
  run: () => Promise<T>
  confirm?: () => Promise<boolean>
  succeeded?: (result: T) => boolean
  applyToCache?: (result: T) => void
  invalidates?: () => void | Promise<void>
  done?: (result: T) => void
}

/** The resource lock can also belong to a durable mutation shared across screens. */
export async function executeAction<T>(action: Action<T>, finish?: () => void) {
  try {
    if (action.confirm && !await action.confirm()) return
    const result = await action.run()
    if (action.succeeded && !action.succeeded(result)) return result
    action.applyToCache?.(result)
    if (action.invalidates) await action.invalidates()
    action.done?.(result)
    return result
  } finally {
    finish?.()
  }
}

export function useInputSafety(key: string) {
  return useAutoUpdateSafety(key).setUnsafe
}

/** An operation may remain unresolved after its initiating screen is gone. */
export function useWriteSafety(key: string) {
  return useAutoUpdateSafety(key, { persistOnUnmount: true }).setUnsafe
}

export function useAction() {
  const instance = useId()
  const setUnsafe = useWriteSafety(`action:${instance}`)
  const locked = useRef(false)
  const [active, setActive] = useState<string | null>(null)
  const run = async <T>(work: Action<T> | (() => Promise<T>)): Promise<T | undefined> => {
    if (locked.current) return
    const action = typeof work === 'function' ? { id: 'run', run: work } : work
    locked.current = true
    setUnsafe(true)
    setActive(action.id)
    return executeAction(action, () => {
      locked.current = false
      setUnsafe(false)
      setActive(null)
    })
  }
  const isBusy = () => locked.current
  return { active, busy: active !== null, isBusy, run }
}
