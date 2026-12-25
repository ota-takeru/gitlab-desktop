import { describe, expect, it } from 'vitest'

import { attachmentLink } from './attachmentLinks'

const instance = 'https://gitlab.example/gitlab'

describe('attachmentLink', () => {
  it('reads an upload under the project path or the project id', () => {
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/build.log', instance))
      .toEqual({ url: 'https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/build.log', name: 'build.log', image: false, text: true, video: false })
    expect(attachmentLink('https://gitlab.example/gitlab/-/project/42/uploads/0123abcd/notes.TXT', instance))
      .toEqual({ url: 'https://gitlab.example/gitlab/-/project/42/uploads/0123abcd/notes.TXT', name: 'notes.TXT', image: false, text: true, video: false })
  })

  it('shows the name as written, and sends it encoded', () => {
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/調査 メモ.txt', instance))
      .toEqual({ url: 'https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/%E8%AA%BF%E6%9F%BB%20%E3%83%A1%E3%83%A2.txt', name: '調査 メモ.txt', image: false, text: true, video: false })
  })

  it('leaves a file that is not text by its extension to the browser', () => {
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/archive.zip', instance)?.text).toBe(false)
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/shot.PNG', instance)).toMatchObject({ image: true, text: false })
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/demo.MOV', instance)).toMatchObject({ image: false, text: false, video: true })
    expect(attachmentLink('https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/README', instance)?.text).toBe(false)
  })

  it('is null for a link that is no project upload', () => {
    for (const url of [
      'https://other.example/gitlab/team/desktop/uploads/0123abcd/build.log',
      'https://gitlab.example/gitlab/team/desktop/-/blob/main/uploads/0123abcd/build.log',
      'https://gitlab.example/gitlab/uploads/-/system/user/avatar/7/a.png',
      'https://gitlab.example/gitlab/desktop/uploads/0123abcd/build.log',
      'https://gitlab.example/gitlab/-/project/x/uploads/0123abcd/build.log',
      'https://gitlab.example/gitlab/team/desktop/uploads/not-a-secret/build.log',
      'https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/build.log?inline=false',
      'https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/build.log#L1',
      'https://gitlab.example/gitlab/team/desktop/uploads/0123abcd/',
    ]) expect(attachmentLink(url, instance), url).toBeNull()
  })
})
