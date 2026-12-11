import { useEffect, useMemo, useState } from 'react'

import type { GitLabUser, UsersQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useT } from '../../i18n/useT'
import { matchesMention } from './matchesMention'
import styles from './MentionSuggestions.module.css'
import text from './text.module.css'

export function MentionSuggestions({ id, onSelect, onUsersChange, optionId, participants, search, selectedIndex }: { id: string; onSelect: (user: GitLabUser) => void; onUsersChange: (users: GitLabUser[]) => void; optionId: (index: number) => string; participants: GitLabUser[]; search: string; selectedIndex: number }) {
  const t = useT()
  const { session } = useConnection()
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const trimmed = search.trim()
  const searchesServer = trimmed.length >= 2

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => globalThis.clearTimeout(timer)
  }, [search])

  const query: UsersQuery | null = session && searchesServer && trimmed === debouncedSearch
    ? { kind: 'users', page: 1, search: debouncedSearch }
    : null
  const result = useGitLabQuery<UsersQuery>(session?.id ?? null, query)
  const searched = searchesServer && trimmed === debouncedSearch
  const serverUsers = searched ? (result.data ?? EMPTY_USERS) : EMPTY_USERS
  const users = useMemo(() => {
    const matches = participants.filter((user) => matchesMention(user, trimmed))
    const seen = new Set(matches.map((user) => user.id))
    return [...matches, ...serverUsers.filter((user) => !seen.has(user.id))].slice(0, 8)
  }, [participants, serverUsers, trimmed])

  useEffect(() => {
    onUsersChange(users)
  }, [onUsersChange, users])

  const searching = searchesServer && (!searched || result.loading)
  if (!users.length && !searchesServer) return null
  return (
    <div className={styles.list}>
      {!users.length && searching ? <span className={`${text.caption} ${text.muted} ${styles.message}`} role="status">{t('review.mention.searching')}</span> : null}
      {!users.length && !searching ? <span className={`${text.caption} ${text.muted} ${styles.message}`} role="status">{t('review.mention.none')}</span> : null}
      {/* The editor keeps the focus; ↑/↓ move aria-activedescendant through these options. */}
      <ul aria-label={t('review.mention.label')} className={styles.options} id={id} role="listbox">
        {users.map((user, index) => (
          <li
            aria-selected={index === selectedIndex}
            className={styles.option}
            id={optionId(index)}
            key={user.id}
            onClick={() => onSelect(user)}
            onMouseDown={(event) => event.preventDefault()}
            role="option"
          ><span className={text.body2}>{user.name}</span><span className={`${text.caption} ${text.muted} ${styles.username}`}>@{user.username}</span></li>
        ))}
      </ul>
    </div>
  )
}

const EMPTY_USERS: GitLabUser[] = []
