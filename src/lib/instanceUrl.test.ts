import { describe, expect, it } from 'vitest'

import { gitLabUrlOnInstance } from './instanceUrl'

describe('gitLabUrlOnInstance', () => {
  const instance = 'https://gitlab.example/GitLab/'

  it('reads an HTTPS page below the base path, with its path below it', () => {
    const page = gitLabUrlOnInstance(' https://gitlab.example/GitLab/team/app/-/merge_requests/3#note_1 ', instance)
    expect(page?.url.href).toBe('https://gitlab.example/GitLab/team/app/-/merge_requests/3#note_1')
    expect(page?.path).toBe('team/app/-/merge_requests/3')
    expect(gitLabUrlOnInstance('https://gitlab.example/team', 'https://gitlab.example')?.path).toBe('team')
  })

  it.each([
    'http://gitlab.example/GitLab/team/app',
    'https://other.example/GitLab/team/app',
    'https://gitlab.example:8443/GitLab/team/app',
    'https://user@gitlab.example/GitLab/team/app',
    'https://user:secret@gitlab.example/GitLab/team/app',
    'https://gitlab.example/GitLabX/team/app',
    'https://gitlab.example/gitlab/team/app',
    // The instance's own root is not below its base path.
    'https://gitlab.example/GitLab',
    'not a url',
  ])('rejects %s', (url) => {
    expect(gitLabUrlOnInstance(url, instance)).toBeNull()
  })

  it('rejects anything when the instance URL is unreadable', () => {
    expect(gitLabUrlOnInstance('https://gitlab.example/team/app', '')).toBeNull()
  })
})
