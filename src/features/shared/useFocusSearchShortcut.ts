import { createContext, useContext, useEffect, useMemo, useRef, type RefObject } from 'react'
import { useScreenActive } from '../../components/screenActive'

type SearchField = RefObject<HTMLInputElement | null>

interface SearchFields {
  /** Reserve a navigation request for the arriving field, even if it is still waiting to show. */
  takeRequest: () => boolean
  add: (field: SearchField) => () => void
}

const SearchFieldsContext = createContext<SearchFields | null>(null)

/** Provides the search fields' place to the screens. */
export const SearchFieldsProvider = SearchFieldsContext.Provider

/**
 * The search fields of the screens on view, for the search shortcuts (Ctrl+K, /). `focus` focuses the field on
 * view; `focusAfterNavigation` asks for the field of the screen a navigation is about to show, which takes the
 * focus when it is added, or at `settle`, once the navigation has rendered, if it was on view already.
 */
export function useSearchFields() {
  const fields = useRef<SearchField[]>([])
  const asked = useRef(false)
  return useMemo(() => {
    const focus = () => {
      // The screen shown last added its field last.
      const field = [...fields.current].reverse().find((candidate) => candidate.current?.isConnected)
      field?.current?.focus()
      return Boolean(field)
    }
    const provided: SearchFields = {
      takeRequest: () => {
        const requested = asked.current
        asked.current = false
        return requested
      },
      add: (field) => {
        fields.current = [...fields.current, field]
        return () => { fields.current = fields.current.filter((other) => other !== field) }
      },
    }
    return {
      focus,
      focusAfterNavigation: () => { asked.current = true },
      /** Whether a focus is still asked for; false once given. */
      pending: () => asked.current,
      provided,
      settle: () => {
        if (!asked.current) return
        asked.current = false
        focus()
      },
    }
  }, [])
}

/** Puts the focus in this screen's search field when the search shortcuts (Ctrl+K, /) ask for it. */
export function useFocusSearchShortcut(inputRef: SearchField) {
  const fields = useContext(SearchFieldsContext)
  const active = useScreenActive()
  const requested = useRef(false)
  // Ctrl+K reaches a new field before KeepAlive removes inert. Claim it on mount and focus it on reveal.
  useEffect(() => {
    if (fields?.takeRequest()) requested.current = true
  }, [fields])
  useEffect(() => {
    if (!active || !fields) return
    if (requested.current) {
      requested.current = false
      inputRef.current?.focus()
    }
    return fields.add(inputRef)
  }, [active, fields, inputRef])
}
