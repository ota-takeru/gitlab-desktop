import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLocalePreference } from '../i18n/i18n'
import type { GitLabAction } from '../types/gitlab'

const { invokeMock, isTauriMock } = vi.hoisted(() => ({ invokeMock: vi.fn(), isTauriMock: vi.fn(() => true) }))

vi.mock('@tauri-apps/api/core', async () => {
  const actual = await vi.importActual<typeof import('@tauri-apps/api/core')>('@tauri-apps/api/core')
  return { ...actual, invoke: invokeMock, isTauri: isTauriMock }
})

import { cancelGitLabRequest, clearGitLabCache, connectGitLab, connectGitLabFromGlab, createRequestId, disconnectGitLab, getGitLabAttachmentText, saveGitLabAttachment, getGitLabAvatar, getGitLabImage, listGlabConnections, mutateGitLab, normalizeGitLabError, openExternalUrl, openGitLabUrl, openTokenCreationPage, queryGitLab, restoreGitLabSession } from './gitlab'
import { GitLabCommandError } from '../types/gitlab'
import { onSaveFailure } from './saveFailures'

const action: GitLabAction = { body: '本文', iid: '1', kind: 'comment', projectId: 'project-1', thread: false }

describe('mutateGitLab', () => {
  beforeEach(() => {
    invokeMock.mockReset().mockResolvedValue(undefined)
    isTauriMock.mockReturnValue(true)
  })

  it('preserves the existing mutation input shape without a local draft key', async () => {
    await mutateGitLab({ action, requestId: 'request-1', sessionId: 'session-1' })

    expect(invokeMock).toHaveBeenCalledWith('mutate_gitlab', {
      input: { action, requestId: 'request-1', sessionId: 'session-1' },
    })
  })

  it('includes the local draft key only when supplied', async () => {
    await mutateGitLab({ action, localDraftKey: 'project-1:draft', requestId: 'request-2', sessionId: 'session-1' })

    expect(invokeMock).toHaveBeenCalledWith('mutate_gitlab', {
      input: { action, localDraftKey: 'project-1:draft', requestId: 'request-2', sessionId: 'session-1' },
    })
  })
})

describe('queryGitLab', () => {
  const query = { iid: '1', kind: 'mr', projectId: 'project-1' } as const
  const saved = { completeness: 'complete', data: { id: '1' }, fetchedAt: 1, nextPage: null, source: 'network' }

  beforeEach(() => {
    invokeMock.mockReset()
    isTauriMock.mockReturnValue(true)
  })

  it('keeps the timing of a read from GitLab out of the answer', async () => {
    invokeMock.mockResolvedValueOnce({ ...saved, timing: { httpMs: 80, saveMs: 2, waitMs: 1 } })
    await expect(queryGitLab({ mode: 'network', query, sessionId: 'session-1' })).resolves.toStrictEqual(saved)
  })

  it('recovers from native queue pressure without repeating a write or a GitLab rate limit', async () => {
    const busy = { code: 'QUEUE_BUSY', message: 'busy' }
    invokeMock.mockRejectedValueOnce(busy).mockResolvedValueOnce(saved)
      .mockRejectedValueOnce({ code: 'RATE_LIMITED', message: 'wait' }).mockRejectedValueOnce(busy)
    const input = { mode: 'network', query, sessionId: 'session-1' } as const
    await expect(queryGitLab(input)).resolves.toEqual(saved)
    await expect(queryGitLab(input)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    await expect(mutateGitLab({ action, sessionId: input.sessionId })).rejects.toMatchObject({ code: 'QUEUE_BUSY' })
    expect(invokeMock).toHaveBeenCalledTimes(4)
  })

  it('stops waiting when a tab leaves and bounds retries under sustained pressure', async () => {
    vi.useFakeTimers()
    try {
      invokeMock.mockRejectedValue({ code: 'QUEUE_BUSY', message: 'busy' })
      const controller = new AbortController()
      const input = { mode: 'network', query, sessionId: 'session-1' } as const
      const read = queryGitLab({ ...input, signal: controller.signal })
      await vi.advanceTimersByTimeAsync(1)
      controller.abort()
      await expect(read).rejects.toMatchObject({ code: 'CANCELLED' })
      expect(invokeMock).toHaveBeenCalledTimes(1)
      const result = expect(queryGitLab(input)).rejects.toMatchObject({ code: 'QUEUE_BUSY' })
      await vi.advanceTimersByTimeAsync(3000)
      await result
      expect(invokeMock).toHaveBeenCalledTimes(6)
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks an answer read from the saved data as cached', async () => {
    invokeMock.mockResolvedValue(saved)
    await expect(queryGitLab({ mode: 'cache', query, sessionId: 'session-1' })).resolves.toEqual({ ...saved, source: 'cache' })
  })

  it('leaves a network answer and a cache miss as they are', async () => {
    invokeMock.mockResolvedValue(saved)
    await expect(queryGitLab({ mode: 'network', query, sessionId: 'session-1' })).resolves.toEqual(saved)
    invokeMock.mockResolvedValue(null)
    await expect(queryGitLab({ mode: 'cache', query, sessionId: 'session-1' })).resolves.toBeNull()
  })

  it('returns an answer that could not be saved and reports it once', async () => {
    const listener = vi.fn()
    const stop = onSaveFailure(listener)
    invokeMock.mockResolvedValue({ ...saved, saveFailed: true })
    await expect(queryGitLab({ mode: 'network', query, sessionId: 'session-1' })).resolves.toEqual({ ...saved, saveFailed: true })
    invokeMock.mockResolvedValue(saved)
    await queryGitLab({ mode: 'network', query, sessionId: 'session-1' })
    stop()
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('listGlabConnections', () => {
  beforeEach(() => {
    invokeMock.mockReset()
    isTauriMock.mockReturnValue(true)
  })

  it('reads saved connection URLs only through the native command', async () => {
    invokeMock.mockResolvedValue(['https://gitlab.com', 'https://gitlab.example.com'])

    await expect(listGlabConnections()).resolves.toEqual(['https://gitlab.com', 'https://gitlab.example.com'])
    expect(invokeMock).toHaveBeenCalledWith('list_glab_connections')
  })

  it('normalizes native errors and refuses browser preview', async () => {
    invokeMock.mockRejectedValue({ code: 'STORAGE', message: '設定を読み取れません。' })
    await expect(listGlabConnections()).rejects.toMatchObject({ code: 'STORAGE', message: '設定を読み取れません。' })

    invokeMock.mockClear()
    isTauriMock.mockReturnValue(false)
    await expect(listGlabConnections()).rejects.toMatchObject({ code: 'UNSUPPORTED' })
    expect(invokeMock).not.toHaveBeenCalled()
  })
})

describe('desktop commands', () => {
  beforeEach(() => {
    invokeMock.mockReset().mockResolvedValue('result')
    isTauriMock.mockReturnValue(true)
  })

  it('sends each command with its own arguments', async () => {
    await connectGitLab({ token: 't', url: 'https://gitlab.example' })
    await connectGitLabFromGlab('https://gitlab.example')
    await restoreGitLabSession()
    await disconnectGitLab('s')
    await clearGitLabCache('s')
    await openGitLabUrl('s', 'https://gitlab.example/a')
    await openExternalUrl('https://docs.example')
    await openTokenCreationPage('https://gitlab.example')
    await getGitLabAvatar('s', 'https://gitlab.example/uploads/a.png')
    await getGitLabImage('s', 'https://gitlab.example/uploads/b.png')
    await getGitLabAttachmentText('s', 'https://gitlab.example/a/b/uploads/c/d.txt')
    await saveGitLabAttachment('s', 'https://gitlab.example/a/b/uploads/c/d.zip', 'd.zip', '保存')
    expect(invokeMock.mock.calls).toEqual([
      ['connect_gitlab', { input: { token: 't', url: 'https://gitlab.example' } }],
      ['connect_gitlab_from_glab', { url: 'https://gitlab.example' }],
      ['restore_session'],
      ['disconnect_gitlab', { sessionId: 's' }],
      ['clear_gitlab_cache', { sessionId: 's' }],
      ['open_gitlab_url', { sessionId: 's', url: 'https://gitlab.example/a' }],
      ['open_external_url', { url: 'https://docs.example' }],
      ['open_token_creation_page', { instanceUrl: 'https://gitlab.example' }],
      ['get_gitlab_avatar', { sessionId: 's', url: 'https://gitlab.example/uploads/a.png' }],
      ['get_gitlab_image', { sessionId: 's', url: 'https://gitlab.example/uploads/b.png' }],
      ['get_gitlab_attachment_text', { sessionId: 's', url: 'https://gitlab.example/a/b/uploads/c/d.txt' }],
      ['save_gitlab_attachment', { fileName: 'd.zip', sessionId: 's', title: '保存', url: 'https://gitlab.example/a/b/uploads/c/d.zip' }],
    ])
  })

  it('turns a refusal from Rust into a typed error, and refuses in the browser preview', async () => {
    invokeMock.mockRejectedValueOnce({ code: 'FORBIDDEN', message: '権限がありません。' })
    await expect(openGitLabUrl('s', 'https://gitlab.example')).rejects.toMatchObject({ code: 'FORBIDDEN', message: '権限がありません。' })
    isTauriMock.mockReturnValue(false)
    await expect(connectGitLab({ token: 't', url: 'https://gitlab.example' })).rejects.toMatchObject({ code: 'UNSUPPORTED' })
    await expect(getGitLabAvatar('s', 'x')).resolves.toBeNull()
    await expect(getGitLabImage('s', 'x')).resolves.toBeNull()
    expect(invokeMock).toHaveBeenCalledTimes(1)
  })

  it('cancels at best effort, never surfacing a failure', async () => {
    invokeMock.mockRejectedValueOnce(new Error('already finished'))
    await expect(cancelGitLabRequest('s', 'r')).resolves.toBeUndefined()
    isTauriMock.mockReturnValue(false)
    await cancelGitLabRequest('s', 'r')
    expect(invokeMock).toHaveBeenCalledTimes(1)
  })
})

describe('normalizeGitLabError', () => {
  it('keeps known codes, maps unknown ones, and words anything else as UNKNOWN', () => {
    const typed = new GitLabCommandError({ code: 'TIMEOUT', message: 'm' })
    expect(normalizeGitLabError(typed)).toBe(typed)
    expect(normalizeGitLabError({ code: 'RATE_LIMITED', message: 'wait', retryAfterMs: 500 })).toMatchObject({ code: 'RATE_LIMITED', retryAfterMs: 500 })
    expect(normalizeGitLabError({ code: 'SOMETHING_NEW', message: 'm' }).code).toBe('UNKNOWN')
    expect(normalizeGitLabError(new Error('boom'))).toMatchObject({ code: 'UNKNOWN', message: 'boom' })
    expect(normalizeGitLabError('plain')).toMatchObject({ code: 'UNKNOWN', message: 'plain' })
    expect(normalizeGitLabError(undefined).message).toBe('GitLabコマンドに失敗しました。')
  })

  describe('a native error with a message key', () => {
    const rateLimited = {
      code: 'RATE_LIMITED',
      message: 'GitLabのリクエスト制限に達しました。5秒後に再試行してください。',
      messageKey: 'native.request.rateLimited',
      messageValues: { seconds: '5' },
    }

    afterEach(async () => {
      await setLocalePreference('ja')
    })

    it('reads the same as the native Japanese text in Japanese', () => {
      expect(normalizeGitLabError(rateLimited).message).toBe(rateLimited.message)
      expect(normalizeGitLabError({ code: 'FORBIDDEN', message: 'このMRをマージする権限がありません。', messageKey: 'native.merge.forbidden' }).message).toBe('このMRをマージする権限がありません。')
    })

    it('is translated into the interface language with its values', async () => {
      await setLocalePreference('en')
      expect(normalizeGitLabError(rateLimited)).toMatchObject({ code: 'RATE_LIMITED', message: "GitLab's request limit was reached. Try again in 5 seconds." })
      expect(normalizeGitLabError({ ...rateLimited, messageValues: { seconds: '1' } }).message).toBe("GitLab's request limit was reached. Try again in 1 second.")
    })

    it('keeps the native text when the key is unknown', async () => {
      await setLocalePreference('en')
      expect(normalizeGitLabError({ code: 'NETWORK', message: '新しいメッセージ', messageKey: 'native.notYetKnown' }).message).toBe('新しいメッセージ')
    })
  })

  it('creates request ids with the given prefix', () => {
    expect(createRequestId('query')).toMatch(/^query-/u)
    expect(createRequestId()).not.toBe(createRequestId())
  })
})
