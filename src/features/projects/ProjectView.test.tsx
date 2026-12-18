import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GitLabSession, GitLabUser, Project } from '../../types/gitlab'
import { currentHash, navigate } from '../../app/router/navigation'
import { parseLocation } from '../../app/router/location'
import { ProjectView } from './ProjectView'

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }))

vi.mock('../connections/connectionContext', () => ({
  useConnection: () => ({ session: sessionFixture }),
}))

vi.mock('../shared/useGitLabQuery', () => ({
  useGitLabQuery: queryMock,
}))

const sessionFixture: GitLabSession = {
  id: 'session-projects',
  instanceUrl: 'https://gitlab.example/GitLab',
  serverVersion: null,
  user: { id: '42', name: 'Reviewer', username: 'reviewer' },
}

const emptyResult = {
  data: [],
  error: null,
  loading: false,
  refreshing: false,
  refresh: vi.fn(),
  snapshot: { completeness: 'page' as const, data: [], fetchedAt: Date.now(), nextPage: null, source: 'network' as const },
  stale: false,
}

describe('ProjectView', () => {
  beforeEach(() => {
    localStorage.clear()
    navigate(parseLocation('#client/projects'), { replace: true })
    queryMock.mockReset()
    queryMock.mockReturnValue(emptyResult)
  })

  it('updates conditions on a history change without a remount and ignores other places', () => {
    render(<ProjectView onOpenProject={vi.fn()} />)
    const field = screen.getByRole('combobox', { name: 'プロジェクトを検索' })
    act(() => { navigate(parseLocation('#client/projects?search=old&page=3&membershipOnly=false&includeArchived=true')) })
    expect(field).toHaveValue('old')
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ page: 3, search: 'old', membership: false, includeArchived: true }), { keepPrevious: true })
    act(() => { navigate(parseLocation('#client/user?username=another&userTab=projects&search=another')) })
    fireEvent.change(field, { target: { value: 'wrong' } })
    expect(currentHash()).toContain('search=another')
    expect(field).toHaveValue('old')
    act(() => { navigate(parseLocation('#client/projects')) })
    expect(field).toHaveValue('')
  })

  it('stages project search until Enter/search is submitted', () => {
    const seen: unknown[] = []
    queryMock.mockImplementation((_sessionId: string, query: unknown) => {
      seen.push(query)
      return emptyResult
    })
    render(<ProjectView onOpenProject={vi.fn()} />)
    const search = screen.getByRole('combobox', { name: 'プロジェクトを検索' })

    fireEvent.change(search, { target: { value: 'platform' } })
    expect(seen.at(-1)).toMatchObject({ search: '' })
    fireEvent.submit(screen.getByRole('button', { name: '検索' }).closest('form') as HTMLFormElement)
    expect(seen.at(-1)).toMatchObject({ search: 'platform' })
  })

  it('queries a selected user without membership filtering, hides shortcuts, and keeps row favourites', () => {
    const user: GitLabUser = { id: '9', name: 'Target User', username: 'target' }
    const project: Project = { archived: false, description: '', id: '77', name: 'Desktop', pathWithNamespace: 'target/desktop', webUrl: '' }
    localStorage.setItem('gitlab-desktop:account:https%3A%2F%2Fgitlab.example%2FGitLab:42:pinned', JSON.stringify(['77']))
    localStorage.setItem('gitlab-desktop:account:https%3A%2F%2Fgitlab.example%2FGitLab:42:recent', JSON.stringify(['9002']))
    queryMock.mockReturnValue({ ...emptyResult, data: [project], snapshot: { ...emptyResult.snapshot, nextPage: 2 } })

    navigate(parseLocation('#client/user?username=target&userTab=projects'))
    render(<ProjectView navigation={<div>Users</div>} onOpenProject={vi.fn()} user={user} />)

    expect(queryMock).toHaveBeenLastCalledWith('session-projects', { includeArchived: false, kind: 'userProjects', page: 1, search: '', userId: '9' }, { keepPrevious: true })
    expect(screen.queryByText(/個人領域/)).not.toBeInTheDocument()
    expect(screen.getByText('Users')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: '参加中のプロジェクトだけ' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('プロジェクトへのショートカット')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desktopをお気に入りから外す' })).toBeInTheDocument()
    expect(screen.queryByText(/プロフィールが非公開/u)).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole('textbox', { name: 'プロジェクトを検索' }), { target: { value: 'platform' } })
    fireEvent.submit(screen.getByRole('button', { name: '検索' }).closest('form') as HTMLFormElement)
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', { includeArchived: false, kind: 'userProjects', page: 1, search: 'platform', userId: '9' }, { keepPrevious: true })
    fireEvent.click(screen.getByRole('switch', { name: 'アーカイブ済みを含める' }))
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ includeArchived: true, kind: 'userProjects', page: 1, search: 'platform', userId: '9' }), { keepPrevious: true })
    fireEvent.click(screen.getByRole('button', { name: '次へ' }))
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ includeArchived: true, kind: 'userProjects', page: 2, search: 'platform', userId: '9' }), { keepPrevious: true })
  })

  it('keeps each selected user project list state separate', () => {
    const alice: GitLabUser = { id: '9', name: 'Alice', username: 'alice' }
    const bob: GitLabUser = { id: '10', name: 'Bob', username: 'bob' }
    navigate(parseLocation('#client/user?username=alice&userTab=projects'))
    const view = render(<ProjectView onOpenProject={vi.fn()} user={alice} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'プロジェクトを検索' }), { target: { value: 'platform' } })
    fireEvent.submit(screen.getByRole('button', { name: '検索' }).closest('form') as HTMLFormElement)

    const aliceHash = currentHash()
    act(() => { navigate(parseLocation('#client/user?username=bob&userTab=projects')) })
    view.rerender(<ProjectView onOpenProject={vi.fn()} user={bob} />)
    expect(screen.getByRole('textbox', { name: 'プロジェクトを検索' })).toHaveValue('')
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ kind: 'userProjects', search: '', userId: '10' }), { keepPrevious: true })

    act(() => { navigate(parseLocation(aliceHash)) })
    view.rerender(<ProjectView onOpenProject={vi.fn()} user={alice} />)
    expect(screen.getByRole('textbox', { name: 'プロジェクトを検索' })).toHaveValue('platform')
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ kind: 'userProjects', search: 'platform', userId: '9' }), { keepPrevious: true })
  })

  it('explains that a user project can be hidden by profile visibility or permissions', () => {
    render(<ProjectView onOpenProject={vi.fn()} user={{ id: '9', name: 'Target User', username: 'target' }} />)

    expect(screen.getByText(/プロフィールが非公開、または閲覧権限がないプロジェクトは表示されない場合があります/u)).toBeInTheDocument()
  })

  it('opens persisted pinned and recent ids without fabricating project data', () => {
    localStorage.setItem('gitlab-desktop:account:https%3A%2F%2Fgitlab.example%2FGitLab:42:pinned', JSON.stringify(['9001']))
    localStorage.setItem('gitlab-desktop:account:https%3A%2F%2Fgitlab.example%2FGitLab:42:recent', JSON.stringify(['9002']))
    const onOpenProjectId = vi.fn()
    render(<ProjectView onOpenProject={vi.fn()} onOpenProjectId={onOpenProjectId} />)

    expect(screen.getByRole('button', { name: 'プロジェクト 9001' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'プロジェクト 9002' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'プロジェクト 9001' }))
    expect(onOpenProjectId).toHaveBeenCalledWith('9001')
  })

  it('keeps the name of a pinned project, and learns it for ids pinned before names were kept', () => {
    const desktop: Project = { archived: false, description: '', id: '77', name: 'Desktop', pathWithNamespace: 'team/desktop', webUrl: 'https://gitlab.example/team/desktop' }
    localStorage.setItem('gitlab-desktop:account:https%3A%2F%2Fgitlab.example%2FGitLab:42:pinned', JSON.stringify(['77']))
    queryMock.mockReturnValue({ ...emptyResult, data: [desktop] })
    const view = render(<ProjectView onOpenProject={vi.fn()} />)
    expect(within(screen.getByLabelText('プロジェクトへのショートカット')).getByRole('button', { name: 'Desktop（team/desktop）' })).toBeInTheDocument()

    // The next visit shows the name although the project is not on the page.
    view.unmount()
    queryMock.mockReturnValue(emptyResult)
    render(<ProjectView onOpenProject={vi.fn()} />)
    expect(within(screen.getByLabelText('プロジェクトへのショートカット')).getByRole('button', { name: 'Desktop（team/desktop）' })).toBeInTheDocument()
  })

  it('keeps its conditions when it is left and opened again, and clears them back to the defaults', () => {
    const view = render(<ProjectView onOpenProject={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'プロジェクトを検索' }), { target: { value: 'platform' } })
    fireEvent.submit(screen.getByRole('button', { name: '検索' }).closest('form') as HTMLFormElement)
    fireEvent.click(screen.getByRole('switch', { name: 'アーカイブ済みを含める' }))
    view.unmount()

    render(<ProjectView onOpenProject={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'プロジェクトを検索' })).toHaveValue('platform')
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ includeArchived: true, search: 'platform' }), { keepPrevious: true })
    expect(screen.getByText(/適用中の条件: 検索語「platform」 · 参加中のみ · アーカイブ済みを含む/u)).toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: '条件をクリア' })[0])
    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ includeArchived: false, membership: true, page: 1, search: '' }), { keepPrevious: true })
    expect(screen.queryByRole('button', { name: '条件をクリア' })).not.toBeInTheDocument()
  })

  it('adds conditions from the search field as tags, and removes them with their ✕', () => {
    render(<ProjectView onOpenProject={vi.fn()} />)
    const search = screen.getByRole('combobox', { name: 'プロジェクトを検索' })

    fireEvent.click(search)
    fireEvent.click(within(screen.getByRole('listbox', { name: '追加できる条件' })).getByRole('option', { name: '公開範囲' }))
    fireEvent.click(within(screen.getByRole('menu', { name: '公開範囲の条件' })).getByRole('menuitem', { name: '内部' }))
    fireEvent.click(search)
    fireEvent.click(screen.getByRole('option', { name: 'トピック' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'プロジェクトのトピック' }), { target: { value: 'rust, desktop' } })
    fireEvent.click(screen.getByRole('button', { name: '適用' }))
    fireEvent.click(search)
    fireEvent.click(screen.getByRole('option', { name: 'スター済み' }))

    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ kind: 'projects', starred: true, topics: ['rust', 'desktop'], visibility: 'internal' }), { keepPrevious: true })
    const tags = screen.getByRole('group', { name: '適用中の条件' })
    expect(within(tags).getByText('公開範囲: 内部')).toBeInTheDocument()
    expect(within(tags).getByText('トピック: rust,desktop')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('トピックの条件を外す'))
    expect(queryMock.mock.lastCall?.[1]).not.toHaveProperty('topics')
    expect(within(tags).queryByText('トピック: rust,desktop')).not.toBeInTheDocument()
  })

  it('lists only the projects the user owns, without a value to choose', () => {
    render(<ProjectView onOpenProject={vi.fn()} />)
    const search = screen.getByRole('combobox', { name: 'プロジェクトを検索' })

    fireEvent.click(search)
    fireEvent.click(screen.getByRole('option', { name: '自分のプロジェクト' }))

    expect(queryMock).toHaveBeenLastCalledWith('session-projects', expect.objectContaining({ kind: 'projects', owned: true }), { keepPrevious: true })
    expect(within(screen.getByRole('group', { name: '適用中の条件' })).getByText('自分のプロジェクト')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('自分のプロジェクトの条件を外す'))
    expect(queryMock.mock.lastCall?.[1]).not.toHaveProperty('owned')
  })

  it('lists a contributor\'s projects alone, without the search word and conditions GitLab cannot combine with them', () => {
    render(<ProjectView onOpenProject={vi.fn()} />)
    const search = screen.getByRole('combobox', { name: 'プロジェクトを検索' })
    fireEvent.change(search, { target: { value: 'platform' } })
    fireEvent.submit(screen.getByRole('button', { name: '検索' }).closest('form') as HTMLFormElement)
    fireEvent.click(search)
    fireEvent.click(screen.getByRole('option', { name: 'スター済み' }))

    fireEvent.click(search)
    fireEvent.click(screen.getByRole('option', { name: '関わったユーザー' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: '関わったユーザーの条件' })).getByRole('button', { name: '自分' }))

    const query = queryMock.mock.lastCall?.[1]
    expect(query).toMatchObject({ contributorId: '42', kind: 'projects', search: '' })
    expect(query).not.toHaveProperty('starred')
    expect(within(screen.getByRole('group', { name: '適用中の条件' })).getByText('関わったユーザー: Reviewer')).toBeInTheDocument()
    expect(search).toHaveValue('')
    expect(search).toHaveAttribute('readonly')
    expect(screen.getByRole('switch', { name: '参加中のプロジェクトだけ' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'アーカイブ済みを含める' })).toBeDisabled()
    fireEvent.click(search)
    expect(screen.queryByRole('listbox', { name: '追加できる条件' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('関わったユーザーの条件を外す'))
    expect(queryMock.mock.lastCall?.[1]).not.toHaveProperty('contributorId')
    expect(screen.getByRole('switch', { name: 'アーカイブ済みを含める' })).toBeEnabled()
  })

  it('names rows with their path, moves between them by keyboard, and retries a failed refresh', () => {
    const refresh = vi.fn()
    const projects: Project[] = [
      { archived: false, description: '', id: '1', lastActivityAt: '2026-10-09T00:00:00.000Z', name: 'Web', pathWithNamespace: 'team/web', webUrl: '' },
      { archived: false, description: '', id: '2', name: 'Web', pathWithNamespace: 'other/web', webUrl: '' },
    ]
    queryMock.mockReturnValue({ ...emptyResult, data: projects, error: new Error('offline'), refresh, stale: true })
    render(<ProjectView onOpenProject={vi.fn()} />)

    const first = screen.getByRole('button', { name: /^Web .*team\/web/u })
    const second = screen.getByRole('button', { name: /^Web .*other\/web/u })
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(second)
    fireEvent.keyDown(second, { key: 'Home' })
    expect(document.activeElement).toBe(first)

    expect(within(first).getByText(/^活動 /u)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '再試行' }))
    expect(refresh).toHaveBeenCalled()
  })
})
