import type { MessageKey } from '../../i18n/i18n'

interface Definition {
  group: MessageKey
  label: MessageKey
  keys: string[][]
  /** Further keys for the same command, left out of the shortcut list. */
  also?: string[][]
  /** Works while typing and in what is drawn over the screen too: the webview would otherwise act on the key itself. */
  everywhere?: true
}

export const shortcuts = {
  nextPrevious: { group: 'shortcuts.list.title', label: 'shortcuts.list.nextPrevious', keys: [['J'], ['K']] },
  moveRow: { group: 'shortcuts.list.title', label: 'shortcuts.list.moveRow', keys: [['↑'], ['↓']] },
  open: { group: 'shortcuts.list.title', label: 'shortcuts.list.open', keys: [['Enter']] },
  preview: { group: 'shortcuts.list.title', label: 'shortcuts.list.preview', keys: [['Space']] },
  filter: { group: 'shortcuts.list.title', label: 'shortcuts.list.filter', keys: [['/']] },
  searchAll: { group: 'shortcuts.list.title', label: 'shortcuts.list.searchAll', keys: [['Ctrl', 'K']] },
  openUrl: { group: 'shortcuts.list.title', label: 'shortcuts.list.openUrl', keys: [['Ctrl', 'O']] },
  back: { group: 'shortcuts.list.title', label: 'shortcuts.list.back', keys: [['Esc']] },
  history: { group: 'shortcuts.list.title', label: 'shortcuts.list.history', keys: [['Alt', '←'], ['Alt', '→']] },
  reorderTabs: { group: 'shortcuts.list.title', label: 'shortcuts.list.reorderTabs', keys: [['Alt', '↑'], ['Alt', '↓']] },
  nextThread: { group: 'shortcuts.review.title', label: 'shortcuts.review.nextThread', keys: [['N'], ['P']] },
  description: { group: 'shortcuts.review.title', label: 'shortcuts.review.description', keys: [['D']] },
  nextFile: { group: 'shortcuts.review.title', label: 'shortcuts.review.nextFile', keys: [[']'], ['[']] },
  find: { group: 'shortcuts.review.title', label: 'shortcuts.review.find', keys: [['Ctrl', 'F']], everywhere: true },
  findNext: { group: 'shortcuts.review.title', label: 'shortcuts.review.findNext', keys: [['F3'], ['Shift', 'F3']], also: [['Ctrl', 'G'], ['Ctrl', 'Shift', 'G']], everywhere: true },
  lineOrigin: { group: 'shortcuts.review.title', label: 'shortcuts.review.lineOrigin', keys: [['B']] },
  selectLines: { group: 'shortcuts.review.title', label: 'shortcuts.review.selectLines', keys: [['Shift', '↑'], ['Shift', '↓']] },
  addToReview: { group: 'shortcuts.review.title', label: 'shortcuts.review.addToReview', keys: [['Ctrl', 'Enter']] },
  postNow: { group: 'shortcuts.review.title', label: 'shortcuts.review.postNow', keys: [['Ctrl', 'Shift', 'Enter']] },
  show: { group: 'shortcuts.help.title', label: 'shortcuts.help.show', keys: [['?']] },
} satisfies Record<string, Definition>

export type Shortcut = keyof typeof shortcuts
const definitions: Definition[] = Object.values(shortcuts)
export const shortcutGroups = [...new Set(definitions.map(command => command.group))].map(title => ({
  title, items: definitions.filter(command => command.group === title),
}))

const names: Record<string, string> = { Esc: 'Escape', F3: 'F3', Space: ' ', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' }

export function matches(id: Shortcut, event: KeyboardEvent) {
  return matchesDefinition(shortcuts[id], event)
}

/** Whether the event is of a shortcut that neither text input nor an overlay keeps to itself. */
export function worksEverywhere(event: KeyboardEvent) {
  return definitions.some(command => command.everywhere && matchesDefinition(command, event))
}

function matchesDefinition({ keys: listed, also = [] }: Definition, event: KeyboardEvent) {
  return [...listed, ...also].some(keys => {
    const key = keys.at(-1)!
    const ctrl = keys.includes('Ctrl')
    if ((event.ctrlKey || event.metaKey) !== ctrl || event.altKey !== keys.includes('Alt')) return false
    if (event.shiftKey !== keys.includes('Shift') && key !== '?') return false
    return event.key === (names[key] ?? key.toLowerCase()) || (ctrl && event.key.toUpperCase() === key)
  })
}
