import { render, screen } from '@testing-library/react'
import { Activity, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ScreenStack } from '../app/stack/ScreenStack'
import { ListRowsProvider, useWorkspaceLists, type ListNavigation } from '../app/commands/rows'
import { RovingRows } from '../app/commands/RovingRows'
import { ListRow } from './ListRow'

function List({ ids, selected }: { ids: string[]; selected?: string }) {
  return <RovingRows order={ids}>{ids.map(id => <ListRow key={id} mrId={id} selected={id === selected} onOpen={() => opened(id)}>{id}</ListRow>)}</RovingRows>
}

const opened = vi.fn<(id: string) => void>()

function Pane({ children, onNavigation }: { children: ReactNode; onNavigation: (navigation: ListNavigation) => void }) {
  const lists = useWorkspaceLists()
  onNavigation(lists.navigation)
  return <ListRowsProvider value={lists.register}>{children}</ListRowsProvider>
}

function renderPane(children: ReactNode) {
  let navigation: ListNavigation | undefined
  const view = render(<Pane onNavigation={(value) => { navigation = value }}>{children}</Pane>)
  return { navigation: () => navigation!, view }
}

describe('ListRows', () => {
  it('moves in model order after rows have been regrouped', () => {
    opened.mockClear()
    const { navigation, view } = renderPane(<List ids={['a', 'b', 'c']} selected="a" />)
    view.rerender(<Pane onNavigation={() => undefined}><List ids={['a', 'c', 'b']} selected="a" /></Pane>)
    navigation().open(1)
    expect(opened).toHaveBeenCalledWith('c')
  })

  it('steps the focus through the rows of every list on view, in their order', () => {
    const { navigation } = renderPane(<><List ids={['1-1', '1-2']} /><List ids={['1-3']} /></>)

    expect(navigation().step(1)).toBe(true)
    expect(screen.getByRole('button', { name: '1-1' })).toHaveFocus()
    navigation().step(1)
    navigation().step(1)
    expect(screen.getByRole('button', { name: '1-3' })).toHaveFocus()
    // Held at the end.
    navigation().step(1)
    expect(screen.getByRole('button', { name: '1-3' })).toHaveFocus()
    navigation().step(-1)
    expect(screen.getByRole('button', { name: '1-2' })).toHaveFocus()
  })

  it('opens the row next to the selected one and gives the focus to a named row', () => {
    opened.mockClear()
    const { navigation } = renderPane(<List ids={['1-1', '1-2', '1-3']} selected="1-2" />)

    navigation().open(1)
    expect(opened).toHaveBeenCalledWith('1-3')
    expect(navigation().focusRow('1-1')).toBe(true)
    expect(screen.getByRole('button', { name: '1-1' })).toHaveFocus()
    expect(navigation().focusRow('9-9')).toBe(false)
  })

  it('leaves out rows underneath the arriving list during a fade', () => {
    opened.mockClear()
    const list = (id: string) => <ScreenStack activeKey={id} max={2}><List ids={[id]} /></ScreenStack>
    const { navigation, view } = renderPane(list('1-1'))
    view.rerender(<Pane onNavigation={() => undefined}>{list('2-1')}</Pane>)
    navigation().open(1)
    expect(opened).toHaveBeenCalledWith('2-1')
    expect(navigation().focusRow('1-1')).toBe(false)
  })

  it('leaves out the lists of a hidden screen', () => {
    const { navigation, view } = renderPane(<><Activity mode="hidden"><List ids={['1-1']} /></Activity><List ids={['2-1']} /></>)

    navigation().step(-1)
    expect(screen.getByRole('button', { name: '2-1' })).toHaveFocus()
    view.rerender(<Pane onNavigation={() => undefined}><Activity mode="hidden"><List ids={['1-1']} /></Activity></Pane>)
    expect(navigation().step(1)).toBe(false)
  })
})
