import { RelativeTime } from '../../components/RelativeTime'
import { useT } from '../../i18n/useT'
import { useRecentFailures } from '../../lib/recentFailures'
import { Row } from '../../ui/Row'
import { Body, Code, Hint, Meta } from '../../ui/Text'
import styles from './FailureList.module.css'

/** Why requests and saves failed since the app was opened: what a message such as "could not connect" leaves out. */
export function FailureList() {
  const t = useT()
  const failures = useRecentFailures()
  return <div className={styles.failures}>
    <Hint size="md">{t('settings.failures.hint')}</Hint>
    {failures.length ? <ul aria-label={t('settings.failures.title')} className={styles.list}>
      {failures.map((failure) => <li key={failure.id}>
        <Row gap={8}>
          <RelativeTime value={failure.at} />
          {failure.count > 1 ? <Meta>{t('settings.failures.repeated', { count: failure.count })}</Meta> : null}
        </Row>
        <Body>{failure.message}</Body>
        <Code className={styles.detail}>{failure.detail}</Code>
      </li>)}
    </ul> : <Body tone="muted">{t('settings.failures.empty')}</Body>}
  </div>
}
