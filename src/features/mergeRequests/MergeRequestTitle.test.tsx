import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { clearEditorSessions } from '../../components/editorSession'
import type { MergeRequest } from '../../types/gitlab'

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: { id: 'session-1', instanceUrl: 'https://gitlab.example', user: { id: '42', name: 'Reviewer', username: 'reviewer' } } }),
}))

import { ReviewCommandsContext, type useReviewCommands } from './MergeRequestController'
import { MergeRequestTitle } from './MergeRequestTitle'

const base = { draft: false, iid: '3', projectId: '7', state: 'opened', title: 'Add search' } as MergeRequest

afterEach(() => clearEditorSessions())

function renderTitle(onSaveTitle = vi.fn(async () => true)) {
  const commands = { onSaveTitle } as Partial<ReturnType<typeof useReviewCommands>> as ReturnType<typeof useReviewCommands>
  const element = (change: Partial<MergeRequest> = {}, disabled = false) => <ReviewCommandsContext value={commands}><MergeRequestTitle disabled={disabled} mergeRequest={{ ...base, ...change }} /></ReviewCommandsContext>
  const view = render(element())
  return { onSaveTitle, show: (change: Partial<MergeRequest>, disabled = false) => view.rerender(element(change, disabled)), unmount: view.unmount }
}

const field = () => screen.getByRole('textbox', { name: 'タイトル' })
function edit(text: string) {
  fireEvent.click(screen.getByRole('button', { name: 'タイトルを編集' }))
  fireEvent.change(field(), { target: { value: text } })
}

it('names the title GitLab has now before it is replaced', async () => {
  const { onSaveTitle, show } = renderTitle()
  edit('Add fast search')
  expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
  show({ title: 'Add quick search' })
  expect(screen.getByRole('alert')).toHaveTextContent('Add quick search')
  expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  fireEvent.keyDown(field(), { key: 'Enter' })
  expect(onSaveTitle).not.toHaveBeenCalled()
  expect(field()).toHaveValue('Add fast search')
  fireEvent.click(screen.getByRole('button', { name: '上書きして保存' }))
  expect(onSaveTitle).toHaveBeenCalledWith('Add fast search')
  await waitFor(() => expect(screen.queryByRole('textbox')).not.toBeInTheDocument())
})

it('does not take a change of the Draft state for a changed title, and saves with the state it has now', () => {
  const { onSaveTitle, show } = renderTitle()
  edit('Add fast search')
  show({ draft: true, title: 'Draft: Add search' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  expect(onSaveTitle).toHaveBeenCalledWith('Draft: Add fast search')
})

it('keeps the text when GitLab refuses it', async () => {
  const { onSaveTitle } = renderTitle(vi.fn(async () => false))
  edit('Add fast search')
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(onSaveTitle).toHaveBeenCalledTimes(1))
  expect(field()).toHaveValue('Add fast search')
})

it('keeps an open edit while the MR is not shown, without taking the focus when it is shown again', () => {
  const { unmount } = renderTitle()
  edit('Add fast search')
  expect(field()).toHaveFocus()
  unmount()
  renderTitle()
  expect(field()).toHaveValue('Add fast search')
  expect(field()).not.toHaveFocus()
})

it('is cancelled by a click elsewhere, which keeps the focus it took', () => {
  renderTitle()
  const elsewhere = document.body.appendChild(document.createElement('button'))
  edit('Add fast search')
  fireEvent.pointerDown(elsewhere)
  elsewhere.focus()
  fireEvent.click(elsewhere)
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Add search' })).toBeInTheDocument()
  expect(elsewhere).toHaveFocus()
  elsewhere.remove()
})

it('keeps the text through a click elsewhere while it is being saved', () => {
  const { show } = renderTitle()
  edit('Add fast search')
  show({}, true)
  fireEvent.pointerDown(document.body)
  fireEvent.click(document.body)
  expect(field()).toHaveValue('Add fast search')
})
