/** UI-only review contracts. No GitLab request or persisted credential data. */
export interface MockCommentPosition {
  path: string
  side: 'old' | 'new'
  line?: number
  endLine?: number
  sha: string
  scope: 'overall' | 'commit'
}
