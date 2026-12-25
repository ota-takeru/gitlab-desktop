import { dispatch as offer } from './standalone'
import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { isComposing, isEditableTarget } from '../../lib/eventTargets'
import { CommandContext, useCommands, useDismiss, useRegistration, type Entry, type KeyHandler, type Scope } from './useCommands'
import type { ListNavigation } from './rows'
import { worksEverywhere } from './shortcuts'

type Workspace = {
  openUrl?: () => void
  searchAll?: () => void
  help: () => void
  filter?: () => void
  back?: () => void
  lists: ListNavigation
  detail: boolean
}

function WorkspaceCommands({ workspace: w }: {workspace: Workspace}) {
  useCommands(null, [
    { id: 'openUrl', when: !!w.openUrl, run: () => w.openUrl?.() },
    { id: 'searchAll', when: !!w.searchAll, run: () => w.searchAll?.() },
    { id: 'show', run: w.help },
    { id: 'filter', when: !!w.filter, run: () => w.filter?.() },
    { id: 'nextPrevious', run: event => (w.detail ? w.lists.open : w.lists.step)(event.key === 'j' ? 1 : -1) },
  ])
  useDismiss(() => w.back?.(), { when: !!w.back })
  return null
}

type Props = {children: ReactNode; scope: Scope; workspace?: Workspace; onKey?: KeyHandler}

export function CommandRegistry({ children, scope, workspace, onKey }: Props) {
  const entries = useRef(new Set<Entry>())
  const registry = useMemo(() => ({
    depth: 0,
    area: scope,
    add(entry: Entry) {
      entries.current.add(entry)
      return () => { entries.current.delete(entry) }
    },
  }), [scope])
  useEffect(() => {
    const dispatch = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isComposing(event)) return
      const target = event.target
      if (!worksEverywhere(event)) {
        if (target instanceof Node && target !== document.body && !scope?.current?.contains(target)) return
        if (event.key !== 'Escape' && isEditableTarget(target)) return
      }
      if (!offer(entries.current, event) && onKey?.(event)) event.preventDefault()
    }
    window.addEventListener('keydown', dispatch)
    return () => window.removeEventListener('keydown', dispatch)
  }, [scope, onKey])
  return <CommandContext value={registry}>
    {workspace && <WorkspaceCommands workspace={workspace} />}
    <CommandScope>{children}</CommandScope>
  </CommandContext>
}

export function CommandScope({ children, onKey }: {children: ReactNode; onKey?: KeyHandler}) {
  const parent = useContext(CommandContext)
  useRegistration(null, event => onKey?.(event) ?? false, !!onKey)
  const nested = useMemo(() => parent && { ...parent, depth: parent.depth + 1 }, [parent])
  return <CommandContext value={nested}>{children}</CommandContext>
}
