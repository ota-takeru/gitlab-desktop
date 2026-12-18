import type { MessageKey } from '../../i18n/i18n'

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
  selectLines: { group: 'shortcuts.review.title', label: 'shortcuts.review.selectLines', keys: [['Shift', '↑'], ['Shift', '↓']] },
  addToReview: { group: 'shortcuts.review.title', label: 'shortcuts.review.addToReview', keys: [['Ctrl', 'Enter']] },
  postNow: { group: 'shortcuts.review.title', label: 'shortcuts.review.postNow', keys: [['Ctrl', 'Shift', 'Enter']] },
  show: { group: 'shortcuts.help.title', label: 'shortcuts.help.show', keys: [['?']] },
} satisfies Record<string, { group: MessageKey; label: MessageKey; keys: string[][] }>

export type Shortcut = keyof typeof shortcuts
const definitions = Object.values(shortcuts)
export const shortcutGroups = [...new Set(definitions.map(command => command.group))].map(title => ({
  title, items: definitions.filter(command => command.group === title),
}))

const names: Record<string, string> = { Esc: 'Escape', Space: ' ', '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight' }

export function matches(id: Shortcut, event: KeyboardEvent) {
  return shortcuts[id].keys.some(keys => {
    const key = keys.at(-1)!
    const ctrl = keys.includes('Ctrl')
    if ((event.ctrlKey || event.metaKey) !== ctrl || event.altKey !== keys.includes('Alt')) return false
    if (event.shiftKey !== keys.includes('Shift') && key !== '?') return false
    return event.key === (names[key] ?? key.toLowerCase()) || (ctrl && event.key.toUpperCase() === key)
  })
}
