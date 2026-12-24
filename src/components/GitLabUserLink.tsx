import { TextLink } from '../ui/TextLink'
import { Fragment, type ReactNode } from 'react'

import { currentLocale } from '../i18n/i18n'
import type { GitLabUser } from '../types/gitlab'
import { useMarkdownLinks } from './markdownLinksContext'

/** User identities and Markdown mentions share the app's profile navigation. */
export function GitLabUserLink({ children, user }: { children?: ReactNode; user: GitLabUser }) {
  const { instanceUrl, open } = useMarkdownLinks()
  const label = children ?? user.name
  if (!instanceUrl || !user.username) return <>{label}</>
  const href = `${instanceUrl.replace(/\/+$/u, '')}/${encodeURIComponent(user.username)}`
  return <TextLink external href={href} onClick={open ? (event) => { event.preventDefault(); event.stopPropagation(); open(href) } : undefined} title={`${user.name} @${user.username}`} tone="inherit">{label}</TextLink>
}

/** Several people in one sentence, joined as the language joins a list, each name its own link. */
export function GitLabUserLinks({ users }: { users: GitLabUser[] }) {
  // The list is made of the places of the users, so that each name in it is found again.
  const parts = new Intl.ListFormat(currentLocale(), { type: 'conjunction' }).formatToParts(users.map((_, index) => String(index)))
  return <>{parts.map((part, index) => <Fragment key={index}>{part.type === 'element' ? <GitLabUserLink user={users[Number(part.value)]} /> : part.value}</Fragment>)}</>
}
