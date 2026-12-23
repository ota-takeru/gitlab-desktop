import { useSyncExternalStore } from 'react'

export interface PreferenceScope {
  instanceUrl: string
  userId: string
}

type Options = { scope: 'device'; legacy?: string } | { scope: 'account'; account: PreferenceScope }

const listeners = new Map<string, Set<() => void>>()
// A blocked or full WebView can still remember changes for this session.
const pending = new Map<string, string | null>()

function read(key: string, legacy: string): string | null {
  if (pending.has(key)) return pending.get(key) ?? null
  let value: string | null = null
  try {
    const storage = globalThis.localStorage
    if (!storage) return null
    value = storage.getItem(key)
    if (value !== null) return value
    value = storage.getItem(legacy)
    if (value !== null) {
      storage.setItem(key, value)
      storage.removeItem(legacy)
    }
  } catch {
    // A failed migration leaves the original intact.
  }
  return value
}

function write(key: string, legacy: string, value: string | null) {
  pending.set(key, value)
  try {
    const storage = globalThis.localStorage
    if (storage) {
      if (value === null) storage.removeItem(key)
      else storage.setItem(key, value)
      storage.removeItem(legacy)
      pending.delete(key)
    }
  } catch {
    // Preferences are optional.
  }
  listeners.get(key)?.forEach(notify => notify())
}

export function createPreference<T>(name: string, schema: (raw: string) => T | undefined, defaultValue: T, options: Options) {
  const key = options.scope === 'device' ? 'gitlab-desktop:device:' + name : scopedKey(options.account, name)
  const legacy = options.scope === 'device' ? options.legacy ?? 'gitlab-desktop:' + name : legacyAccountKey(key)
  let previous: string | null = null
  let snapshot = defaultValue
  function get(): T {
    const raw = read(key, legacy)
    if (raw !== previous) {
      previous = raw
      try {
        snapshot = raw === null ? defaultValue : schema(raw) ?? defaultValue
      } catch {
        snapshot = defaultValue
      }
    }
    return snapshot
  }
  function set(value: T) {
    write(key, legacy, typeof value === 'object' ? JSON.stringify(value) : String(value))
  }
  function subscribe(notify: () => void) {
    const callbacks = listeners.get(key) ?? new Set<() => void>()
    listeners.set(key, callbacks)
    callbacks.add(notify)
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) notify()
    }
    globalThis.addEventListener('storage', onStorage)
    return () => {
      globalThis.removeEventListener('storage', onStorage)
      callbacks.delete(notify)
      if (!callbacks.size) listeners.delete(key)
    }
  }
  return { key, get, set, subscribe, clear: () => write(key, legacy, null) }
}

export function usePreference<T>(pref: ReturnType<typeof createPreference<T>>) {
  return [useSyncExternalStore(pref.subscribe, pref.get), pref.set] as const
}

const ACCOUNT_PREFIX = 'gitlab-desktop:account:'
const LEGACY_ACCOUNT_PREFIX = 'gitlab-desktop:preferences:'

function legacyAccountKey(key: string) {
  return key.replace(ACCOUNT_PREFIX, LEGACY_ACCOUNT_PREFIX)
}

// Account records have their own validators and change notifications.
export const accountStorage = {
  getItem: (key: string) => read(key, legacyAccountKey(key)),
  setItem: (key: string, text: string) => write(key, legacyAccountKey(key), text),
  removeItem: (key: string) => write(key, legacyAccountKey(key), null),
}

/**
 * Removes the entries of every account but this one, under their earlier names too. As only the account
 * used last has entries, the result tells whether that was this one: it has some, and no other account had.
 */
export function keepOnlyAccount(scope: PreferenceScope): boolean {
  let names = [...pending.keys()]
  try {
    names = names.concat(Object.keys(globalThis.localStorage))
  } catch {
    // Without storage, only this run's changes are there.
  }
  const entries = names.map(name => name.replace(LEGACY_ACCOUNT_PREFIX, ACCOUNT_PREFIX)).filter(name => name.startsWith(ACCOUNT_PREFIX))
  const others = entries.filter(name => !name.startsWith(scopedKey(scope, '')))
  others.forEach(accountStorage.removeItem)
  return entries.length > 0 && !others.length
}

export function scopedKey(scope: PreferenceScope, name: string): string {
  const normalizedUrl = normalizeInstanceUrl(scope.instanceUrl)
  return `${ACCOUNT_PREFIX}${encodeURIComponent(normalizedUrl)}:${encodeURIComponent(scope.userId)}:${name}`
}

function normalizeInstanceUrl(value: string): string {
  const trimmed = value.trim()
  try {
    const parsed = new URL(trimmed)
    const pathname = parsed.pathname.replace(/\/+$/u, '') || '/'
    // URL normalizes the case-insensitive scheme and host while preserving the
    // case-sensitive Self-Managed base path (for example /GitLab).
    return `${parsed.origin}${pathname}`
  } catch {
    return trimmed.replace(/\/+$/u, '')
  }
}
