import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { formatLocation, parseLocation, type Location } from './location'

export const currentHash = () => window.location.hash
export const queryParams = () => new URLSearchParams(window.location.search)
export const queryFlag = (name: string) => queryParams().has(name)
export const reloadApp = () => window.location.reload()
export const openSettings = () => navigate({ place: { kind: 'settings' } })

type Focus = { kind: 'search' | 'heading' } | { kind: 'row'; id: string }
let intent: { hash: string; focus: Focus } | undefined
const listeners = new Set<() => void>()
function notify() {
  for (const listener of listeners) listener()
}

let sideTimer: number | undefined
function cancelSideButton() {
  window.clearTimeout(sideTimer)
  sideTimer = undefined
}
function sideButton(event: MouseEvent) {
  if (event.button !== 3 && event.button !== 4) return
  event.preventDefault()
  cancelSideButton()
  sideTimer = window.setTimeout(() => event.button === 3 ? window.history.back() : window.history.forward(), 50)
}
function follow() {
  cancelSideButton()
  if (intent?.hash !== currentHash()) intent = undefined
  notify()
}
export function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener('popstate', follow)
    window.addEventListener('hashchange', follow)
    window.addEventListener('mouseup', sideButton)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      cancelSideButton()
      window.removeEventListener('popstate', follow)
      window.removeEventListener('hashchange', follow)
      window.removeEventListener('mouseup', sideButton)
      intent = undefined
    }
  }
}

export function usePendingHash(select?: (hash: string) => string) {
  return useSyncExternalStore(subscribe, select ? () => select(currentHash()) : currentHash)
}

export function useCommittedHash() {
  const [committed, commit] = useState(() => ({ hash: currentHash(), recentMrId: null as string | null }))
  useEffect(() => {
    const update = () => {
      const hash = currentHash()
      startTransition(() => commit(previous => {
        if (hash === previous.hash) return previous
        const { mr } = parseLocation(previous.hash)
        return { hash, recentMrId: mr ? mr.projectId + '-' + mr.iid : previous.recentMrId }
      }))
    }
    const unsubscribe = subscribe(update)
    update()
    return unsubscribe
  }, [])
  return committed
}

export function takeFocus(hash: string, kind?: Focus['kind']) {
  if (kind && intent?.focus.kind !== kind) return
  if (hash !== currentHash() || intent?.hash !== hash) return
  const { focus } = intent
  intent = undefined
  return focus
}

export function mrPlace(key: string) { return `mr:${key}` as const }

export function useIsSelected(key: 'mergeRequests' | 'projects' | 'settings' | ReturnType<typeof mrPlace>) {
  return useSyncExternalStore(subscribe, () => {
    const { place, mr } = parseLocation(currentHash())
    if (mr) return key === mrPlace(mr.projectId + ':' + mr.iid)
    if (place.kind === 'user') return false
    return key === (place.kind === 'mrList' ? 'mergeRequests' : place.kind === 'settings' ? 'settings' : 'projects')
  })
}

interface MrHistoryState { list: string; depth: number }

function readMrHistoryState(value: unknown): MrHistoryState | null {
  if (!value || typeof value !== 'object') return null
  const { depth, list } = value as Partial<MrHistoryState>
  return typeof list === 'string' && typeof depth === 'number' && Number.isSafeInteger(depth) && depth > 0 ? { depth, list } : null
}


export function navigate(next: Location, options: { replace?: boolean; focus?: Focus } = {}) {
  const hash = formatLocation(next)
  intent = options.focus ? { hash, focus: options.focus } : undefined
  if (hash === currentHash()) return false
  const previous = readMrHistoryState(window.history.state)
  const list = formatLocation({ place: next.place })
  let state: MrHistoryState | null = null
  if (next.mr && previous?.list === list) state = { list, depth: previous.depth + (options.replace ? 0 : 1) }
  else if (next.mr && !options.replace && list === currentHash()) state = { list, depth: 1 }
  if (options.replace) window.history.replaceState(state, '', hash)
  else window.history.pushState(state, '', hash)
  notify()
  return true
}

// Not in TypeScript's DOM library yet. The WebView has it; without it, both directions stay available.
type WindowNavigation = EventTarget & { readonly canGoBack: boolean; readonly canGoForward: boolean }
const windowNavigation = () => (window as { navigation?: WindowNavigation }).navigation

function subscribeToEntries(listener: () => void) {
  const entries = windowNavigation()
  entries?.addEventListener('currententrychange', listener)
  return () => entries?.removeEventListener('currententrychange', listener)
}

/** Whether the history has an entry to go to in each direction. */
export function useHistoryReach() {
  return {
    back: useSyncExternalStore(subscribeToEntries, () => windowNavigation()?.canGoBack ?? true),
    forward: useSyncExternalStore(subscribeToEntries, () => windowNavigation()?.canGoForward ?? true),
  }
}

/** One history entry, as the mouse side buttons and Alt with an arrow key move. `back` returns from an MR to its list. */
export const stepHistory = (direction: 'back' | 'forward') => window.history[direction]()

export function back(focus?: Focus) {
  const current = parseLocation(currentHash())
  if (!current.mr) { window.history.back(); return }
  const list = { place: current.place }
  const hash = formatLocation(list)
  const previous = readMrHistoryState(window.history.state)
  if (previous?.list === hash) {
    intent = focus ? { hash, focus } : undefined
    window.history.go(-previous.depth)
  } else navigate(list, { focus })
}

function entryView<T>(): T | null {
  const state: unknown = window.history.state
  return state && typeof state === 'object' ? (state as { view?: T }).view ?? null : null
}

function writeEntryView(view: object, step: boolean) {
  if (!step) {
    window.history.replaceState({ ...window.history.state as object | null, view }, '', currentHash())
    return
  }
  // Returning to the list steps over this entry too.
  const list = readMrHistoryState(window.history.state)
  window.history.pushState({ ...(list && { ...list, depth: list.depth + 1 }), view }, '', currentHash())
}

/**
 * What the reader chose inside a screen without leaving its address, such as the file of a diff. Each choice is a
 * history entry of its own, so Back shows the one before and only then leaves the screen. `view` is kept in the
 * entry, so it has to be plain data.
 */
export function useEntryView<T extends object>({ active = true, here, isStep, restore, view }: {
  /** Whether the part of the screen that shows the view is on screen. */
  active?: boolean
  /** Whether an address is this screen's: the address moves on before the screen does. */
  here: (location: Location) => boolean
  /** Whether going from one view to the other is a step to go back over, and not only more known about the same one. */
  isStep: (before: T, now: T) => boolean
  restore: (view: T) => void
  view: T
}) {
  const key = JSON.stringify(view)
  const recorded = useRef<T | null>(null)
  const isHere = () => here(parseLocation(currentHash()))
  const record = useEffectEvent(() => {
    const before = recorded.current
    recorded.current = view
    if (!isHere()) return
    const entry = entryView<T>()
    if (!before) {
      // Arriving: an entry visited before shows what it showed then, and a new one takes what the screen shows.
      if (!entry) writeEntryView(view, false)
      else if (JSON.stringify(entry) !== key) restore(entry)
      return
    }
    if (entry && JSON.stringify(entry) === key) return
    const from = entry ?? before
    const step = isStep(from, view)
    if (step && !entry) writeEntryView(from, false)
    writeEntryView(view, step)
  })
  useLayoutEffect(() => { if (active) record() }, [active, key])
  useLayoutEffect(() => {
    if (active) return () => { recorded.current = null }
  }, [active])
  const arrive = useEffectEvent(() => {
    const entry = isHere() ? entryView<T>() : null
    if (entry && JSON.stringify(entry) !== key) restore(entry)
  })
  useEffect(() => {
    const listener = () => arrive()
    window.addEventListener('popstate', listener)
    return () => window.removeEventListener('popstate', listener)
  }, [])
}
