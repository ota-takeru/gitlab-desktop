import { useMemo, useState } from 'react'

import { useT } from '../../i18n/useT'
import type { BranchesQuery } from '../../types/gitlab'
import { SearchSelect, type SearchSelectOption } from '../../ui/SearchSelect'
import { useConnection } from '../connections/connectionContext'
import { useDebouncedValue } from '../shared/useDebouncedValue'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import styles from './BranchSelect.module.css'

/**
 * The branch a project's code or history is read from; no value is the default branch. The list has the
 * branches updated most recently, and a search finds the others. A branch chosen earlier stays selectable.
 */
export function BranchSelect({ onChange, projectId, value }: { onChange: (ref: string | undefined) => void; projectId: string; value?: string }) {
  const t = useT()
  const { session } = useConnection()
  const [searchText, setSearchText] = useState('')
  const search = useDebouncedValue(searchText.trim())
  const newestQuery = useMemo<BranchesQuery>(() => ({ kind: 'branches', page: 1, projectId, search: '' }), [projectId])
  const foundQuery = useMemo<BranchesQuery | null>(() => search ? { kind: 'branches', page: 1, projectId, search } : null, [projectId, search])
  const newest = useGitLabQuery(session?.id ?? null, session ? newestQuery : null)
  const found = useGitLabQuery(session?.id ?? null, session ? foundQuery : null)

  const searching = Boolean(searchText.trim())
  // What the last search found does not answer the text typed since: Enter must not choose from it.
  const outdated = searching && searchText.trim() !== search
  const result = searching ? found : newest
  const defaultBranch = newest.data?.find((branch) => branch.default)?.name
  const defaultOption: SearchSelectOption<string> = { label: defaultBranch ? t('project.code.defaultBranchNamed', { branch: defaultBranch }) : t('project.code.defaultBranch'), value: '' }
  const optionOf = (name: string): SearchSelectOption<string> => name === defaultBranch ? defaultOption : { label: name, mono: true, value: name }
  const names = (result.data ?? []).map((branch) => branch.name)
  const listed = searching ? names : [...(value && !names.includes(value) ? [value] : []), ...names]
  const items = outdated ? [] : searching ? listed.map(optionOf) : [defaultOption, ...listed.filter((name) => name !== defaultBranch).map(optionOf)]

  return <SearchSelect
    className={`${styles.noShrink} ${styles.branch}`}
    emptyText={result.error?.message ?? t('project.branches.noMatch.title')}
    items={items}
    label={t('project.code.branch')}
    loading={result.loading || outdated}
    onSearchChange={setSearchText}
    onValueChange={(next) => onChange(next || undefined)}
    searchLabel={t('project.branches.searchLabel')}
    searchPlaceholder={t('project.branches.searchPlaceholder')}
    value={value ? optionOf(value) : defaultOption}
  />
}
