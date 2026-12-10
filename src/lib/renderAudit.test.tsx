import { fireEvent, render, screen } from '@testing-library/react'
import { StrictMode, createContext, memo, useContext, useState } from 'react'
import { describe, expect, it } from 'vitest'

import { recordRenders, rendersOf } from '../test/renderAudit'

function Plain({ label }: { label: string }) { return <span>{label}</span> }
const List = memo(function List({ items }: { items: string[] }) { return <span>{items.join(',')}</span> })
const Button = memo(function Button({ onPress }: { onPress: () => void }) { return <button onClick={onPress}>go</button> })
const Theme = createContext('light')
function Themed() { return <span>{useContext(Theme)}</span> }

describe('render audit', () => {
  it('counts a mount as a mount, not as a render', async () => {
    const summary = await recordRenders(() => { render(<Plain label="a" />) })
    expect(rendersOf(summary, 'Plain')).toMatchObject({ mounts: 1, renders: 0, wasted: 0 })
    expect(summary.commits).toBe(1)
  })

  it('finds a child that rendered with its parent and the same props', async () => {
    const view = (n: number) => <div data-n={n}><Plain label="same" /></div>
    const { rerender } = render(view(1))
    const summary = await recordRenders(() => { rerender(view(2)) })
    expect(rendersOf(summary, 'Plain')).toMatchObject({ renders: 1, wasted: 1, parent: 1 })
  })

  it('tells where a chain of wasted renders started', async () => {
    function Leaf() { return <span>leaf</span> }
    function Middle() { return <Leaf /> }
    function Top() {
      const [n, setN] = useState(0)
      return <><button onClick={() => setN(n + 1)}>{n}</button><Middle /></>
    }
    render(<Top />)
    const summary = await recordRenders(() => { fireEvent.click(screen.getByRole('button')) })
    expect(rendersOf(summary, 'Leaf').wasted).toBe(1)
    expect(summary.origins).toEqual([expect.objectContaining({ origin: 'Top (state)', wasted: 2 })])
  })

  it('follows the chain through a prop too large to compare', async () => {
    function Leaf() { return <span>leaf</span> }
    function Frame({ children }: { children: React.ReactNode }) { return <div>{children}<Leaf /></div> }
    function Rows() { return <Frame>{Array.from({ length: 3000 }, (_, i) => <span key={i}>{i}</span>)}</Frame> }
    function Top() {
      const [n, setN] = useState(0)
      return <><button onClick={() => setN(n + 1)}>{n}</button><Rows /></>
    }
    render(<Top />)
    const summary = await recordRenders(() => { fireEvent.click(screen.getByRole('button')) })
    expect(rendersOf(summary, 'Frame')).toMatchObject({ renders: 1, wasted: 0 })
    expect(rendersOf(summary, 'Leaf').wasted).toBe(1)
    expect(summary.origins.map((o) => o.origin)).toEqual(['Top (state)'])
  })

  it('finds props passed as new objects or functions with the same content', async () => {
    const view = () => <><List items={['a', 'b']} /><Button onPress={() => undefined} /></>
    const { rerender } = render(view())
    const summary = await recordRenders(() => { rerender(view()) })
    expect(rendersOf(summary, 'List')).toMatchObject({ wasted: 1, identity: 1, identityKeys: { items: 1 } })
    expect(rendersOf(summary, 'Button')).toMatchObject({ wasted: 1, identity: 1, identityKeys: { 'onPress()': 1 } })
  })

  it('compares sets and maps by what they hold', async () => {
    const Folds = memo(function Folds({ folds }: { folds: { hidden: Set<number>, ranges: Map<number, number> } }) { return <span>{folds.hidden.size}</span> })
    const view = (hidden: number[]) => <Folds folds={{ hidden: new Set(hidden), ranges: new Map([[1, 4]]) }} />
    const { rerender } = render(view([2]))
    const same = await recordRenders(() => { rerender(view([2])) })
    expect(rendersOf(same, 'Folds')).toMatchObject({ identity: 1, identityKeys: { folds: 1 } })
    const changed = await recordRenders(() => { rerender(view([2, 3])) })
    expect(rendersOf(changed, 'Folds')).toMatchObject({ renders: 1, wasted: 0 })
  })

  it('does not count a render for a prop with a new value, or one a memo skipped', async () => {
    const items = ['a']
    const { rerender } = render(<><Plain label="a" /><List items={items} /></>)
    const summary = await recordRenders(() => { rerender(<><Plain label="b" /><List items={items} /></>) })
    expect(rendersOf(summary, 'Plain')).toMatchObject({ renders: 1, wasted: 0 })
    expect(rendersOf(summary, 'List').renders).toBe(0)
  })

  it('does not count a render for its own state or for a context', async () => {
    function Counter() {
      const [n, setN] = useState(0)
      return <button onClick={() => setN((v) => v + 1)}>{n}</button>
    }
    const { rerender } = render(<Theme.Provider value="light"><Counter /><Themed /></Theme.Provider>)
    const state = await recordRenders(() => { fireEvent.click(screen.getByRole('button')) })
    expect(rendersOf(state, 'Counter')).toMatchObject({ renders: 1, wasted: 0 })
    expect(rendersOf(state, 'Themed').renders).toBe(0)

    const context = await recordRenders(() => { rerender(<Theme.Provider value="dark"><Counter /><Themed /></Theme.Provider>) })
    expect(rendersOf(context, 'Themed')).toMatchObject({ renders: 1, wasted: 0 })
    expect(rendersOf(context, 'Counter')).toMatchObject({ renders: 1, wasted: 1, parent: 1 })
  })

  it('counts the two renders of StrictMode as one', async () => {
    const view = (n: number) => <StrictMode><div data-n={n}><Plain label="a" /></div></StrictMode>
    const { rerender } = render(view(1))
    const summary = await recordRenders(() => { rerender(view(2)) })
    expect(rendersOf(summary, 'Plain')).toMatchObject({ renders: 1, wasted: 1 })
  })

  it('times the renders in a development build', async () => {
    const { rerender } = render(<div><Plain label="a" /></div>)
    const summary = await recordRenders(() => { rerender(<div><Plain label="a" /></div>) })
    expect(summary.timed).toBe(true)
  })

  it('records nothing outside a recording', async () => {
    render(<Plain label="a" />)
    const summary = await recordRenders(() => undefined)
    expect(summary).toMatchObject({ commits: 0, rendered: 0, mounts: 0 })
  })
})
