import { gitLabUrlOnInstance } from './instanceUrl'
import { renderedFileKind } from './renderedFiles'

/** A file attached to a comment or description, as its link names it. */
export interface AttachmentLink {
  /** The link's address on the connected GitLab. */
  url: string
  /** The file's name. */
  name: string
  /** Whether the app shows the file's text, by its extension. */
  text: boolean
  /** Whether the app shows the file as an image. */
  image: boolean
  /** Whether the app plays the file as a video. */
  video: boolean
}

// Files that are text by their extension: notes and logs, data, settings, scripts and source code.
const TEXT_EXTENSIONS = new Set([
  'txt', 'text', 'log', 'md', 'markdown', 'mdown', 'mkd', 'mkdn', 'rmd', 'rst', 'adoc',
  'csv', 'tsv', 'json', 'jsonl', 'ndjson', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'properties',
  'sql', 'diff', 'patch', 'sh', 'bash', 'bat', 'cmd', 'ps1',
  'c', 'h', 'cpp', 'hpp', 'cs', 'css', 'go', 'html', 'htm', 'java', 'js', 'jsx', 'kt', 'php', 'py', 'rb', 'rs', 'scss', 'swift', 'ts', 'tsx', 'vb', 'vue',
])

/**
 * The project upload a link on the connected GitLab names: `<project>/uploads/<secret>/<file>`, or
 * `-/project/<id>/uploads/<secret>/<file>` as newer GitLab writes it. Null for any other link.
 * Rust reads the same two forms (`project_upload_api_url` in src-tauri/src/native.rs).
 */
export function attachmentLink(url: string, instanceUrl: string): AttachmentLink | null {
  const onInstance = gitLabUrlOnInstance(url, instanceUrl)
  if (!onInstance || onInstance.url.search || onInstance.url.hash) return null
  const segments = onInstance.path.split('/')
  const project = segments.slice(0, -3)
  const [folder, secret, file] = segments.slice(-3)
  if (folder !== 'uploads' || !/^[a-z0-9]+$/iu.test(secret) || !file) return null
  const byId = project.length === 3 && project[0] === '-' && project[1] === 'project' && /^\d+$/u.test(project[2])
  const byPath = project.length >= 2 && project.every((part) => part && part !== '-')
  if (!byId && !byPath) return null
  let name: string
  try { name = decodeURIComponent(file) } catch { return null }
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
  const kind = renderedFileKind(name)
  return { url: onInstance.url.href, name, image: kind === 'image' || kind === 'svg', text: TEXT_EXTENSIONS.has(extension), video: kind === 'video' }
}
