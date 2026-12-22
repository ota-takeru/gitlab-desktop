import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it } from 'vitest'

import { Button } from './Button'
import { Dialog, DialogBody, DialogTitle } from './Dialog'
import { IconButton } from './IconButton'
import { Input } from './Input'
import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from './Menu'
import { Popover, PopoverPopup, PopoverTrigger } from './Popover'
import { Tooltip } from './Tooltip'

describe('Popover', () => {
  it('opens from its trigger as a dialog, keeps the focus inside, and gives it back to the trigger on Escape', async () => {
    render(<Popover>
      <PopoverTrigger><Button>条件を編集</Button></PopoverTrigger>
      <PopoverPopup label="状態の条件"><Button>適用</Button></PopoverPopup>
    </Popover>)
    const trigger = screen.getByRole('button', { name: '条件を編集' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: '状態の条件' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement))
    // The close part lets a touch screen reader leave the popup; it stays out of the Tab order.
    const close = screen.getByRole('button', { name: '閉じる' })
    expect(dialog).toContainElement(close)
    expect(close).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('returns to the supplied field when there is no trigger', async () => {
    function Search() {
      const [open, setOpen] = useState(false)
      const field = useRef<HTMLInputElement>(null)
      return <>
        <Input ref={field} aria-label="検索" />
        <Button onClick={() => setOpen(true)}>条件を追加</Button>
        <Popover open={open} onOpenChange={setOpen} returnFocus={field}>
          <PopoverPopup anchor={field} label="条件"><Input aria-label="条件の値" autoFocus /></PopoverPopup>
        </Popover>
      </>
    }
    render(<Search />)
    const add = screen.getByRole('button', { name: '条件を追加' })
    add.focus()
    fireEvent.click(add)
    const value = await screen.findByRole('textbox', { name: '条件の値' })
    await waitFor(() => expect(value).toHaveFocus())
    fireEvent.keyDown(value, { key: 'Escape' })
    await waitFor(() => expect(screen.getByRole('textbox', { name: '検索' })).toHaveFocus())
  })

  it('gives the focus back to the trigger after a field inside took it on opening', async () => {
    render(<Popover>
      <PopoverTrigger><Button>作者</Button></PopoverTrigger>
      <PopoverPopup label="作者の条件"><Input aria-label="作者" autoFocus /></PopoverPopup>
    </Popover>)
    const trigger = screen.getByRole('button', { name: '作者' })
    trigger.focus()
    fireEvent.click(trigger)
    const field = await screen.findByRole('textbox', { name: '作者' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    fireEvent.keyDown(field, { key: 'Escape' })
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('with modal={false} leaves the focus where it is and closes only through its caller', async () => {
    function Candidates() {
      const [open, setOpen] = useState(true)
      return <>
        <Input aria-label="本文" onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }} />
        <Popover modal={false} open={open}>
          <PopoverPopup anchor={{ getBoundingClientRect: () => new DOMRect(0, 0, 0, 0) }}><ul aria-label="候補" role="listbox" /></PopoverPopup>
        </Popover>
      </>
    }
    render(<Candidates />)
    const field = screen.getByRole('textbox', { name: '本文' })
    act(() => field.focus())
    expect(await screen.findByRole('listbox', { name: '候補' })).toBeInTheDocument()
    expect(document.activeElement).toBe(field)
    // No close part, as nothing in the popup takes the focus.
    expect(screen.queryByRole('button', { name: '閉じる' })).not.toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.getByRole('listbox', { name: '候補' })).toBeInTheDocument()
    fireEvent.keyDown(field, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  })
})

describe('Menu', () => {
  it('gives the focus back to its trigger on Escape', async () => {
    render(<Menu>
      <MenuTrigger><Button>その他の操作</Button></MenuTrigger>
      <MenuPopup><MenuItem>タイトルを編集</MenuItem></MenuPopup>
    </Menu>)
    const trigger = screen.getByRole('button', { name: 'その他の操作' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const item = await screen.findByRole('menuitem', { name: 'タイトルを編集' })
    await waitFor(() => expect(document.activeElement).toBe(item))
    fireEvent.keyDown(item, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    await waitFor(() => expect(document.activeElement).toBe(trigger))
  })

  it('stays open while settings change, and closes when a checkbox item asks for it', async () => {
    function Settings() {
      const [wrap, setWrap] = useState(false)
      const [layout, setLayout] = useState<'unified' | 'split'>('unified')
      return <Menu>
        <MenuTrigger><Button>表示</Button></MenuTrigger>
        <MenuPopup>
          <MenuRadioGroup label="表示形式" onValueChange={setLayout} value={layout}>
            <MenuRadioItem value="unified">統合</MenuRadioItem>
            <MenuRadioItem value="split">左右</MenuRadioItem>
          </MenuRadioGroup>
          <MenuCheckboxItem checked={wrap} onCheckedChange={setWrap}>折り返す</MenuCheckboxItem>
          <MenuCheckboxItem checked={false} closeOnClick onCheckedChange={() => undefined}>確認済み</MenuCheckboxItem>
        </MenuPopup>
      </Menu>
    }
    render(<Settings />)
    fireEvent.click(screen.getByRole('button', { name: '表示' }))
    expect(await screen.findByRole('group', { name: '表示形式' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitemradio', { name: '左右' }))
    expect(screen.getByRole('menuitemradio', { name: '左右' })).toBeChecked()
    expect(screen.getByRole('menuitemradio', { name: '統合' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '折り返す' }))
    expect(screen.getByRole('menuitemcheckbox', { name: '折り返す' })).toBeChecked()
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '確認済み' }))
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
  })

  it('leaves the focus in a dialog that a chosen item opened', async () => {
    function Actions() {
      const [editing, setEditing] = useState(false)
      return <>
        <Menu>
          <MenuTrigger><Button>その他の操作</Button></MenuTrigger>
          <MenuPopup><MenuItem onClick={() => setEditing(true)}>タイトルを編集</MenuItem></MenuPopup>
        </Menu>
        <Dialog onOpenChange={setEditing} open={editing}>
          <DialogTitle>タイトルを編集</DialogTitle>
          <DialogBody><Input aria-label="タイトル" autoFocus /></DialogBody>
        </Dialog>
      </>
    }
    render(<Actions />)
    const trigger = screen.getByRole('button', { name: 'その他の操作' })
    trigger.focus()
    fireEvent.keyDown(trigger, { key: 'ArrowDown' })
    const item = await screen.findByRole('menuitem', { name: 'タイトルを編集' })
    await waitFor(() => expect(document.activeElement).toBe(item))
    fireEvent.click(item)
    const field = await screen.findByRole('textbox', { name: 'タイトル' })
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument())
    expect(document.activeElement).toBe(field)
    fireEvent.keyDown(field, { key: 'Escape' })
    await waitFor(() => expect(trigger).toHaveFocus())
  })
})

describe('Tooltip', () => {
  it('leaves the trigger its own name, whether the tooltip is shown or not', async () => {
    render(<Tooltip content={<strong>Enter で検索</strong>}><IconButton label="検索">🔍</IconButton></Tooltip>)
    const button = screen.getByRole('button', { name: '検索' })
    expect(button).not.toHaveAttribute('aria-labelledby')
    fireEvent.focus(button)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Enter で検索')
    expect(screen.getByRole('button', { name: '検索' })).not.toHaveAttribute('aria-labelledby')
  })

  it('does not take a text as the trigger\'s name', () => {
    render(<Tooltip content="Enter で検索"><Button>検索する</Button></Tooltip>)
    expect(screen.getByRole('button', { name: '検索する' })).not.toHaveAttribute('aria-label')
  })

  it('with describes adds the content as the trigger\'s description while shown', async () => {
    render(<Tooltip content="下書きのまま保存します" describes><Button>保存</Button></Tooltip>)
    const button = screen.getByRole('button', { name: '保存' })
    expect(button).not.toHaveAttribute('aria-describedby')
    fireEvent.focus(button)
    await screen.findByRole('tooltip')
    await waitFor(() => expect(button).toHaveAccessibleDescription('下書きのまま保存します'))
  })
})
