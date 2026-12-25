import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: (path: string, scheme: string) => `${scheme}:${path}`, invoke: vi.fn(), isTauri: () => desktop }))

import { videoAddress } from './videos'

let desktop = true
const instance = 'https://gitlab.example/gitlab'
const fields = (address: string | null) => Object.fromEntries(new URLSearchParams(address?.replace(/^gitlab-video:/u, '')))

describe('the address a player reads a video from', () => {
  beforeEach(() => { desktop = true })
  afterEach(() => { desktop = true })

  it('names an upload or a repository file of the connected GitLab', () => {
    for (const url of [
      `${instance}/team/desktop/uploads/0123abcd/a%20b.mp4`,
      `${instance}/-/project/42/uploads/0123abcd/a.mp4`,
      `${instance}/api/v4/projects/7/repository/files/docs%2Fa.mp4/raw?ref=main`,
    ]) expect(fields(videoAddress('s', url, instance))).toEqual({ sessionId: 's', url })
  })

  it('names a file of the linked clone', () => {
    expect(fields(videoAddress('s', { path: 'docs/画面.mp4', projectId: '7', revision: 'abc^' }, undefined))).toEqual({ path: 'docs/画面.mp4', projectId: '7', revision: 'abc^', sessionId: 's' })
  })

  it('is missing for any other address, and outside the desktop app', () => {
    for (const url of ['https://media.example/a.mp4', `${instance}/team/desktop/-/blob/main/a.mp4`, `${instance}/api/v4/user`]) expect(videoAddress('s', url, instance), url).toBeNull()
    expect(videoAddress('s', `${instance}/team/desktop/uploads/0123abcd/a.mp4`, undefined)).toBeNull()
    desktop = false
    expect(videoAddress('s', `${instance}/team/desktop/uploads/0123abcd/a.mp4`, instance)).toBeNull()
  })
})
