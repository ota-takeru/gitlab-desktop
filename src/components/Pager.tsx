import { Button } from '../ui/Button'

import { useT } from '../i18n/useT'
import { Meta } from '../ui/Text'
import { Row } from '../ui/Row'
import styles from './Pager.module.css'

interface PagerProps {
  page: number
  hasPrevious: boolean
  hasNext: boolean
  onPrevious: () => void
  onNext: () => void
  disabled?: boolean
  /** Optional summary on the left, for example 「12件取得」. */
  summary?: string
}

/** Server-page navigation shared by list screens. Hidden when there is only one page. */
export function Pager({ page, hasPrevious, hasNext, onPrevious, onNext, disabled = false, summary }: PagerProps) {
  const t = useT()
  if (!hasPrevious && !hasNext && !summary) return null
  return (
    <Row as="nav" aria-label={t('common.pager.label')} gap={4} className={styles.pager}>
      {summary ? <Meta className={styles.summary}>{summary}</Meta> : null}
      {hasPrevious || hasNext ? <>
        <Button disabled={disabled || !hasPrevious} onClick={onPrevious}>{t('common.pager.previous')}</Button>
        <Meta className={styles.page}>{t('common.pager.page', { page })}</Meta>
        <Button disabled={disabled || !hasNext} onClick={onNext}>{t('common.pager.next')}</Button>
      </> : null}
    </Row>
  )
}
