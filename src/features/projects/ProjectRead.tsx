import type { ReactNode } from 'react'
import { ReadView } from '../../components/ReadView'
import type { ReadState } from '../../components/read'
import layout from './layout.module.css'
import { Alert } from '../../ui/Alert'
import { Button } from '../../ui/Button'

import { useT } from '../../i18n/useT'

interface ProjectReadProps {
  state: ReadState<unknown> & { refresh: () => void }
  failed?: string
  refreshFailed: string
  children?: ReactNode
}

export function ProjectRead({ state, failed, refreshFailed, children }: ProjectReadProps) {
  const t = useT()
  const retry = <Button disabled={state.refreshing} tone="neutral" onClick={state.refresh}>{t('project.retry')}</Button>
  return <ReadView state={state}
    failed={error => <Alert action={retry} tone="danger" className={layout.paneAlert}>{failed ?? error.message}</Alert>}
    warning={() => <Alert action={retry} tone="warning" className={layout.paneAlert}>{refreshFailed}</Alert>}>
    {() => children}
  </ReadView>
}
