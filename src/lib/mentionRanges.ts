import type { Nodes } from 'mdast'

import { markdownParser } from './markdownParser'

/** Whether a `@username` in a comment names an existing user. */
export type MentionStatus = 'resolved' | 'unresolved'

/** Statuses by lower-case username; a username missing from it is still being looked up. */
export type MentionStatuses = ReadonlyMap<string, MentionStatus>

export interface MentionRange { end: number; start: number; username: string }

// One segment of a namespace path, as GitLab's `Gitlab::PathRegex::NAMESPACE_FORMAT_REGEX`: letters, digits, `_`, `.`
// and `-`, not starting with `-`, not ending with `.`, and not ending in `.git` or `.atom`.
const NAMESPACE = String.raw`(?:[A-Za-z0-9_.][A-Za-z0-9_.-]{0,254}[A-Za-z0-9_-]|[A-Za-z0-9_])(?<!\.git|\.atom)`

/**
 * GitLab's `User.reference_pattern`: `@` not after a letter, digit or `_` (so not in `a@b.c`), then a user,
 * group (`@group/sub`) or `@all`, which is the one capture group. GitLab looks for it in text outside code and links.
 */
export const MENTION_PATTERN = String.raw`(?<![A-Za-z0-9_])@((?:${NAMESPACE}\/)*${NAMESPACE})`

/** A path a mention names that is a user: groups and `@all` are not. */
function isUsername(path: string): boolean {
  return !path.includes('/') && path.toLowerCase() !== 'all'
}

/** The user mentions in plain text that is not Markdown, such as a rich editor's text with its code blanked out. */
export function findTextMentionRanges(text: string): MentionRange[] {
  const ranges: MentionRange[] = []
  for (const match of text.matchAll(new RegExp(MENTION_PATTERN, 'gu'))) {
    if (isUsername(match[1])) ranges.push({ end: match.index + match[0].length, start: match.index, username: match[1] })
  }
  return ranges
}

// The composer asks for the same body several times a render (reviewer hint, underlines, lookups); it is parsed once.
let last: { markdown: string; ranges: MentionRange[] } | null = null

/** The user mentions in Markdown, with their offsets in it: GitLab's mentions in its text, leaving out code and links. */
export function findMentionRanges(markdown: string): MentionRange[] {
  if (last?.markdown === markdown) return last.ranges
  const ranges: MentionRange[] = []
  const visit = (node: Nodes) => {
    if (node.type === 'link' || node.type === 'linkReference') return
    if (node.type === 'text') {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) return
      // The source rather than the value, so that offsets stay those of the Markdown.
      for (const range of findTextMentionRanges(markdown.slice(start, end))) ranges.push({ ...range, end: start + range.end, start: start + range.start })
      return
    }
    if ('children' in node) for (const child of node.children) visit(child)
  }
  visit(markdownParser.parse(markdown))
  last = { markdown, ranges }
  return ranges
}

/** Whether Markdown mentions the user, as GitLab reads it to make a To-Do; the username's case does not matter. */
export function mentionsUser(markdown: string, username: string): boolean {
  const name = username.toLowerCase()
  return findMentionRanges(markdown).some((range) => range.username.toLowerCase() === name)
}
