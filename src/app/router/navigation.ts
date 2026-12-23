import { startTransition, useEffect, useState, useSyncExternalStore } from 'react'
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

/** The view the current history entry was made for, when a view opened in place of part of a screen made it. */
function entryView(): string | null {
  const state: unknown = window.history.state
  const view = state && typeof state === 'object' ? (state as { view?: unknown }).view : null
  return typeof view === 'string' ? view : null
}

let openedViews = 0
function newViewId() {
  openedViews += 1
  return `${Date.now()}-${openedViews}`
}

/**
 * What a view opened in place of part of a screen shows, such as line history over a diff. It has a history entry of
 * its own at the screen's address, so Back closes it before it leaves the screen, and Forward opens it again.
 */
export function useViewEntry<T>() {
  const [view, setView] = useState<{ id: string; open: boolean; value: T } | null>(null)
  const id = view?.id
  useEffect(() => {
    if (id === undefined) return
    const hash = currentHash()
    const arrive = () => {
      // Another screen's entry says nothing about this view, which is still there on return.
      if (currentHash() !== hash) return
      const open = entryView() === id
      setView((current) => current && current.open !== open ? { ...current, open } : current)
    }
    window.addEventListener('popstate', arrive)
    return () => window.removeEventListener('popstate', arrive)
  }, [id])
  return {
    shown: view?.open ? view.value : null,
    open: (value: T) => {
      const id = newViewId()
      // Returning to the list steps over this entry too.
      const list = readMrHistoryState(window.history.state)
      window.history.pushState({ ...(list && { ...list, depth: list.depth + 1 }), view: id }, '', currentHash())
      setView({ id, open: true, value })
    },
    /** Shows something else in the open view. */
    change: (value: T) => setView((current) => current && { ...current, value }),
    close: () => {
      if (!view?.open) return
      setView({ ...view, open: false })
      if (entryView() === view.id) window.history.back()
    },
  }
}
