import { accountStorage, scopedKey, type PreferenceScope } from '../../app/preferences/store'
export { scopedKey, type PreferenceScope }

export interface SavedMergeRequestSearch {
  assignee?: string
  authorId?: string
  id: string
  label: string
  query: string
  reviewer?: string
  /** The reader's own MRs: assigned to or authored by them. */
  involved?: 'self'
  state: 'all' | 'opened' | 'closed' | 'merged'
  projectId?: string
  groupId?: string
  labels?: string
  sourceBranch?: string
  targetBranch?: string
  updatedAfter?: string
  updatedBefore?: string
  orderBy?: 'updated_at' | 'created_at'
  sort?: 'asc' | 'desc'
  approval?: 'waiting' | 'done'
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = accountStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    accountStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Preferences are optional. A locked down WebView should not prevent
    // browsing or connecting.
  }
}

export function readPinnedProjectIds(scope: PreferenceScope): string[] {
  const values = readJson<unknown>(scopedKey(scope, 'pinned'), [])
  return Array.isArray(values) ? values.filter((value: unknown): value is string => typeof value === 'string') : []
}

export function writePinnedProjectIds(scope: PreferenceScope, ids: string[]): void {
  writeJson(scopedKey(scope, 'pinned'), [...new Set(ids)].slice(0, 100))
}

export function readRecentProjectIds(scope: PreferenceScope): string[] {
  const values = readJson<unknown>(scopedKey(scope, 'recent'), [])
  return Array.isArray(values) ? values.filter((value: unknown): value is string => typeof value === 'string').slice(0, 20) : []
}

export function writeRecentProjectIds(scope: PreferenceScope, ids: string[]): void {
  writeJson(scopedKey(scope, 'recent'), [...new Set(ids)].slice(0, 20))
}

export function readSavedSearches(scope: PreferenceScope): SavedMergeRequestSearch[] {
  const values = readJson<unknown>(scopedKey(scope, 'saved-searches'), [])
  if (!Array.isArray(values)) return []
  return values.filter((value): value is SavedMergeRequestSearch => {
    if (!value || typeof value !== 'object') return false
    const candidate = value as Partial<SavedMergeRequestSearch>
    return typeof candidate.id === 'string'
      && typeof candidate.label === 'string'
      && typeof candidate.query === 'string'
      && (candidate.state === 'all' || candidate.state === 'opened' || candidate.state === 'closed' || candidate.state === 'merged')
      && optionalString(candidate.assignee)
      && optionalString(candidate.authorId)
      && optionalString(candidate.projectId)
      && optionalString(candidate.groupId)
      && optionalString(candidate.labels)
      && optionalString(candidate.sourceBranch)
      && optionalString(candidate.targetBranch)
      && optionalString(candidate.reviewer)
      && (candidate.involved === undefined || candidate.involved === 'self')
      && optionalString(candidate.updatedAfter)
      && optionalString(candidate.updatedBefore)
      && (candidate.orderBy === undefined || candidate.orderBy === 'updated_at' || candidate.orderBy === 'created_at')
      && (candidate.sort === undefined || candidate.sort === 'asc' || candidate.sort === 'desc')
      && (candidate.approval === undefined || candidate.approval === 'waiting' || candidate.approval === 'done')
  }).slice(0, 20)
}

function optionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === 'string'
}

export function writeSavedSearches(scope: PreferenceScope, searches: SavedMergeRequestSearch[]): void {
  writeJson(scopedKey(scope, 'saved-searches'), searches.slice(0, 20))
}

/** Where the account's marks on the files of its local clones are kept, apart from those on GitLab's diffs. */
export function localReviewScope(scope: PreferenceScope): PreferenceScope {
  return { ...scope, userId: `${scope.userId}:local` }
}

export function clearPreferences(scope: PreferenceScope): void {
  try {
    accountStorage.removeItem(scopedKey(scope, 'project-labels'))
    accountStorage.removeItem(scopedKey(scope, 'pinned'))
    accountStorage.removeItem(scopedKey(scope, 'recent'))
    accountStorage.removeItem(scopedKey(scope, 'saved-searches'))
    accountStorage.removeItem(scopedKey(scope, 'reviewed-files'))
    accountStorage.removeItem(scopedKey(localReviewScope(scope), 'reviewed-files'))
    accountStorage.removeItem(scopedKey(scope, 'personal-workspace'))
    accountStorage.removeItem(scopedKey(scope, 'mr-screens'))
    globalThis.dispatchEvent(new Event('gitlab-workspace-preferences-change'))
  } catch {
    // Optional local preferences should never block logout.
  }
}

export function preferenceScope(instanceUrl: string, userId: string): PreferenceScope {
  return { instanceUrl, userId }
}
