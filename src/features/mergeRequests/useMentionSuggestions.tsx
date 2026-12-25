import { useDismiss } from '../../app/commands/useCommands'
import { useRovingList } from '../../app/commands/useRovingList'
import { useContext, useId, useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from 'react'

import type { MarkdownEditorHandle, MarkdownEditorKeyEvent } from '../../components/MarkdownEditor'
import { findMentionRanges, type MentionRange, type MentionStatuses } from '../../lib/mentionRanges'
import type { GitLabUser } from '../../types/gitlab'
import { Popover, PopoverPopup } from '../../ui/Popover'
import { ConnectionContext } from '../connections/connectionContext'
import { MentionSuggestions } from './MentionSuggestions'
import { useMentionStatuses } from './useMentionStatuses'

/**
 * `@` mention candidates for a MarkdownEditor: spread `editorProps` on it, run
 * `handleKeyDown` first in its onKeyDown, attach `containerRef` to the element
 * around it and render `popup`. Mentions in `value` show whether they name a user.
 */
export function useMentionSuggestions({ dismiss, disabled = false, editorRef, enabled, mentionRanges, participants = EMPTY_USERS, value }: {
  dismiss?: () => void
  disabled?: boolean
  editorRef: RefObject<MarkdownEditorHandle | null>
  enabled: boolean
  mentionRanges?: MentionRange[]
  /** People of the MR, offered as soon as `@` is typed and ahead of other users. */
  participants?: GitLabUser[]
  value: string
}): {
  containerRef: (element: HTMLElement | null) => void
  editorProps: { activeDescendantId: string | null; controlsId: string | null; mentionRanges?: MentionRange[]; mentionStatuses?: MentionStatuses; onMentionQueryChange?: (query: string | null) => void }
  handleKeyDown: (event: MarkdownEditorKeyEvent) => boolean
  popup: ReactNode
} {
  const [query, setQuery] = useState<string | null>(null)
  const [candidates, setCandidates] = useState<GitLabUser[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const listId = useId()
  // The candidates follow the `@` being typed; the container's scroll parents move them too.
  const [{ anchor, follow, setContainer, scope }] = useState(createMentionAnchor)
  useLayoutEffect(() => follow(() => editorRef.current?.mentionAnchorRect()), [editorRef, follow])
  const shown = enabled && query !== null
  // Editors outside a connection, as in tests of the lists alone, look nothing up.
  const sessionId = useContext(ConnectionContext)?.session?.id ?? null
  const activeSession = enabled ? sessionId : null
  const ranges = useMemo(() => activeSession ? mentionRanges ?? findMentionRanges(value) : [], [activeSession, mentionRanges, value])
  const mentionStatuses = useMentionStatuses(activeSession, ranges, participants)
  const listShown = shown && candidates.length > 0 && !disabled

  const onCandidatesChange = (users: GitLabUser[]) => {
    setCandidates(users)
    setActiveIndex(0)
  }

  const close = () => {
    setQuery(null)
    setCandidates([])
  }
  const insert = (user: GitLabUser) => {
    editorRef.current?.insertMention(`@${user.username}`)
    close()
  }

  const dismissable = shown || !!dismiss
  const dismissShown = () => { if (shown) close(); else dismiss?.() }
  useDismiss(dismissShown, { scope, when: dismissable })
  const nextOption = useRovingList(candidates, activeIndex)
  const handleKeyDown = (event: MarkdownEditorKeyEvent) => {
    // The rich editor marks every Escape as handled, so the app's own commands (useDismiss) never see it from there.
    if (event.key === 'Escape' && dismissable) {
      event.preventDefault()
      dismissShown()
      return true
    }
    if (!shown) return false
    if (candidates.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex(nextOption(event.key, true))
        return true
      }
      // Tab takes the candidate too, so typing goes on after it without reaching for Enter.
      if ((event.key === 'Enter' || event.key === 'Tab') && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault()
        insert(candidates[activeIndex] ?? candidates[0])
        return true
      }
    }
    return false
  }

  return {
    containerRef: setContainer,
    editorProps: {
      activeDescendantId: listShown ? mentionOptionId(listId, activeIndex) : null,
      controlsId: listShown ? listId : null,
      mentionRanges: ranges,
      mentionStatuses,
      onMentionQueryChange: enabled ? (next) => { setQuery(next); setActiveIndex(0) } : undefined,
    },
    handleKeyDown,
    popup: (
      // The candidates take no focus: the typing goes on in the editor, which moves through them with the arrow keys.
      <Popover modal={false} onOpenChange={next => { if (!next) close() }} open={shown && !disabled}>
        <PopoverPopup anchor={anchor} sideOffset={4}>
          <MentionSuggestions id={listId} onSelect={insert} onUsersChange={onCandidatesChange} optionId={(index) => mentionOptionId(listId, index)} participants={participants} search={query ?? ''} selectedIndex={activeIndex} />
        </PopoverPopup>
      </Popover>
    ),
  }
}

function mentionOptionId(listId: string, index: number): string {
  return `${listId}-option-${index}`
}

const EMPTY_USERS: GitLabUser[] = []

/**
 * Where the candidates show: at the `@` being typed, read each time the popup places itself,
 * with the editor's container for its scroll parents. Kept outside React, as the popup reads it.
 */
function createMentionAnchor() {
  let container: HTMLElement | null = null
  let caretRect: () => DOMRect | null | undefined = () => null
  return {
    scope: { get current() { return container } },
    follow: (read: typeof caretRect) => { caretRect = read },
    anchor: {
      getBoundingClientRect: () => caretRect() ?? new DOMRect(),
      get contextElement() { return container ?? undefined },
    },
    setContainer: (element: HTMLElement | null) => { container = element },
  }
}
