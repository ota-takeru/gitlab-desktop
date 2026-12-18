import { useMemo, useSyncExternalStore } from 'react'
import { parseLocation, type Params, type Place } from '../../app/router/location'
import { currentHash, navigate, subscribe } from '../../app/router/navigation'
import { useScreenActive } from '../../app/stack/context'
import { defaultProjectFilters, type ProjectFilterValues } from './projectFilters'

type Target = 'branches' | 'projects' | 'user'
type ListPlace = Exclude<Place, { kind: 'settings' }>

function matches(place: Place, target: Target, id: string | undefined): place is ListPlace {
  if (target === 'branches') return place.kind === 'project' && place.tab === 'branches' && place.projectId === id
  if (target === 'user') return place.kind === 'user' && place.tab === 'projects' && place.username.toLowerCase() === id?.toLowerCase()
  return place.kind === 'projects'
}

// A list kept under another screen must not fetch that screen's conditions.
// When it becomes visible again, subscribe immediately picks up Back or Forward.
function createListSource(target: Target, id?: string) {
  let hash = currentHash()
  return {
    read: () => hash,
    listen: (notify: () => void) => {
      const update = () => {
        const next = currentHash()
        const location = parseLocation(next)
        if (!location.mr && matches(location.place, target, id)) {
          hash = next
          notify()
        }
      }
      const stop = subscribe(update)
      update()
      return stop
    },
  }
}

function useListParams(target: Target, id?: string) {
  const active = useScreenActive()
  const source = useMemo(() => createListSource(target, id), [target, id])
  const { place } = parseLocation(useSyncExternalStore(source.listen, source.read))
  const params = matches(place, target, id) ? place.conditions : {}
  const apply = (patch: Params) => {
    const current = parseLocation(currentHash())
    if (!active || current.mr || !matches(current.place, target, id)) return
    const conditions = { ...current.place.conditions, ...patch }
    for (const key of Object.keys(patch) as (keyof Params)[]) {
      if (conditions[key] === undefined) delete conditions[key]
    }
    navigate({ place: { ...current.place, conditions } }, { replace: true })
  }
  return { params, apply }
}

function searchValues(params: Params) {
  const page = Number(params.page)
  const search = params.search ?? ''
  return { page: Number.isSafeInteger(page) && page > 0 ? page : 1, search, searchInput: params.searchInput ?? search }
}

const branchDefaults = searchValues({})
export const projectDefaults = { ...defaultProjectFilters, ...branchDefaults, includeArchived: false, membershipOnly: true }
export const userDefaults = { ...projectDefaults, membershipOnly: false }

type Values = typeof projectDefaults

function encode(patch: Partial<Values>, defaults: Values, current: Params): Params {
  const params: Params = {}
  for (const key of Object.keys(patch) as (keyof Values)[]) {
    const value = patch[key]
    params[key] = value === defaults[key] ? undefined : String(value)
  }
  if (patch.searchInput !== undefined || patch.search !== undefined) {
    const { search, searchInput } = { ...searchValues(current), ...patch }
    params.searchInput = searchInput === search ? undefined : searchInput
  }
  return params
}

export function useBranchConditions(projectId: string) {
  const { params, apply } = useListParams('branches', projectId)
  return [searchValues(params), (patch: Partial<typeof branchDefaults>) => apply(encode(patch, projectDefaults, params))] as const
}

function projectFilters(params: Params): ProjectFilterValues {
  const { visibility, orderBy } = params
  return {
    activityAfter: params.activityAfter ?? '', activityBefore: params.activityBefore ?? '',
    contributorId: params.contributorId ?? '', contributorName: params.contributorName ?? '',
    groupId: params.groupId ?? '', groupPath: params.groupPath ?? '', language: params.language ?? '',
    minAccessLevel: params.minAccessLevel ?? '', topics: params.topics ?? '',
    owned: params.owned === 'true', starred: params.starred === 'true',
    orderBy: orderBy === 'name' || orderBy === 'created_at' || orderBy === 'star_count' ? orderBy : 'last_activity_at',
    sort: params.sort === 'asc' ? 'asc' : 'desc',
    visibility: visibility === 'private' || visibility === 'public' || visibility === 'internal' ? visibility : '',
  }
}

export function useProjectConditions(username?: string) {
  const { params, apply } = useListParams(username ? 'user' : 'projects', username)
  const defaults = username ? userDefaults : projectDefaults
  const values = {
    ...defaults, ...searchValues(params), includeArchived: params.includeArchived === 'true',
    ...(!username && { ...projectFilters(params), membershipOnly: params.membershipOnly !== 'false' }),
  }
  return [values, (patch: Partial<Values>) => apply(encode(patch, defaults, params))] as const
}
