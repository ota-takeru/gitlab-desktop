import { queryParams } from '../app/router/navigation'
import { useState } from 'react'

import { Tag } from '../ui/Tag'
import { ClientScreens } from '../app/screens'
import { installFixtureIpc, parseFixtureState } from '../mock/fixtureIpc'
import styles from './FixtureApp.module.css'

// Imported only in development: the real client screens backed by fixture IPC.
export default function FixtureApp({ mode, onModeChange }: { mode: 'light' | 'dark'; onModeChange: () => void }) {
  // Installed during the first render so the client never sees the browser preview runtime.
  const [state] = useState(() => {
    const next = parseFixtureState(queryParams().get('fixture'))
    installFixtureIpc(next)
    return next
  })
  return (
    <>
      <ClientScreens mode={mode} onModeChange={onModeChange} />
      <div className={styles.badge}>
        <Tag label={`固定データ · GitLab未接続 · ${state}`} tone="warning" />
      </div>
    </>
  )
}
