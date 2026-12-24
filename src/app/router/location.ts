export type MrTab = 'changes' | 'discussion' | 'pipelines'
export type ProjectTab = 'overview' | 'history' | 'branches' | 'code' | 'mrs'
export type Route = ProjectTab | 'projects' | 'settings' | 'user'
export type Params = Partial<Record<
  'projectId' | 'projectName' | 'projectUrl' | 'username' | 'userTab' | 'ref' | 'path' | 'file' | 'blob' | 'sha'
  | 'search' | 'authorId' | 'assignee' | 'reviewer' | 'involved' | 'state' | 'labels' | 'groupId' | 'sourceBranch' | 'targetBranch'
  | 'contributorId' | 'contributorName' | 'groupPath' | 'visibility' | 'minAccessLevel' | 'topics' | 'language' | 'owned' | 'starred'
  | 'activityAfter' | 'activityBefore' | 'includeArchived' | 'membershipOnly' | 'searchInput'
  | 'updatedAfter' | 'updatedBefore' | 'orderBy' | 'sort' | 'page' | 'conditions' | 'mr' | 'tab' | 'note' | 'iid', string>>
export type Place =
  | { kind: 'mrList'; conditions: Params }
  | { kind: 'projects'; conditions: Params }
  | { kind: 'project'; projectId: string; tab: ProjectTab; conditions: Params }
  | { kind: 'user'; username: string; tab: 'mrs' | 'projects'; conditions: Params }
  | { kind: 'settings' }
export type Location = { place: Place; mr?: { projectId: string; iid: string; tab?: MrTab; note?: string } }
export type Destination = { route: Route; params: Params }

export function locationFor(route: Route, params: Params = {}): Location {
  if (route === 'settings') return { place: { kind: 'settings' } }
  const conditions = withoutSelection(params)
  const target = parseSelection(params.mr)
  const tab = parseTab(params.tab)
  const mr = target ? { ...target, ...(tab && { tab }), ...(params.note && { note: params.note }) } : undefined
  let place: Place
  if (route === 'user' && params.username) place = { kind: 'user', username: params.username, tab: params.userTab === 'projects' ? 'projects' : 'mrs', conditions }
  else if (route === 'mrs' && !(params.projectName && params.projectId) || route === 'user') place = { kind: 'mrList', conditions }
  else if (route === 'projects' || !params.projectId) place = { kind: 'projects', conditions: route === 'projects' ? conditions : {} }
  else place = { kind: 'project', projectId: params.projectId, tab: route, conditions }
  return mr ? { place, mr } : { place }
}

export function parseLocation(hash: string, start: Destination = { route: 'mrs', params: {} }): Location {
  const [path, query] = hash.replace(/^#/u, '').split('?')
  const params = Object.fromEntries(new URLSearchParams(query))
  const route = path.startsWith('client/') ? path.slice(7) : ''
  if (route === 'mr' && params.projectId && params.iid) {
    return locationFor(start.route, { ...start.params, mr: params.projectId + '-' + params.iid })
  }
  if (route === 'settings' || route === 'mrs' || route === 'projects' || route === 'overview' || route === 'history'
    || route === 'branches' || route === 'code' || (route === 'user' && params.username)) return locationFor(route, params)
  return locationFor(start.route, start.params)
}

export function resolveLocation(location: Location, session: 'checking' | 'connected' | 'reauth' | 'disconnected'): Location {
  return session === 'disconnected' ? { place: { kind: 'settings' } } : location
}

export function destination({ place, mr }: Location): Destination {
  const route = place.kind === 'project' ? place.tab : place.kind === 'mrList' ? 'mrs' : place.kind
  const params = place.kind === 'settings' ? {} : { ...place.conditions }
  if (place.kind === 'project') params.projectId = place.projectId
  if (place.kind === 'user') {
    params.username = place.username
    if (place.tab === 'projects' || params.userTab) params.userTab = place.tab
  }
  if (mr) {
    params.mr = mr.projectId + '-' + mr.iid
    if (mr.tab) params.tab = mr.tab
    if (mr.note) params.note = mr.note
  }
  return { route, params }
}

export function formatLocation(location: Location) {
  const { route, params } = destination(location)
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, value)
  const query = search.toString()
  return '#client/' + route + (query ? '?' + query : '')
}

export function screenKey(place: Place) {
  if (place.kind === 'project') return place.tab + ':' + place.projectId
  if (place.kind === 'user') return 'user:' + place.username + ':' + place.tab
  return place.kind
}

export function parseSelection(value: string | undefined): {projectId: string; iid: string} | null {
  const match = value ? /^([1-9]\d*)-([1-9]\d*)$/u.exec(value) : null
  return match ? { iid: match[2], projectId: match[1] } : null
}

export function withoutSelection(params: Params): Params {
  if (!('mr' in params) && !('tab' in params) && !('note' in params)) return params
  const next = { ...params }
  delete next.mr
  delete next.tab
  delete next.note
  return next
}

/** No tab (or an unknown one, such as the overview of earlier versions) leaves the choice to the MR screen. */
export function parseTab(value: string | undefined): MrTab | undefined {
  return value === 'changes' || value === 'discussion' || value === 'pipelines' ? value : undefined
}
