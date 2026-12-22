import { isComposing, isEditableTarget } from '../../lib/eventTargets'
import { worksEverywhere } from './shortcuts'
import type { Entry } from './useCommands'

export function dispatch(entries: Set<Entry>, event: KeyboardEvent) {
  if (event.defaultPrevented || isComposing(event)) return false
  const target = event.target
  if (event.key !== 'Escape' && isEditableTarget(target) && !worksEverywhere(event)) return false
  const ordered = [...entries].reverse().sort((a, b) => Number(!!b.scope) - Number(!!a.scope) || b.depth - a.depth)
  for (const entry of ordered) {
    if (entry.scope && !(target instanceof Node && entry.scope.current?.contains(target))) continue
    if (entry.handle(event)) { event.preventDefault(); return true }
  }
  return false
}

// The catalog and isolated editors can run without a workspace.
const standalone = new Set<Entry>()
const handle = (event: KeyboardEvent) => dispatch(standalone, event)

export function registerStandalone(entry: Entry) {
  if (!standalone.size) window.addEventListener('keydown', handle)
  standalone.add(entry)
  return () => {
    standalone.delete(entry)
    if (!standalone.size) window.removeEventListener('keydown', handle)
  }
}
