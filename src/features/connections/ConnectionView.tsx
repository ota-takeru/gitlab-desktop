import CheckCircleOutlineRoundedIcon from '../../ui/icons/CheckCircleOutlineRounded'
import KeyRoundedIcon from '../../ui/icons/KeyRounded'
import LaunchRoundedIcon from '../../ui/icons/LaunchRounded'
import LoginRoundedIcon from '../../ui/icons/LoginRounded'
import LogoutRoundedIcon from '../../ui/icons/LogoutRounded'
import RefreshRoundedIcon from '../../ui/icons/RefreshRounded'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'
import place from '../../ui/place.module.css'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Radio, RadioGroup } from '../../ui/Radio'
import { Field, FieldDescription, FieldLabel } from '../../ui/Field'
import { Input } from '../../ui/Input'
import { useState } from 'react'

import { useConfirm } from '../../components/feedbackContext'
import { listGlabConnections, normalizeGitLabError, openTokenCreationPage, type ConnectGitLabInput } from '../../lib/gitlab'
import { useT } from '../../i18n/useT'
import { useAutoUpdateSafety } from '../shared/autoUpdateSafetyContext'
import { useConnection } from './connectionContext'
import { normalizeInstanceInput, readLastInstanceUrl, sameInstance } from './lastInstance'
import { Row } from '../../components/Row'
import { withCleanup } from '../../lib/withCleanup'
import { hairline } from '../../ui/lines'
import { firstLine } from '../../ui/rows'
import text from '../mergeRequests/text.module.css'
import styles from './ConnectionView.module.css'

export function ConnectionView({ compact = false }: { compact?: boolean }) {
  const { connect, connectFromGlab, disconnect, error, reauthRequired, refreshToken, restore, restoreFailed, session, status } = useConnection()
  const confirm = useConfirm()
  const t = useT()
  const { setUnsafe: setPatUnsafe } = useAutoUpdateSafety('pat-form')
  const [url, setUrl] = useState(() => reauthRequired?.instanceUrl ?? readLastInstanceUrl() ?? 'https://gitlab.com')
  const [token, setToken] = useState('')
  const [tokenFormOpen, setTokenFormOpen] = useState(false)
  const [tokenLinkStatus, setTokenLinkStatus] = useState<string | null>(null)
  const [validation, setValidation] = useState<string | null>(null)
  const [glabDialogOpen, setGlabDialogOpen] = useState(false)
  const [glabTargets, setGlabTargets] = useState<string[]>([])
  const [selectedGlabTarget, setSelectedGlabTarget] = useState('')
  const [glabListLoading, setGlabListLoading] = useState(false)
  const [glabConnecting, setGlabConnecting] = useState(false)
  const [glabListError, setGlabListError] = useState<string | null>(null)
  const [glabNoConnections, setGlabNoConnections] = useState(false)
  const [glabConnectAttempted, setGlabConnectAttempted] = useState(false)

  const handleSubmit = async () => {
    const normalizedUrl = normalizeInstanceInput(url)
    if (!isHttpsUrl(normalizedUrl)) {
      setValidation(t('connection.connect.urlInvalid'))
      return
    }
    if (!token.trim()) {
      setValidation(t('connection.token.required'))
      return
    }
    setValidation(null)
    const input: ConnectGitLabInput = { token: token.trim(), url: normalizedUrl }
    return await withCleanup(async () => {
      // The expired account's own instance reconnects in place, keeping its unsent input.
      if (reauthRequired && sameInstance(normalizedUrl, reauthRequired.instanceUrl)) await refreshToken(input.token)
      else await connect(input)
    }, () => {
      // The PAT is only a transient form value. Clear it regardless of the
      // result so failures cannot leave a secret in the DOM longer than needed.
      setToken('')
      setPatUnsafe(false)
    })
  }

  const handleOpenGlabDialog = async () => {
    setValidation(null)
    setGlabDialogOpen(true)
    setGlabTargets([])
    setSelectedGlabTarget('')
    setGlabListError(null)
    setGlabNoConnections(false)
    setGlabConnectAttempted(false)
    setGlabListLoading(true)
    return await withCleanup(async () => {
      try {
        const savedUrls = await listGlabConnections()
        const safeTargets = Array.from(new Set(savedUrls.filter(isSafeGlabUrl)))
        setGlabTargets(safeTargets)
        if (safeTargets.length === 1) setSelectedGlabTarget(safeTargets[0])
        if (savedUrls.length === 0) setGlabNoConnections(true)
        else if (safeTargets.length === 0) setGlabListError(t('connection.glab.noHttps'))
      } catch {
        setGlabListError(t('connection.glab.readFailed'))
      }
    }, () => {
      setGlabListLoading(false)
    })
  }

  const handleGlabConnect = async () => {
    if (!glabTargets.includes(selectedGlabTarget) || !isSafeGlabUrl(selectedGlabTarget)) {
      setGlabListError(t('connection.glab.selectRequired'))
      return
    }
    setValidation(null)
    setGlabConnectAttempted(true)
    setGlabConnecting(true)
    return await withCleanup(async () => {
      const connected = await connectFromGlab(selectedGlabTarget)
      if (connected) setGlabDialogOpen(false)
    }, () => {
      // Keep the manual PAT transient even when the glab lookup fails. This
      // also removes the unsafe-update guard if the user entered a PAT first.
      setToken('')
      setPatUnsafe(false)
      setGlabConnecting(false)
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

  const handleTokenRefresh = async () => {
    if (!token.trim()) {
      setValidation(t('connection.token.required'))
      return
    }
    setValidation(null)
    return await withCleanup(async () => {
      if (await refreshToken(token.trim())) setTokenFormOpen(false)
    }, () => {
      setToken('')
      setPatUnsafe(false)
    })
  }

  // GitLab's own page for a new token, also before connecting. Rust validates
  // the instance like a connection URL and opens only that page.
  const openTokenPage = async (instanceUrl: string) => {
    const normalized = normalizeInstanceInput(instanceUrl)
    if (!isHttpsUrl(normalized)) {
      setTokenLinkStatus(t('connection.token.urlFirst'))
      return
    }
    try {
      await openTokenCreationPage(normalized)
      setTokenLinkStatus(null)
    } catch (error) {
      setTokenLinkStatus(normalizeGitLabError(error).message)
    }
  }
  const tokenPageLink = (instanceUrl: string) => <>
    <Button onClick={() => void openTokenPage(instanceUrl)} className={place.alignStart} icon={<LaunchRoundedIcon />}>{t('connection.token.create')}</Button>
    {tokenLinkStatus ? <span className={`${text.caption} ${text.muted} ${text.breakAnywhere}`} role="status">{tokenLinkStatus}</span> : null}
  </>

  if (session) {
    return (
      <section aria-labelledby="gitlab-connection-title">
        <div className={compact ? styles.compact : undefined}>
          <div className={styles.stack}>
            <Row align="top" className={styles.connected} gap={12}>
              <Row align="top" className={styles.instance} gap={8}>
                <div className={firstLine('body1')}><CheckCircleOutlineRoundedIcon color="success" /></div>
                <div className={styles.instanceText}>
                  <h3 className={`${text.body1} ${text.bold}`} id="gitlab-connection-title">
                    {t('connection.connected.title')}
                  </h3>
                  <p className={`${text.body2} ${text.muted} ${text.truncate}`} title={session.instanceUrl}>
                    {session.instanceUrl}
                  </p>
                </div>
              </Row>
              <Row className={firstLine('body1')} gap={8}>
                <Button disabled={status === 'checking' || tokenFormOpen} onClick={() => { setValidation(null); setTokenFormOpen(true) }} icon={<KeyRoundedIcon />} kind="secondary">
                  {t('connection.token.update')}
                </Button>
                <Button kind="secondary" danger disabled={status === 'checking'} onClick={() => void handleDisconnect()} icon={<LogoutRoundedIcon />}>
                  {t('connection.disconnect.button')}
                </Button>
              </Row>
            </Row>
            {tokenFormOpen ? <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); void handleTokenRefresh() }}>
              <p className={`${text.body2} ${text.muted}`}>{t('connection.token.updateDescription', { username: session.user.username })}</p>
              {validation ? <Alert onClose={() => setValidation(null)} tone="warning">{validation}</Alert> : null}
              <Field><FieldLabel>{t('connection.token.newLabel')}</FieldLabel><Input autoComplete="off" autoFocus fill onChange={(event) => { setToken(event.target.value); setPatUnsafe(Boolean(event.target.value)) }} type="password" value={token} /><FieldDescription>{t('connection.token.scopeHint')}</FieldDescription></Field>
              {tokenPageLink(session.instanceUrl)}
              <Row className={styles.formActions} gap={8}>
                <Button disabled={status === 'checking'} onClick={() => { setToken(''); setPatUnsafe(false); setValidation(null); setTokenFormOpen(false) }}>{t('connection.cancel')}</Button>
                <Button disabled={status === 'checking'} type="submit" kind="primary">{status === 'checking' ? t('connection.token.updating') : t('connection.token.update')}</Button>
              </Row>
            </form> : null}
            <hr className={`${hairline('top')} ${styles.divider}`} />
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
      <div className={compact ? styles.compact : undefined}>
        <div className={styles.stack}>
          <Row align="top" gap={8}>
            <div className={firstLine('body1')}><LoginRoundedIcon color="primary" /></div>
            <div>
              <h3 className={`${text.body1} ${text.bold}`} id="gitlab-connection-title">
                {reauthRequired ? t('connection.reauth.title') : t('connection.connect.title')}
              </h3>
              <p className={`${text.body2} ${text.muted}`}>
                {reauthRequired
                  ? reauthRequired.username ? t('connection.reauth.descriptionUser', { username: reauthRequired.username }) : t('connection.reauth.descriptionSaved')
                  : t('connection.connect.description')}
              </p>
            </div>
          </Row>
          {status === 'unsupported' ? (
            <Alert tone="warning">{t('connection.connect.unsupported')}</Alert>
          ) : null}
          {validation ? <Alert onClose={() => setValidation(null)} tone="warning">{validation}</Alert> : null}
          {error && !glabDialogOpen ? <ConnectionError error={error.message} /> : null}
          <form className={styles.form} noValidate onSubmit={(event) => { event.preventDefault(); void handleSubmit() }}>
            <Button
              disabled={status === 'checking' || status === 'unsupported' || glabListLoading || glabConnecting}
              onClick={() => void handleOpenGlabDialog()}
              icon={<LoginRoundedIcon />}
              kind="secondary" className={place.alignStart}
            >
              {glabListLoading ? t('connection.glab.checking') : t('connection.glab.connect')}
            </Button>
            <span className={`${text.caption} ${text.muted}`}>{t('connection.glab.hint')}</span>
            <hr className={`${hairline('top')} ${styles.divider}`} />
            <p className={`${text.body2} ${text.bold}`}>{t('connection.connect.withToken')}</p>
            <Field><FieldLabel>{t('connection.connect.urlLabel')}</FieldLabel><Input fill onChange={(event) => setUrl(event.target.value)} value={url} /><FieldDescription>{t('connection.connect.urlHint')}</FieldDescription></Field>
            <Field><FieldLabel>{t('connection.token.label')}</FieldLabel><Input fill autoComplete="off" onChange={(event) => { setToken(event.target.value); setPatUnsafe(Boolean(event.target.value)) }} type="password" value={token} /><FieldDescription>{t('connection.token.scopeHint')}</FieldDescription></Field>
            {tokenPageLink(url)}
            <span className={`${text.caption} ${text.muted}`}>{t('connection.connect.storage')}</span>
            <div className={styles.submitActions}>
              {/* Only a failed restore can succeed on retry; without a saved connection there is nothing to restore. */}
              {restoreFailed ? <Button disabled={status === 'checking'} onClick={() => void restore()} icon={<RefreshRoundedIcon />}>
                {t('connection.connect.retryRestore')}
              </Button> : null}
              <Button disabled={status === 'checking' || status === 'unsupported'} icon={<LoginRoundedIcon />} type="submit" kind="primary">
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
            <p className={`${text.body2} ${text.muted}`}>{t('connection.glab.dialogDescription')}</p>
            {glabListLoading ? <p aria-live="polite" className={`${text.body2} ${text.muted}`} role="status">{t('connection.glab.loading')}</p> : null}
            {glabNoConnections ? <Alert tone="info">{t('connection.glab.none')}</Alert> : null}
            {glabListError ? <Alert tone="warning">{glabListError}</Alert> : null}
            {glabTargets.length > 0 ? <RadioGroup
              label={t('connection.glab.targetsLabel')}
              onValueChange={setSelectedGlabTarget}
              value={selectedGlabTarget}
            >
              {glabTargets.map((target) => <Radio disabled={glabConnecting} key={target} label={target} value={target} />)}
            </RadioGroup> : null}
            {glabConnectAttempted && error ? <ConnectionError error={error.message} /> : null}
          </div>
        </DialogBody>
        <DialogActions>
          <Button disabled={glabConnecting} onClick={() => setGlabDialogOpen(false)}>{t('connection.cancel')}</Button>
          <Button
            disabled={!selectedGlabTarget || glabListLoading || glabConnecting || status === 'checking'}
            onClick={() => void handleGlabConnect()}
            kind="primary"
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
      <span className={`${text.caption} ${text.muted}`}>{label}</span>
      <p className={`${text.body2} ${text.truncate}`} title={value}>{value}</p>
    </div>
  )
}

function ConnectionError({ error }: { error: string }) {
  return <Alert tone="error">{error}</Alert>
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
