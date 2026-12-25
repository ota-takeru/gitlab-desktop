import { useT } from '../../i18n/useT'
import { Alert } from '../../ui/Alert'

/** Why an edit dialog's save did not go through, beside the choice it keeps. */
export function SaveFailure({ error, label }: { error: string | null; label: string }) {
  const t = useT()
  return <Alert tone="danger">{error ?? t('mergeRequest.people.saveFailed', { label })}</Alert>
}
