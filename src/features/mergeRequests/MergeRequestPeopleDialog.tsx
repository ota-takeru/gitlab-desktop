import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Combobox } from '../../ui/Combobox'
import { Field, FieldLabel } from '../../ui/Field'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { useMemo, useState } from 'react'

import { useT } from '../../i18n/useT'
import type { GitLabUser, MergeRequest, MrParticipantsQuery, UsersQuery } from '../../types/gitlab'
import { useConnection } from '../connections/connectionContext'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import { useDebouncedValue } from '../shared/useDebouncedValue'
import { matchesMention } from './matchesMention'
import { useAction } from '../../components/useAction'
import { SaveFailure } from './SaveFailure'
import styles from './MergeRequestPeopleDialog.module.css'
import { Body, Hint, Meta } from '../../ui/Text'

/** Picks the full list of assignees or reviewers for a merge request. */
export function MergeRequestPeopleDialog({ current, disabled, error, label, mergeRequest: { iid, projectId }, onClose, onSave, open, participants = EMPTY_USERS, participantsLoading = false, suggested }: {
  current: GitLabUser[]
  disabled: boolean
  /** Why the last write failed, shown once a save from here did. */
  error: string | null
  label: string
  /** Whose people are offered: GitLab names those mentioned or commenting anywhere in it, also in comments not read here. */
  mergeRequest: Pick<MergeRequest, 'iid' | 'projectId'>
  onClose: () => void
  onSave: (users: GitLabUser[]) => Promise<boolean>
  open: boolean
  /** People of the MR known here, offered before typing and matched by any part of their name, ahead of the others. */
  participants?: GitLabUser[]
  /** The comments are still being read, so more people may come. */
  participantsLoading?: boolean
  /** People chosen as the dialog opens, in place of the current ones. */
  suggested?: GitLabUser[]
}) {
  const t = useT()
  const { session } = useConnection()
  const [selected, setSelected] = useState<GitLabUser[]>(suggested ?? current)
  const [searchText, setSearchText] = useState('')
  const { busy: saving, run: runSaving } = useAction()
  const [failed, setFailed] = useState(false)

  // A username may be typed as it is mentioned, also with the full-width sign of a Japanese IME.
  const trimmed = searchText.trim().replace(/^[@\uFF20]/u, '')
  const debouncedSearch = useDebouncedValue(trimmed)

  const query = useMemo<UsersQuery | null>(() => session && debouncedSearch.length >= 2 ? { kind: 'users', page: 1, search: debouncedSearch } : null, [debouncedSearch, session])
  const result = useGitLabQuery<UsersQuery>(session?.id ?? null, query)
  const serverUsers = trimmed.length >= 2 ? result.data : undefined
  const peopleQuery = useMemo<MrParticipantsQuery>(() => ({ iid, kind: 'mrParticipants', projectId }), [iid, projectId])
  // Read at each opening: a comment posted a moment ago may mention the very person to be set.
  const people = useGitLabQuery<MrParticipantsQuery>(session?.id ?? null, peopleQuery, { refetchOnMount: 'always' })
  const self = session?.user
  const options = useMemo(() => {
    // The user is added with the button below instead, as `participants` leaves them out too.
    const others = (people.data ?? EMPTY_USERS).filter((user) => user.id !== self?.id)
    const matches = [...participants, ...others].filter((user) => matchesMention(user, trimmed))
    // Each person once, at their first place.
    return [...new Map([...matches, ...(serverUsers ?? EMPTY_USERS)].map((user) => [user.id, user])).values()]
  }, [participants, people.data, self?.id, serverUsers, trimmed])
  const unchanged = sameIds(selected, current)
  const busy = disabled || saving

  const save = async () => {
    if (busy || unchanged) return
    setFailed(false)
    return await runSaving(async () => {
      if (await onSave(selected)) onClose()
      else setFailed(true)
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
              emptyText={result.error || trimmed.length < 2 && people.error ? t('mergeRequest.people.loadFailed') : trimmed.length < 2 ? t('mergeRequest.people.minLength') : t('mergeRequest.common.noOptions')}
              hideSelected
              isItemEqualToValue={(option, value) => option.id === value.id}
              itemKey={(user) => user.id}
              itemToString={(user) => `${user.name} @${user.username}`}
              items={options}
              loading={query !== null && (result.loading || result.refreshing) || participantsLoading || people.loading || people.refreshing}
              loadingText={t('mergeRequest.common.searching')}
              multiple
              onInputValueChange={(value) => setSearchText(value)}
              onValueChange={(users) => setSelected(users)}
              placeholder={t('mergeRequest.people.placeholder')}
              renderItem={(user) => <div className={styles.person}><Body>{user.name}</Body><Meta>@{user.username}</Meta></div>}
              serverFiltered
              value={selected}
            />
          </Field>
          {people.error || people.snapshot?.nextPage ? <Alert live="polite" tone="warning">{t('mergeRequest.people.someMissing')}</Alert> : null}
          {self && !selected.some((user) => user.id === self.id) ? <Button disabled={busy} onClick={() => setSelected((users) => [...users, self])} className={styles.alignStart}>{t('mergeRequest.people.addSelf')}</Button> : null}
          <Hint as="span">{t('mergeRequest.people.limitNote')}</Hint>
          {failed ? <SaveFailure error={error} label={label} /> : null}
        </div>
      </DialogBody>
      <DialogActions>
        <Button disabled={saving} onClick={onClose}>{t('mergeRequest.common.cancel')}</Button>
        <Button disabled={busy || unchanged} onClick={() => void save()} variant="solid">{saving ? t('mergeRequest.people.saving') : t('mergeRequest.people.save')}</Button>
      </DialogActions>
    </Dialog>
  )
}

const EMPTY_USERS: GitLabUser[] = []

function sameIds(left: GitLabUser[], right: GitLabUser[]): boolean {
  return left.length === right.length && left.every((user) => right.some((other) => other.id === user.id))
}
