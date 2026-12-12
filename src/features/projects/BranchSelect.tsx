import { useT } from '../../i18n/useT'
import type { GitLabBranch } from '../../types/gitlab'
import place from '../../ui/place.module.css'
import { Select, SelectItem } from '../../ui/Select'
import styles from './BranchSelect.module.css'

/**
 * The branch a project's code or history is read from; no value is the default branch.
 * The branch list is the 30 most recently updated; a branch chosen earlier stays selectable.
 */
export function BranchSelect({ branches, onChange, value }: { branches: GitLabBranch[] | null; onChange: (ref: string | undefined) => void; value?: string }) {
  const t = useT()
  const defaultBranch = branches?.find((branch) => branch.default)?.name
  const names = (branches ?? []).map((branch) => branch.name)
  if (value && !names.includes(value)) names.unshift(value)
  const defaultLabel = defaultBranch ? t('project.code.defaultBranchNamed', { branch: defaultBranch }) : t('project.code.defaultBranch')
  return <Select className={`${place.noShrink} ${styles.branch}`} label={t('project.code.branch')} onValueChange={(next) => onChange(next || undefined)} renderValue={(selected) => selected || defaultLabel} value={value ?? ''}>
    <SelectItem value="">{defaultLabel}</SelectItem>
    {names.filter((name) => name !== defaultBranch).map((name) => <SelectItem key={name} mono value={name}>{name}</SelectItem>)}
  </Select>
}
