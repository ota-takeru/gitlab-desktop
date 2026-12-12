/** A page on the connected GitLab, as `gitLabUrlOnInstance` reads it. */
export interface InstancePage {
  url: URL
  /** The path below the instance's base path, without its leading `/`; still percent-encoded. */
  path: string
}

/**
 * `input` when it is a page on the connected GitLab: HTTPS on the instance's origin, without a user name
 * or password, and below its base path (`https://gitlab.example/gitlab/...` for `https://gitlab.example/gitlab`).
 * Any other URL is null, so a link cannot make the app treat another site, or the session, as the instance's.
 */
export function gitLabUrlOnInstance(input: string, instanceUrl: string): InstancePage | null {
  let url: URL
  let instance: URL
  try { url = new URL(input.trim()); instance = new URL(instanceUrl) } catch { return null }
  if (url.protocol !== 'https:' || url.origin !== instance.origin || url.username || url.password) return null
  const prefix = `${instance.pathname.replace(/\/+$/u, '')}/`
  return url.pathname.startsWith(prefix) ? { url, path: url.pathname.slice(prefix.length) } : null
}
