import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ScreenStack } from '../../app/stack/ScreenStack'
import { Dialog, DialogBody, DialogTitle } from '../../ui/Dialog'
import { useCommands, useDismiss, useRegistration, type KeyHandler } from '../../app/commands/useCommands'
import { CommandScope, CommandRegistry } from '../../app/commands/CommandRegistry'

function Workspace({ children, onKey }: { children: ReactNode; onKey: KeyHandler }) {
  const scope = useRef<HTMLDivElement>(null)
  return <CommandRegistry onKey={onKey} scope={scope}><div ref={scope}>{children}</div></CommandRegistry>
}

function Leaf({ onKey }: { onKey: KeyHandler }) {
  useRegistration(null, onKey)
  return null
}

const escape = (calls: string[], name: string, uses = true): KeyHandler => (event) => {
  if (event.key !== 'Escape') return false
  calls.push(name)
  return uses
}

describe('CommandRegistry', () => {
  it('only dispatches to the focused pane and leaves composition to the input method', () => {
    const first = vi.fn()
    const second = vi.fn()
    function Pane({ name, run }: { name: string; run: () => void }) {
      const ref = useRef<HTMLDivElement>(null)
      useCommands(ref, [{ id: 'nextThread', run }])
      useDismiss(run, { scope: ref })
      return <div ref={ref}><button>{name}</button></div>
    }
    render(<Workspace onKey={() => false}><Pane name="first" run={first} /><Pane name="second" run={second} /></Workspace>)
    const button = screen.getByRole('button', { name: 'first' })
    button.focus()
    expect(fireEvent.keyDown(button, { isComposing: true, key: 'Escape' })).toBe(true)
    expect(fireEvent.keyDown(button, { isComposing: true, key: 'n' })).toBe(true)
    expect(first).not.toHaveBeenCalled()
    expect(fireEvent.keyDown(button, { key: 'n' })).toBe(false)
    expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(false)
    expect(first).toHaveBeenCalledTimes(2)
    expect(second).not.toHaveBeenCalled()
  })

  it('gives a key to the top layer first and down only while no layer used it', () => {
    const calls: string[] = []
    const { rerender } = render(<Workspace onKey={escape(calls, 'app')}>
      <CommandScope onKey={escape(calls, 'tab', false)}><Leaf onKey={escape(calls, 'diff')} /></CommandScope>
    </Workspace>)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(calls).toEqual(['diff'])

    calls.length = 0
    rerender(<Workspace onKey={escape(calls, 'app')}><CommandScope onKey={escape(calls, 'tab', false)}><Leaf onKey={escape(calls, 'diff', false)} /></CommandScope></Workspace>)
    const event = fireEvent.keyDown(window, { key: 'Escape' })
    expect(calls).toEqual(['diff', 'tab', 'app'])
    // The layer that used the key prevents its default.
    expect(event).toBe(false)
  })

  it('leaves a key that the focused element used to it', () => {
    const app = vi.fn(() => true)
    render(<Workspace onKey={app}><button onKeyDown={(event) => { if (event.key === 'Escape') event.preventDefault() }} type="button">choice</button></Workspace>)

    fireEvent.keyDown(screen.getByRole('button', { name: 'choice' }), { key: 'Escape' })
    expect(app).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByRole('button', { name: 'choice' }), { key: 'j' })
    expect(app).toHaveBeenCalledTimes(1)
  })

  it('leaves text input its letters but still offers it Esc', () => {
    const keys: string[] = []
    render(<Workspace onKey={(event) => { keys.push(event.key); return true }}><textarea aria-label="comment" /></Workspace>)

    const comment = screen.getByRole('textbox', { name: 'comment' })
    fireEvent.keyDown(comment, { key: 'j' })
    fireEvent.keyDown(comment, { ctrlKey: true, key: 'k' })
    fireEvent.keyDown(comment, { isComposing: true, key: 'Escape' })
    fireEvent.keyDown(comment, { key: 'Escape' })
    expect(keys).toEqual(['Escape'])
  })

  it('takes the keys of the webview\'s own search while typing and over a dialog too', () => {
    const run = vi.fn()
    function Search() {
      useCommands(null, [{ id: 'find', run }, { id: 'findNext', run }])
      return <textarea aria-label="comment" />
    }
    render(<Workspace onKey={() => false}><Search /></Workspace>)
    const outside = document.body.appendChild(document.createElement('button'))
    const comment = screen.getByRole('textbox', { name: 'comment' })
    for (const target of [comment, outside]) {
      for (const key of [{ ctrlKey: true, key: 'f' }, { key: 'F3' }, { key: 'F3', shiftKey: true }, { ctrlKey: true, key: 'g' }, { ctrlKey: true, key: 'G', shiftKey: true }]) {
        expect(fireEvent.keyDown(target, key)).toBe(false)
      }
    }
    expect(run).toHaveBeenCalledTimes(10)
    // Letters stay letters.
    expect(fireEvent.keyDown(comment, { key: 'f' })).toBe(true)
    expect(run).toHaveBeenCalledTimes(10)
    outside.remove()
  })

  it('closes an open dialog with Esc, once, and moves nothing under it', async () => {
    const app = vi.fn(() => true)
    function Screen() {
      const [open, setOpen] = useState(true)
      return <Workspace onKey={app}>
        <Dialog onOpenChange={setOpen} open={open}><DialogTitle>Shortcuts</DialogTitle><DialogBody><button type="button">inside</button></DialogBody></Dialog>
      </Workspace>
    }
    render(<Screen />)
    const dialog = await screen.findByRole('dialog', { name: 'Shortcuts' })
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))

    // Keys typed in the dialog belong to it: it is drawn outside the workspace.
    fireEvent.keyDown(document.activeElement!, { key: 'j' })
    fireEvent.keyDown(document.activeElement!, { ctrlKey: true, key: 'k' })
    expect(app).not.toHaveBeenCalled()

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shortcuts' })).not.toBeInTheDocument())
    expect(app).not.toHaveBeenCalled()
  })

  it('leaves out layers in the screen underneath, even inside nested tabs', () => {
    const calls: string[] = []
    const view = (name: string) => <Workspace onKey={escape(calls, 'app')}>
      <ScreenStack activeKey={name} max={2}>
        <ScreenStack activeKey="tab" max={1}>
          <Leaf onKey={escape(calls, name, false)} />
        </ScreenStack>
      </ScreenStack>
    </Workspace>
    const { rerender } = render(view('first'))
    rerender(view('second'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(calls).toEqual(['second', 'app'])
  })

  it('drops the keys of a layer that is gone', () => {
    const calls: string[] = []
    const { rerender } = render(<Workspace onKey={escape(calls, 'app')}><Leaf onKey={escape(calls, 'panel')} /></Workspace>)
    rerender(<Workspace onKey={escape(calls, 'app')}>{null}</Workspace>)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(calls).toEqual(['app'])
  })
})
