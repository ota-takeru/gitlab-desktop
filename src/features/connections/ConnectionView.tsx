import iconStyles from '../../ui/icon.module.css'
import CheckCircleOutlineRoundedIcon from '../../ui/icons/CheckCircleOutlineRounded'
import KeyRoundedIcon from '../../ui/icons/KeyRounded'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import LoginRoundedIcon from '../../ui/icons/LoginRounded'
import LogoutRoundedIcon from '../../ui/icons/LogoutRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Radio, RadioGroup } from '../../ui/Radio'
import { Field, FieldDescription, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { useState } from 'react'

import { useConfirm } from '../../components/feedbackContext'
import { listGlabConnections, normalizeGitLabError, openTokenCreationPage, setAsideDamagedStorage, type ConnectGitLabInput } from '../../lib/gitlab'
import { useT } from '../../i18n/useT'
import { useInputSafety } from '../../components/useAction'
import { useConnection } from './connectionContext'
import { normalizeInstanceInput, readLastInstanceUrl, sameInstance } from './lastInstance'
import { Media, Row } from '../../ui/Row'
import { withCleanup } from '../../lib/withCleanup'
import { useActionResult } from '../../components/useActionResult'
import { Divider } from '../../ui/Surface'
import { Body, Hint, ItemTitle, StatusText, TermLabel, TermValue } from '../../ui/Text'
import styles from './ConnectionView.module.css'

export function ConnectionView() {
  const { connect, connectFromGlab, disconnect, error, reauthRequired, refreshToken, restore, restoreFailed, session, status } = useConnection()
  const confirm = useConfirm()
  const t = useT()
  const setPatUnsafe = useInputSafety('pat-form')
  const [url, setUrl] = useState(() => reauthRequired?.instanceUrl ?? readLastInstanceUrl() ?? 'https://gitlab.com')
  const [token, setToken] = useState('')
  const [tokenFormOpen, setTokenFormOpen] = useState(false)
  const link = useActionResult<string | null>()
  const startOver = useActionResult<string | null>()
  const [glabDialogOpen, setGlabDialogOpen] = useState(false)
  const [targetChoice, setSelectedGlabTarget] = useState('')
  const list = useActionResult<{ targets: string[]; error?: string }>()
  const auth = useActionResult<'invalidUrl' | 'missingToken' | 'invalidTarget' | 'glabFailed' | null>()
  const glabTargets = list.result?.targets ?? []
  const selectedGlabTarget = targetChoice || (glabTargets.length === 1 ? glabTargets[0] : '')
  const glabListLoading = list.busy
  const glabConnecting = auth.active === 'glab'
  const glabNoConnections = list.result && !list.result.error && !glabTargets.length
  const glabListError = auth.result === 'invalidTarget' ? t('connection.glab.selectRequired') : list.result?.error
  const validation = auth.result === 'invalidUrl' ? t('connection.connect.urlInvalid')
    : auth.result === 'missingToken' ? t('connection.token.required') : null

  // A valid attempt always consumes the PAT, including failed glab imports.
  const withTransientToken = (attempt: () => Promise<unknown>) => withCleanup(attempt, () => {
    setToken('')
    setPatUnsafe(false)
  })
  // Connecting as another account erases what the saved one has not sent.
  const confirmReplacement = async () => !reauthRequired && !restoreFailed || await confirm({
    confirmLabel: t('connection.connect.submit'),
    destructive: true,
    message: t('connection.replace.message'),
    title: t('connection.replace.title'),
  })
  const handleStartOver = async () => {
    if (!await confirm({ confirmLabel: t('connection.damaged.confirm'), destructive: true, message: t('connection.damaged.message'), title: t('connection.damaged.title') })) return
    return startOver.run({
      id: 'startOver',
      run: async () => {
        try {
          await setAsideDamagedStorage()
        } catch (error) {
          return normalizeGitLabError(error).message
        }
        await restore()
        return null
      },
    })
  }
  const handleSubmit = () => {
    auth.clear()
    return auth.run({
      id: 'connect',
      run: async () => {
        const normalizedUrl = normalizeInstanceInput(url)
        if (!isHttpsUrl(normalizedUrl)) return 'invalidUrl'
        if (!token.trim()) return 'missingToken'
        const input: ConnectGitLabInput = { token: token.trim(), url: normalizedUrl }
        // Reconnect the expired account in place and retain its unsent input.
        const inPlace = reauthRequired && sameInstance(normalizedUrl, reauthRequired.instanceUrl)
        if (!inPlace && !await confirmReplacement()) return null
        await withTransientToken(() => inPlace ? refreshToken(input.token) : connect(input))
        return null
      },
    })
  }

  const handleOpenGlabDialog = () => {
    auth.clear()
    setGlabDialogOpen(true)
    setSelectedGlabTarget('')
    list.clear()
    return list.run({
      id: 'listGlabConnections',
      run: async () => {
        try {
          const savedUrls = await listGlabConnections()
          const targets = Array.from(new Set(savedUrls.filter(isSafeGlabUrl)))
          if (targets.length) return { targets }
          if (!savedUrls.length) return { targets }
          return { targets, error: t('connection.glab.noHttps') }
        } catch {
          return { targets: [], error: t('connection.glab.readFailed') }
        }
      },
    })
  }

  const handleGlabConnect = () => {
    auth.clear()
    return auth.run({
      id: 'glab',
      run: async () => {
        if (!glabTargets.includes(selectedGlabTarget) || !isSafeGlabUrl(selectedGlabTarget)) return 'invalidTarget'
        if (!await confirmReplacement()) return null
        const connected = await withTransientToken(() => connectFromGlab(selectedGlabTarget))
        if (!connected) return 'glabFailed'
        setGlabDialogOpen(false)
        return null
      },
    })
  }

  const handleDisconnect = async () => {
    const confirmed = await confirm({
      confirmLabel: t('connection.disconnect.confirm'),
      destructive: true,
      message: t('connection.disconnect.message'),
      title: t('connection.disconnect.title'),
    })
    if (confirmed) void disconnect()
  }

  const handleTokenRefresh = () => {
    auth.clear()
    return auth.run({
      id: 'refreshToken',
      run: async () => {
        if (!token.trim()) return 'missingToken'
        if (await withTransientToken(() => refreshToken(token.trim()))) setTokenFormOpen(false)
        return null
      },
    })
  }

  // Rust validates the instance URL and opens only GitLab's token page.
  const openTokenPage = (instanceUrl: string) => link.run({
    id: 'openTokenPage',
    run: async () => {
      const normalized = normalizeInstanceInput(instanceUrl)
      if (!isHttpsUrl(normalized)) return t('connection.token.urlFirst')
      try {
        await openTokenCreationPage(normalized)
        return null
      } catch (error) {
        return normalizeGitLabError(error).message
      }
    },
  })
  const tokenPageLink = (instanceUrl: string) => <>
    <Button onClick={() => void openTokenPage(instanceUrl)} className={styles.alignStart} icon={<LaunchRoundedIcon />}>{t('connection.token.create')}</Button>
    {link.result ? <StatusText as="span" role="status" size="sm" wrap="anywhere">{link.result}</StatusText> : null}
  </>

  if (session) {
    return (
      <section aria-labelledby="gitlab-connection-title">
        <div>
          <div className={styles.stack}>
            <Row align="top" className={styles.connected} gap={12}>
              <Row align="top" className={styles.instance} gap={8}>
                <Media line="lead"><CheckCircleOutlineRoundedIcon className={`${iconStyles.xl} ${iconStyles.success}`} /></Media>
                <div className={styles.instanceText}>
                  <ItemTitle as="h3" id="gitlab-connection-title" size="lead">
                    {t('connection.connected.title')}
                  </ItemTitle>
                  <Body title={session.instanceUrl} tone="muted" truncate>
                    {session.instanceUrl}
                  </Body>
                </div>
              </Row>
              <Media line="lead" gap={8}>
                <Button disabled={status === 'checking' || tokenFormOpen} onClick={() => { auth.clear(); setTokenFormOpen(true) }} icon={<KeyRoundedIcon />} variant="outline">
                  {t('connection.token.update')}
                </Button>
                <Button variant="outline" tone="danger" disabled={status === 'checking'} onClick={() => void handleDisconnect()} icon={<LogoutRoundedIcon />}>
                  {t('connection.disconnect.button')}
                </Button>
              </Media>
            </Row>
            {tokenFormOpen ? <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); void handleTokenRefresh() }}>
              <Hint size="md">{t('connection.token.updateDescription', { username: session.user.username })}</Hint>
              {validation ? <Alert onClose={() => auth.clear()} tone="warning">{validation}</Alert> : null}
              <Field><FieldLabel>{t('connection.token.newLabel')}</FieldLabel><Input autoComplete="off" autoFocus onValueChange={(value) => { setToken(value); setPatUnsafe(Boolean(value)) }} type="password" value={token} /><FieldDescription>{t('connection.token.scopeHint')}</FieldDescription></Field>
              {tokenPageLink(session.instanceUrl)}
              <Row className={styles.formActions} gap={8}>
                <Button disabled={status === 'checking'} onClick={() => { setToken(''); setPatUnsafe(false); auth.clear(); setTokenFormOpen(false) }}>{t('connection.cancel')}</Button>
                <Button disabled={status === 'checking'} type="submit" variant="solid">{status === 'checking' ? t('connection.token.updating') : t('connection.token.update')}</Button>
              </Row>
            </form> : null}
            <Divider className={styles.divider} />
            <div className={styles.values}>
              <ConnectionValue label={t('connection.connected.user')} value={`@${session.user.username}`} />
              <ConnectionValue label={t('connection.connected.name')} value={session.user.name} />
              <ConnectionValue label={t('connection.connected.version')} value={session.serverVersion ?? t('connection.connected.versionUnavailable')} />
            </div>
            {error ? <ConnectionError error={error.message} /> : null}
          </div>
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="gitlab-connection-title">
      <div>
        <div className={styles.stack}>
          <Row align="top" gap={8}>
            <Media line="lead"><LoginRoundedIcon className={`${iconStyles.xl} ${iconStyles.primary}`} /></Media>
            <div>
              <ItemTitle as="h3" id="gitlab-connection-title" size="lead">
                {reauthRequired ? t('connection.reauth.title') : t('connection.connect.title')}
              </ItemTitle>
              <Hint size="md">
                {reauthRequired
                  ? reauthRequired.username ? t('connection.reauth.descriptionUser', { username: reauthRequired.username }) : t('connection.reauth.descriptionSaved')
                  : t('connection.connect.description')}
              </Hint>
            </div>
          </Row>
          {status === 'unsupported' ? (
            <Alert tone="warning">{t('connection.connect.unsupported')}</Alert>
          ) : null}
          {validation ? <Alert onClose={() => auth.clear()} tone="warning">{validation}</Alert> : null}
          {error && !glabDialogOpen ? <ConnectionError error={error.message} /> : null}
          {startOver.result ? <ConnectionError error={startOver.result} /> : null}
          <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}>
            <Button
              disabled={status === 'checking' || status === 'unsupported' || glabListLoading || glabConnecting}
              onClick={() => void handleOpenGlabDialog()}
              icon={<LoginRoundedIcon />}
              variant="outline" className={styles.alignStart}
            >
              {glabListLoading ? t('connection.glab.checking') : t('connection.glab.connect')}
            </Button>
            <Hint as="span">{t('connection.glab.hint')}</Hint>
            <Divider className={styles.divider} />
            <ItemTitle size="sm">{t('connection.connect.withToken')}</ItemTitle>
            <Field><FieldLabel>{t('connection.connect.urlLabel')}</FieldLabel><Input onValueChange={setUrl} value={url} /><FieldDescription>{t('connection.connect.urlHint')}</FieldDescription></Field>
            <Field><FieldLabel>{t('connection.token.label')}</FieldLabel><Input autoComplete="off" onValueChange={(value) => { setToken(value); setPatUnsafe(Boolean(value)) }} type="password" value={token} /><FieldDescription>{t('connection.token.scopeHint')}</FieldDescription></Field>
            {tokenPageLink(url)}
            <Hint as="span">{t('connection.connect.storage')}</Hint>
            <div className={styles.submitActions}>
              {/* Only a failed restore can succeed on retry; without a saved connection there is nothing to restore. */}
              {error?.code === 'STORAGE_DAMAGED' ? <Button disabled={status === 'checking' || startOver.busy} onClick={() => void handleStartOver()} variant="outline">
                {t('connection.damaged.button')}
              </Button> : null}
              {restoreFailed ? <Button disabled={status === 'checking'} onClick={() => void restore()} icon={<RefreshRoundedIcon />}>
                {t('connection.connect.retryRestore')}
              </Button> : null}
              <Button disabled={status === 'checking' || status === 'unsupported'} icon={<LoginRoundedIcon />} type="submit" variant="solid">
                {status === 'checking' ? t('connection.connect.connecting') : t('connection.connect.submit')}
              </Button>
            </div>
          </form>
        </div>
      </div>
      <Dialog
        onOpenChange={() => { if (!glabConnecting) setGlabDialogOpen(false) }}
        open={glabDialogOpen}
      >
        <DialogTitle>{t('connection.glab.dialogTitle')}</DialogTitle>
        <DialogBody dividers>
          <div className={styles.glabTargets}>
            <Hint size="md">{t('connection.glab.dialogDescription')}</Hint>
            {glabListLoading ? <StatusText aria-live="polite" role="status">{t('connection.glab.loading')}</StatusText> : null}
            {glabNoConnections ? <Alert tone="info">{t('connection.glab.none')}</Alert> : null}
            {glabListError ? <Alert tone="warning">{glabListError}</Alert> : null}
            {glabTargets.length > 0 ? <RadioGroup
              label={t('connection.glab.targetsLabel')}
              onValueChange={setSelectedGlabTarget}
              value={selectedGlabTarget}
            >
              {glabTargets.map((target) => <Radio disabled={glabConnecting} key={target} value={target}>{target}</Radio>)}
            </RadioGroup> : null}
            {auth.result === 'glabFailed' && error ? <ConnectionError error={error.message} /> : null}
          </div>
        </DialogBody>
        <DialogActions>
          <Button disabled={glabConnecting} onClick={() => setGlabDialogOpen(false)}>{t('connection.cancel')}</Button>
          <Button
            disabled={!selectedGlabTarget || glabListLoading || glabConnecting || status === 'checking'}
            onClick={() => void handleGlabConnect()}
            variant="solid"
          >
            {glabConnecting ? t('connection.connect.connecting') : t('connection.glab.connectTarget')}
          </Button>
        </DialogActions>
      </Dialog>
    </section>
  )
}

function ConnectionValue({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.value}>
      <TermLabel as="span">{label}</TermLabel>
      <TermValue as="p" title={value} truncate>{value}</TermValue>
    </div>
  )
}

function ConnectionError({ error }: { error: string }) {
  return <Alert tone="danger">{error}</Alert>
}

function isHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function isSafeGlabUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
  } catch {
    return false
  }
}
