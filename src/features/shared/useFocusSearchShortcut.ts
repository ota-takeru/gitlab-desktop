import { createContext, useContext, useEffect, useMemo, useRef, type RefObject } from 'react'

type SearchField = RefObject<HTMLInputElement | null>

interface SearchFields {
  /** Adds the search field of a screen on view; a field added while a focus is asked for takes it. */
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
      add: (field) => {
        fields.current = [...fields.current, field]
        if (asked.current && field.current) { asked.current = false; field.current.focus() }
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
  // An effect, so a screen KeepAlive hides takes no focus until it shows again.
  useEffect(() => fields?.add(inputRef), [fields, inputRef])
}
