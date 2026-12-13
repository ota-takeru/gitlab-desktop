import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Field, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { useEffect, useRef, useState } from 'react'
import { useT } from '../../i18n/useT'
import { queryGitLab } from '../../lib/gitlab'
import { parseGitLabPageUrl } from '../../lib/gitlabPageUrl'
import { parseMergeRequestUrl } from '../../lib/mergeRequestUrl'
import { useConnection } from '../connections/connectionContext'
import { resolveGitLabPage, type GitLabPageLocation } from '../shared/gitlabPageLocation'
import type { MrRef } from '../shared/personalWorkspace'
import { mergeRequestTarget, type MergeRequestTarget } from '../shared/useOpenMarkdownLink'
import styles from './OpenMergeRequestDialog.module.css'

/** Opens an MR, or a project's overview, branches, MR list, folder or file, from its GitLab URL. */
export function OpenMergeRequestDialog({ open, onClose, onOpen, onOpenPage }: { open: boolean; onClose: () => void; onOpen: (ref: MrRef, target?: MergeRequestTarget) => void; onOpenPage?: (location: GitLabPageLocation) => void }) {
  const t = useT()
  const { session } = useConnection()
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    const invalidate = () => { active.current = false }
    globalThis.addEventListener('gitlab-explicit-logout', invalidate)
    globalThis.addEventListener('gitlab-account-replaced', invalidate)
    return () => { active.current = false; globalThis.removeEventListener('gitlab-explicit-logout', invalidate); globalThis.removeEventListener('gitlab-account-replaced', invalidate) }
  }, [])
  const submit = async () => {
    if (!session || pending) return
    setPending(true); setError('')
    const messages = { pageNotFound: t('mergeRequest.openDialog.pageNotFound'), projectFailed: t('mergeRequest.openDialog.projectFailed') }
    const outcome = await resolveOpenUrl(url, session, Boolean(onOpenPage), () => active.current, messages).then((found) => ({ found }), (caught: unknown) => ({ caught }))
    if (active.current) setPending(false)
    if ('caught' in outcome) {
      if (active.current) setError(outcome.caught instanceof Error ? outcome.caught.message : t('mergeRequest.openDialog.openFailed'))
      return
    }
    const { found } = outcome
    if (!found || !active.current) return
    if (found.kind === 'page') onOpenPage?.(found.location)
    else if (found.target) onOpen(found.ref, found.target)
    else onOpen(found.ref)
    onClose(); setUrl('')
  }
  return <Dialog open={open} dismissible={!pending} onOpenChange={onClose}>
    <DialogTitle>{onOpenPage ? t('mergeRequest.openDialog.titlePage') : t('mergeRequest.openDialog.title')}</DialogTitle>
    <DialogBody><form className={styles.form} id="open-mr-form" onSubmit={(event) => { event.preventDefault(); void submit() }}>
      <Field><FieldLabel>{onOpenPage ? t('mergeRequest.openDialog.urlLabelPage') : t('mergeRequest.openDialog.urlLabel')}</FieldLabel><Input autoFocus disabled={pending} fill onChange={(event) => setUrl(event.target.value)} placeholder={`${session?.instanceUrl ?? 'https://gitlab.example'}/group/project/-/merge_requests/123`} value={url} /></Field>
      {error ? <Alert tone="error">{error}</Alert> : null}
    </form></DialogBody>
    <DialogActions><Button disabled={pending} onClick={onClose}>{t('mergeRequest.common.close')}</Button><Button disabled={!session || !url.trim() || pending} form="open-mr-form" type="submit" kind="primary">{pending ? t('mergeRequest.common.checking') : t('mergeRequest.openDialog.submit')}</Button></DialogActions>
  </Dialog>
}

type OpenUrlTarget = { kind: 'page'; location: GitLabPageLocation } | { kind: 'mergeRequest'; ref: MrRef; target: MergeRequestTarget | null }

/** What a pasted URL opens; null once the dialog no longer waits for it. Throws, with a message to show, when it opens nothing. */
async function resolveOpenUrl(url: string, session: { id: string; instanceUrl: string }, withPages: boolean, isActive: () => boolean, messages: { pageNotFound: string; projectFailed: string }): Promise<OpenUrlTarget | null> {
  const page = withPages && !/\/-\/merge_requests\/\d/u.test(url) ? parseGitLabPageUrl(url, session.instanceUrl) : null
  if (page) {
    const location = await resolveGitLabPage(session.id, page, isActive)
    if (!isActive()) return null
    if (!location) throw new Error(messages.pageNotFound)
    return { kind: 'page', location }
  }
  const parsed = parseMergeRequestUrl(url, session.instanceUrl)
  const result = await queryGitLab({ sessionId: session.id, mode: 'network', query: { kind: 'project', path: parsed.path } })
  if (!result?.data.id) throw new Error(messages.projectFailed)
  return { kind: 'mergeRequest', ref: { projectId: result.data.id, iid: parsed.iid }, target: mergeRequestTarget(parsed) }
}
