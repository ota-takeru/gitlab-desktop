import { gitLabUrlOnInstance } from './instanceUrl'

/**
 * The GitLab page a `gitlab-desktop://open?url=<GitLab URL>` link asks the app to show,
 * when it is an HTTPS page on the connected instance. Anything else is ignored rather
 * than opened in the browser, so a link from elsewhere cannot make the app open other sites.
 */
export function gitLabUrlFromDeepLink(link: string, instanceUrl: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(link)
  } catch {
    return null
  }
  if (parsed.protocol !== 'gitlab-desktop:' || parsed.hostname !== 'open') return null
  return gitLabUrlOnInstance(parsed.searchParams.get('url') ?? '', instanceUrl)?.url.href ?? null
}
