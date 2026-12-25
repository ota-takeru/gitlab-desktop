import { createContext, useContext, useLayoutEffect, useRef, type RefObject } from 'react'
import { ScreenActiveRefContext } from '../stack/context'
import { registerStandalone } from './standalone'
import { matches, type Shortcut } from './shortcuts'
import { useOutsideClick } from './useOutsideClick'

export type KeyHandler = (event: KeyboardEvent) => boolean
export type Scope = RefObject<HTMLElement | null> | null
export type Entry = { depth: number; scope: Scope; handle: KeyHandler }
export const CommandContext = createContext<{depth: number; area: Scope; add: (entry: Entry) => () => void} | null>(null)

export function useRegistration(scope: Scope, run: KeyHandler, enabled = true) {
  const parent = useContext(CommandContext)
  const active = useContext(ScreenActiveRefContext)
  const latest = useRef(run)
  useLayoutEffect(() => { latest.current = run })
  useLayoutEffect(() => {
    if (!enabled) return
    const entry: Entry = { depth: (parent?.depth ?? 0) + 1, scope, handle: event => active?.current !== false && latest.current(event) }
    return parent ? parent.add(entry) : registerStandalone(entry)
  }, [active, enabled, parent, scope])
}

type Command = { id: Shortcut; when?: boolean; run: (event: KeyboardEvent) => boolean | void }
export function useCommands(scope: Scope, commands: Command[]) {
  useRegistration(scope, event => {
    const command = commands.find(item => item.when !== false && matches(item.id, event))
    return command !== undefined && command.run(event) !== false
  })
}

/**
 * A click in the app outside `scope` calls `onClick`, and still does what it was made for. `except` is a selector of
 * elements whose clicks leave the edit alone, such as those that move it themselves.
 */
export function useClickElsewhere(scope: Scope, onClick: () => void, { when = true, except }: { when?: boolean; except?: string } = {}) {
  const area = useContext(CommandContext)?.area ?? null
  const active = useContext(ScreenActiveRefContext)
  useOutsideClick(scope, area, () => { if (active?.current !== false) onClick() }, when, except)
}

/** Esc, and with `outsideClick` a click in the app outside `scope`, call `onDismiss`. */
export function useDismiss(onDismiss: () => void, { when = true, scope = null, outsideClick = false }: { when?: boolean; scope?: Scope; outsideClick?: boolean } = {}) {
  useClickElsewhere(scope, onDismiss, { when: when && outsideClick })
  useRegistration(scope, event => {
    if (event.key !== 'Escape') return false
    onDismiss()
    return true
  }, when)
}
