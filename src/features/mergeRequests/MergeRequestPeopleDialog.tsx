import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Combobox } from '../../ui/Combobox'
import { Field, FieldLabel } from '../../ui/Field'
import place from '../../ui/place.module.css'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { useEffect, useMemo, useState } from 'react'

import { useT } from '../../i18n/useT'
import type { GitLabUser, UsersQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { matchesMention } from './matchesMention'
import { withCleanup } from '../../lib/withCleanup'
import styles from './MergeRequestPeopleDialog.module.css'
import text from './text.module.css'

/** Picks the full list of assignees or reviewers for a merge request. */
export function MergeRequestPeopleDialog({ current, disabled, label, onClose, onSave, open, participants = EMPTY_USERS }: {
  current: GitLabUser[]
  disabled: boolean
  label: string
  onClose: () => void
  onSave: (users: GitLabUser[]) => Promise<boolean>
  open: boolean
  /** People of the MR, offered before typing and matched by any part of their name, ahead of the server search. */
  participants?: GitLabUser[]
}) {
  const t = useT()
  const { session } = useConnection()
  const [selected, setSelected] = useState<GitLabUser[]>(current)
  const [searchText, setSearchText] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const timer = globalThis.setTimeout(() => setDebouncedSearch(searchText.trim()), 350)
    return () => globalThis.clearTimeout(timer)
  }, [searchText])

  const query = useMemo<UsersQuery | null>(() => session && debouncedSearch.length >= 2 ? { kind: 'users', page: 1, search: debouncedSearch } : null, [debouncedSearch, session])
  const result = useGitLabQuery<UsersQuery>(session?.id ?? null, query)
  const trimmed = searchText.trim()
  const serverUsers = trimmed.length >= 2 ? result.data : undefined
  const options = useMemo(() => {
    const matches = participants.filter((user) => matchesMention(user, trimmed))
    const seen = new Set(matches.map((user) => user.id))
    return [...matches, ...(serverUsers ?? EMPTY_USERS).filter((user) => !seen.has(user.id))]
  }, [participants, serverUsers, trimmed])
  const self = session?.user
  const unchanged = sameIds(selected, current)
  const busy = disabled || saving

  const save = async () => {
    if (busy || unchanged) return
    setSaving(true)
    setFailed(false)
    return await withCleanup(async () => {
      if (await onSave(selected)) onClose()
      else setFailed(true)
    }, () => {
      setSaving(false)
    })
  }

  return (
    <Dialog dismissible={!saving} onOpenChange={onClose} open={open}>
      <DialogTitle>{t('mergeRequest.people.title', { label })}</DialogTitle>
      <DialogBody>
        <div className={styles.body}>
          <Field><FieldLabel>{label}</FieldLabel>
            <Combobox<GitLabUser>
              autoFocus
              disabled={busy}
              emptyText={result.error ? t('mergeRequest.people.loadFailed') : trimmed.length < 2 ? t('mergeRequest.people.minLength') : t('mergeRequest.common.noOptions')}
              hideSelected
              isItemEqualToValue={(option, value) => option.id === value.id}
              itemKey={(user) => user.id}
              itemToString={(user) => `${user.name} @${user.username}`}
              items={options}
              loading={result.loading || result.refreshing}
              loadingText={t('mergeRequest.common.searching')}
              multiple
              onInputValueChange={(value) => setSearchText(value)}
              onValueChange={(users) => setSelected(users)}
              placeholder={t('mergeRequest.people.placeholder')}
              renderItem={(user) => <div className={styles.person}><p className={text.body2}>{user.name}</p><span className={`${text.caption} ${text.muted}`}>@{user.username}</span></div>}
              serverFiltered
              value={selected}
            />
          </Field>
          {self && !selected.some((user) => user.id === self.id) ? <Button disabled={busy} onClick={() => setSelected((users) => [...users, self])} className={place.alignStart}>{t('mergeRequest.people.addSelf')}</Button> : null}
          <span className={`${text.caption} ${text.muted}`}>{t('mergeRequest.people.limitNote')}</span>
          {failed ? <Alert tone="error">{t('mergeRequest.people.saveFailed', { label })}</Alert> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || unchanged} onClick={() => void save()} kind="primary">{saving ? t('mergeRequest.people.saving') : t('mergeRequest.people.save')}</Button>
      </DialogActions>
    </Dialog>
  )
}

const EMPTY_USERS: GitLabUser[] = []

function sameIds(left: GitLabUser[], right: GitLabUser[]): boolean {
  return left.length === right.length && left.every((user) => right.some((other) => other.id === user.id))
}
