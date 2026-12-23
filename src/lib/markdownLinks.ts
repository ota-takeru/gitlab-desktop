import { MENTION_PATTERN } from './mentionRanges'

/** Where a Markdown body was written, so its relative links and GitLab references can point somewhere. */
export interface MarkdownLinkBase {
  /** The connected GitLab, e.g. `https://gitlab.example/gitlab`. */
  instanceUrl?: string
  /** The project the body belongs to, e.g. `https://gitlab.example/group/project`. */
  projectUrl?: string
  /** The repository file the body was read from, so its relative images can be read from the same version. */
  repository?: MarkdownRepositoryFile
}

export interface MarkdownRepositoryFile {
  projectId: string
  /** A branch, tag or commit; the default branch when omitted. */
  ref?: string
  /** The file's path in the repository, e.g. `docs/guide.md`. */
  path: string
  /** Read from the linked clone on this computer instead of GitLab. */
  local?: LocalVersion
}

/** Which version of the linked clone's files is read. */
export interface LocalVersion {
  /** The MR's source branch: the clone's work tree with it checked out is read. */
  sourceBranch?: string
  /** A commit (`<sha>`) or a commit's parent (`<sha>^`); the working tree when omitted. */
  revision?: string
}

/** An image file of the linked clone. */
export interface LocalImage extends LocalVersion {
  projectId: string
  path: string
}

const trimSlash = (url: string) => url.replace(/\/+$/u, '')

/** The project's web URL from an MR's web URL. */
export function projectUrlOf(mergeRequestUrl: string): string | undefined {
  const index = mergeRequestUrl.indexOf('/-/merge_requests/')
  return index > 0 ? mergeRequestUrl.slice(0, index) : undefined
}

/**
 * The URL a link opens: web and mail links as written, and GitLab's root-relative
 * links on the connected instance (`/uploads/` belongs to the project). Anything
 * else, such as `javascript:`, opens nothing. A link to `#section` stays in the body.
 * An image (`key` is `src`) in a repository file is read from that file's version, and a
 * relative link in one opens the linked file on GitLab at that version (which the app opens itself);
 * a relative link elsewhere opens the file on the project's default branch, as GitLab links it.
 */
export function resolveMarkdownUrl(url: string, base: MarkdownLinkBase, key?: string): string {
  if (/^(https?:\/\/|mailto:)/iu.test(url)) return url
  // A heading or footnote of the same body.
  if (key === 'href' && url.startsWith('#')) return url
  if (key === 'src' && base.repository && (base.instanceUrl || base.repository.local) && !url.startsWith('/uploads/') && !url.startsWith('//') && !/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    const path = repositoryPath(url, base.repository)
    return path ? repositoryImageAddress({ ...base.repository, path }, base.instanceUrl) ?? '' : ''
  }
  if (key === 'href' && base.repository && base.projectUrl && !url.startsWith('#') && !url.startsWith('/uploads/') && !url.startsWith('//') && !/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    return repositoryFileUrl(url, base.repository, base.projectUrl)
  }
  // Elsewhere, such as in a comment, GitLab reads the path from the root of the default branch.
  if (key === 'href' && base.projectUrl && !url.startsWith('/') && !/^[a-z][a-z\d+.-]*:/iu.test(url)) {
    return repositoryFileUrl(url, { projectId: '', path: '' }, base.projectUrl)
  }
  if (!url.startsWith('/') || url.startsWith('//')) return ''
  if (url.startsWith('/uploads/')) return base.projectUrl ? `${trimSlash(base.projectUrl)}${url}` : ''
  return base.instanceUrl ? `${trimSlash(base.instanceUrl)}${url}` : ''
}

/** The repository path a relative path in a repository file names, or null when it leaves the repository. */
function repositoryPath(url: string, repository: MarkdownRepositoryFile): string | null {
  const written = url.replace(/[?#].*$/u, '')
  let decoded: string
  try { decoded = decodeURIComponent(written) } catch { return null }
  const segments = decoded.startsWith('/') ? [] : repository.path.split('/').slice(0, -1)
  for (const segment of decoded.split('/')) {
    if (segment === '..') { if (!segments.pop()) return null }
    else if (segment && segment !== '.') segments.push(segment)
  }
  return segments.length ? segments.join('/') : null
}

/** A relative link in a repository file: the linked file on GitLab, at the shown version, with its section. */
function repositoryFileUrl(url: string, repository: MarkdownRepositoryFile, projectUrl: string): string {
  const path = repositoryPath(url, repository)
  if (!path) return ''
  const section = url.includes('#') ? url.slice(url.indexOf('#')) : ''
  const encode = (value: string) => value.split('/').map(encodeURIComponent).join('/')
  return `${trimSlash(projectUrl)}/-/blob/${encode(repository.ref || 'HEAD')}/${encode(path)}${section}`
}

/** Marks an image of the linked clone in rendered Markdown; `imageSource` turns it back into the file. */
const LOCAL_IMAGE = 'local-image:'

/**
 * Where an image file of a repository is read. A path in a Markdown file is resolved as GitLab does, relative to the
 * file's folder, or to the repository root when it starts with `/`. GitLab serves the file through the repository
 * files API. Undefined when the instance is not known.
 */
export function repositoryImageAddress(file: MarkdownRepositoryFile, instanceUrl: string | undefined): string | undefined {
  if (file.local) return LOCAL_IMAGE + encodeURIComponent(file.path)
  if (!instanceUrl) return undefined
  const ref = encodeURIComponent(file.ref || 'HEAD')
  return `${trimSlash(instanceUrl)}/api/v4/projects/${encodeURIComponent(file.projectId)}/repository/files/${encodeURIComponent(file.path)}/raw?ref=${ref}`
}

/** What an image's address in rendered Markdown names: a file of the linked clone, or an address on GitLab. */
export function imageSource(address: string, repository: MarkdownRepositoryFile | undefined): string | LocalImage | undefined {
  if (!address.startsWith(LOCAL_IMAGE)) return address
  return repository?.local && { ...repository.local, path: decodeURIComponent(address.slice(LOCAL_IMAGE.length)), projectId: repository.projectId }
}

interface MarkdownNode { type: string; value?: string; url?: string; children?: MarkdownNode[] }

// `!12` / `#12` (optionally after `group/project`), not inside words or paths, and GitLab's `@user` or `@group/sub` mentions.
const PROJECT = String.raw`(?:[\w.-]+\/)+[\w.-]+`
const NUMBERED = String.raw`(?<![\w@/.!#+%-])(${PROJECT})?([!#])([1-9]\d*)(?!\w)`
// A commit, or two with dots between them, not inside a word, a path, a file name or a digest such as `sha256:…`.
const COMMIT = String.raw`(?<![\w@/.!#+%=~$&-]|\bsha\d+:)(?:(?<commitProject>${PROJECT})@)?(?<commit>[0-9a-f]{7,40})(?:(?<dots>\.{2,3})(?<lastCommit>[0-9a-f]{7,40}))?(?![\w/@-]|\.\w)`
// A label or a milestone by its name in quotes. Without quotes, `~name` and `%1.1` are too often not one.
const NAMED = String.raw`(?<![\w~%])(?<named>[~%])"(?<name>[^"\n]+)"`
const REFERENCE = new RegExp([NUMBERED, MENTION_PATTERN, COMMIT, NAMED].join('|'), 'gu')

/** Hexadecimal with a letter and a digit, or as long as a whole SHA: a number or a word is not taken for a commit. */
const isCommit = (text: string) => text.length === 40 || (/[a-f]/u.test(text) && /\d/u.test(text))

function referenceUrl(match: RegExpExecArray, base: MarkdownLinkBase): string | undefined {
  const [, project, sigil, number, mentioned] = match
  const instance = base.instanceUrl ? trimSlash(base.instanceUrl) : undefined
  const { commit, commitProject, dots, lastCommit, name, named } = match.groups ?? {}
  if (commit || named) {
    const home = commitProject ? instance && `${instance}/${commitProject}` : base.projectUrl && trimSlash(base.projectUrl)
    if (!home) return undefined
    if (named) return named === '~' ? `${home}/-/issues?label_name=${encodeURIComponent(name)}` : `${home}/-/milestones?search_title=${encodeURIComponent(name)}&state=all`
    if (!isCommit(commit) || (lastCommit && !isCommit(lastCommit))) return undefined
    return lastCommit ? `${home}/-/compare/${commit}${dots}${lastCommit}` : `${home}/-/commit/${commit}`
  }
  // `@all` names the project's members, who have no page of their own.
  if (mentioned) return instance && mentioned.toLowerCase() !== 'all' ? `${instance}/${mentioned}` : undefined
  const projectUrl = project ? (instance ? `${instance}/${project}` : undefined) : base.projectUrl && trimSlash(base.projectUrl)
  if (!projectUrl) return undefined
  return `${projectUrl}/-/${sigil === '!' ? 'merge_requests' : 'issues'}/${number}`
}

function linkReferences(text: string, base: MarkdownLinkBase): MarkdownNode[] | null {
  const nodes: MarkdownNode[] = []
  let last = 0
  for (const match of text.matchAll(REFERENCE)) {
    const url = referenceUrl(match, base)
    if (!url) continue
    if (match.index > last) nodes.push({ type: 'text', value: text.slice(last, match.index) })
    nodes.push({ type: 'link', url, children: [{ type: 'text', value: match[0] }] })
    last = match.index + match[0].length
  }
  if (!nodes.length) return null
  if (last < text.length) nodes.push({ type: 'text', value: text.slice(last) })
  return nodes
}

/**
 * Links GitLab's `!12`, `#12`, `@user`, commit, `~"label"` and `%"milestone"` references in text. GitLab links one only
 * when it exists, which is not known here. Code and existing links are left as written.
 */
export function remarkGitLabReferences(base: MarkdownLinkBase) {
  const visit = (node: MarkdownNode) => {
    if (!node.children || node.type === 'link' || node.type === 'linkReference') return
    node.children = node.children.flatMap((child) => child.type === 'text' && child.value ? linkReferences(child.value, base) ?? [child] : (visit(child), [child]))
  }
  return () => visit
}
