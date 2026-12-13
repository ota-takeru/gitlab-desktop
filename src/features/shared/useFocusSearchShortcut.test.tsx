import { render, renderHook, screen } from '@testing-library/react'
import { useRef } from 'react'
import { expect, it } from 'vitest'
import { ScreenActiveContext } from '../../components/screenActive'
import { SearchFieldsProvider, useFocusSearchShortcut, useSearchFields } from './useFocusSearchShortcut'

function Field({ name }: { name: string }) {
  const input = useRef<HTMLInputElement>(null)
  useFocusSearchShortcut(input)
  return <input aria-label={name} ref={input} />
}

it('waits to focus the field Ctrl+K opened until its screen takes over', () => {
  const { result } = renderHook(() => useSearchFields())
  const search = result.current
  const view = (show: boolean, ready: boolean) => <SearchFieldsProvider value={search.provided}>
    <ScreenActiveContext value={!ready}><Field name="old" /></ScreenActiveContext>
    {show && <ScreenActiveContext value={ready}><Field name="new" /></ScreenActiveContext>}
  </SearchFieldsProvider>
  const { rerender } = render(view(false, false))
  search.focusAfterNavigation()
  rerender(view(true, false))
  search.settle()
  expect(screen.getByLabelText('new')).not.toHaveFocus()
  search.focus()
  expect(screen.getByLabelText('old')).toHaveFocus()
  rerender(view(true, true))
  expect(screen.getByLabelText('new')).toHaveFocus()
})
