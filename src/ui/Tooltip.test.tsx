import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Activity, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Tooltip from './Tooltip'

describe('Tooltip', () => {
  it('names its trigger as MUI does', () => {
    render(<>
      <Tooltip title="Copy link"><button type="button">icon</button></Tooltip>
      <Tooltip describeChild title="Shows the description"><button type="button">Description</button></Tooltip>
    </>)
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Description' })).toHaveAttribute('title', 'Shows the description')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('opens on hover, and the trigger still sees its own hover', async () => {
    const onMouseOver = vi.fn()
    render(<Tooltip enterDelay={0} title="Copy link"><button onMouseOver={onMouseOver} type="button">icon</button></Tooltip>)
    fireEvent.mouseOver(screen.getByRole('button'))
    expect((await screen.findByRole('tooltip')).textContent).toBe('Copy link')
    expect(onMouseOver).toHaveBeenCalledTimes(1)
  })

  it('opens on a visible focus', async () => {
    render(<Tooltip enterDelay={0} title="Copy link"><button type="button">icon</button></Tooltip>)
    const button = screen.getByRole('button')
    // MUI opens on focus only when the focus is visible, as it is from the keyboard.
    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => button.focus())
    expect((await screen.findByRole('tooltip')).textContent).toBe('Copy link')
  })

  it('renders its trigger once as it mounts', () => {
    let renders = 0
    function Trigger(props: object) {
      renders++
      return <button type="button" {...props}>icon</button>
    }
    render(<Tooltip title="Copy link"><Trigger /></Tooltip>)
    expect(renders).toBe(1)
  })

  it('opens when the caller opens it', async () => {
    render(<Tooltip open title="Path"><button type="button">icon</button></Tooltip>)
    expect((await screen.findByRole('tooltip')).textContent).toBe('Path')
  })

  it('does not render its trigger again when a hidden screen shows again', () => {
    let renders = 0
    function Trigger(props: object) {
      renders++
      return <button type="button" {...props}>icon</button>
    }
    let show: (shown: boolean) => void = () => {}
    const content = <Tooltip title="Copy link"><Trigger /></Tooltip>
    function Screen() {
      const [shown, setShown] = useState(true)
      show = setShown
      return <Activity mode={shown ? 'visible' : 'hidden'}>{content}</Activity>
    }
    render(<Screen />)
    const before = renders
    act(() => show(false))
    act(() => show(true))
    expect(renders).toBe(before)
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument()
  })

  it('closes when the screen it is open on is hidden', async () => {
    let show: (shown: boolean) => void = () => {}
    const content = <Tooltip enterDelay={0} title="Back"><button type="button">icon</button></Tooltip>
    function Screen() {
      const [shown, setShown] = useState(true)
      show = setShown
      return <Activity mode={shown ? 'visible' : 'hidden'}>{content}</Activity>
    }
    render(<Screen />)
    fireEvent.mouseOver(screen.getByRole('button'))
    await screen.findByRole('tooltip')
    act(() => show(false))
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })
})
