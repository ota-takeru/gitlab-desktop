import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Activity } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { FeedbackProvider } from '../../components/Feedback'
import type { NotifyOptions } from '../../components/feedbackContext'
import type { MergeRequest } from '../../types/gitlab'
import { clearDeclinedReviewerOffers, useReviewerOffer } from './useReviewerOffer'

const me = { id: '1', name: 'Me', username: 'me' }
const author = { id: '2', name: 'Author', username: 'author' }
const sato = { id: '3', name: '佐藤 花子', username: 'sato' }
const suzuki = { id: '4', name: '鈴木 一郎', username: 'suzuki' }

const { queryGitLab } = vi.hoisted(() => ({ queryGitLab: vi.fn() }))
vi.mock('../../lib/gitlab', async (importOriginal) => ({ ...await importOriginal<object>(), queryGitLab }))
vi.mock('../connections/connectionContext', async (importOriginal) => ({
  ...await importOriginal<object>(), useConnection: () => ({ session: { id: 'session', user: me } }),
}))

const onSet = vi.fn()
const onChoose = vi.fn()
const own = { assignees: [], author: me, iid: '5', projectId: '7', reviewers: [], state: 'opened' } as unknown as MergeRequest
const ASK = 'コメントを投稿しました。レビュアーが未設定です。'

function Poster({ bodies, mergeRequest, otherwise }: { bodies: string[]; mergeRequest: MergeRequest; otherwise?: NotifyOptions }) {
  const offer = useReviewerOffer({ mergeRequest, onChoose, onSet, participants: [author, sato] })
  return <button onClick={() => void offer(bodies, ASK, otherwise)} type="button">post</button>
}

function show(props: { bodies: string[]; mergeRequest?: MergeRequest; otherwise?: NotifyOptions }) {
  const client = new QueryClient()
  const ui = (next: typeof props, visible = true) => (
    <QueryClientProvider client={client}><FeedbackProvider>
      <Activity mode={visible ? 'visible' : 'hidden'}><Poster {...next} mergeRequest={next.mergeRequest ?? own} /></Activity>
    </FeedbackProvider></QueryClientProvider>
  )
  const { rerender } = render(ui(props))
  return { rerender: (next: typeof props, visible?: boolean) => rerender(ui(next, visible)) }
}

/** Posts, and waits for the names to be looked up. */
const post = () => act(async () => { fireEvent.click(screen.getByText('post')); await new Promise((resolve) => setTimeout(resolve, 20)) })
const notice = () => screen.queryByRole('dialog', { description: ASK })

beforeEach(() => {
  clearDeclinedReviewerOffers()
  onSet.mockReset()
  onChoose.mockReset()
  queryGitLab.mockReset().mockImplementation(async ({ query }: { query: { username: string } }) => ({ data: query.username.toLowerCase() === 'suzuki' ? suzuki : null }))
})

it('sets the one person mentioned at once, known from the MR or looked up in GitLab', async () => {
  const { rerender } = show({ bodies: ['@SATO 確認お願いします'] })
  await post()
  expect(queryGitLab).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '@sato を設定' }))
  expect(onSet).toHaveBeenCalledWith(sato)
  await waitFor(() => expect(notice()).toBeNull())

  // Someone not on the MR yet, beside a name nobody has.
  rerender({ bodies: ['@suzuki と @nobody へ'] })
  await post()
  fireEvent.click(screen.getByRole('button', { name: '@suzuki を設定' }))
  expect(onSet).toHaveBeenLastCalledWith(suzuki)
})

it('leaves the choice among several people, across the comments of a review, to the editor', async () => {
  show({ bodies: ['@sato お願いします', '@suzuki @sato cc'], otherwise: { message: '公開しました' } })
  await post()
  expect(screen.queryByText('公開しました')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '2人から選ぶ…' }))
  expect(onChoose).toHaveBeenCalledWith([sato, suzuki])
  expect(onSet).not.toHaveBeenCalled()
})

it.each([
  ['reviewers are set', '@sato', { reviewers: [suzuki] }],
  ['the MR is merged', '@sato', { state: 'merged' }],
  ['the MR is someone else’s', '@sato', { author }],
  ['only the author and the user are mentioned', '@author @me', { assignees: [me], author }],
  ['the mention is in code, a group or everyone', '`@sato` @group/team @all', {}],
  ['nobody has the name', '@nobody', {}],
])('offers nothing when %s, and shows the usual notice instead', async (_case, body, change) => {
  show({ bodies: [body], mergeRequest: { ...own, ...change } as MergeRequest, otherwise: { message: '公開しました' } })
  await post()
  expect(notice()).toBeNull()
  expect(screen.getByRole('dialog', { description: '公開しました' })).toBeInTheDocument()
})

it('offers nothing when GitLab cannot be asked who is mentioned', async () => {
  queryGitLab.mockRejectedValue(new Error('offline'))
  show({ bodies: ['@suzuki'] })
  await post()
  expect(notice()).toBeNull()
})

it('is offered on an MR assigned to the user', async () => {
  show({ bodies: ['@sato'], mergeRequest: { ...own, assignees: [me], author } as MergeRequest })
  await post()
  expect(notice()).toBeInTheDocument()
})

it.each(['button', 'Escape'])('does not come back for the MR once closed with the %s', async (way) => {
  show({ bodies: ['@sato'] })
  await post()
  const close = screen.getByRole('button', { name: '閉じる' })
  if (way === 'button') fireEvent.click(close)
  // From the action: on the close button the first Escape closes its tooltip.
  else { const action = screen.getByRole('button', { name: '@sato を設定' }); act(() => action.focus()); fireEvent.keyDown(action, { key: 'Escape' }) }
  await waitFor(() => expect(notice()).toBeNull())
  await post()
  expect(notice()).toBeNull()
})

it('closes when reviewers are set elsewhere or the MR leaves the screen, and can be offered again', async () => {
  const { rerender } = show({ bodies: ['@sato'] })
  await post()
  expect(notice()).toBeInTheDocument()
  rerender({ bodies: ['@sato'], mergeRequest: { ...own, reviewers: [suzuki] } as MergeRequest })
  await waitFor(() => expect(notice()).toBeNull())

  rerender({ bodies: ['@sato'] })
  await post()
  expect(notice()).toBeInTheDocument()
  rerender({ bodies: ['@sato'] }, false)
  await waitFor(() => expect(notice()).toBeNull())
  rerender({ bodies: ['@sato'] })
  await post()
  expect(notice()).toBeInTheDocument()
})

it('stays off a screen reached while GitLab was still being asked', async () => {
  let answer: (value: { data: typeof suzuki }) => void = () => undefined
  queryGitLab.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
  const { rerender } = show({ bodies: ['@suzuki'] })
  await post()
  rerender({ bodies: ['@suzuki'] }, false)
  await act(async () => { answer({ data: suzuki }); await new Promise((resolve) => setTimeout(resolve, 20)) })
  expect(notice()).toBeNull()
})
