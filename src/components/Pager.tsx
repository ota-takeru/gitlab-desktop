import { Button } from '../ui/Button'

import { useT } from '../i18n/useT'
import { Row } from './Row'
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
    <Row component="nav" aria-label={t('common.pager.label')} spacing={0.5} className={styles.row1}>
      {summary ? <span className={styles.text1}>{summary}</span> : null}
      {hasPrevious || hasNext ? <>
        <Button disabled={disabled || !hasPrevious} onClick={onPrevious}>{t('common.pager.previous')}</Button>
        <span className={styles.text2}>{t('common.pager.page', { page })}</span>
        <Button disabled={disabled || !hasNext} onClick={onNext}>{t('common.pager.next')}</Button>
      </> : null}
    </Row>
  )
}
