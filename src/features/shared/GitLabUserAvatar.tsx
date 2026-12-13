import { UserAvatar } from '../../components/UserAvatar'
import type { GitLabUser } from '../../types/gitlab'
import { useGitLabAvatar } from './useGitLabAvatar'

/** A GitLab user's avatar loaded through the native side, with an initial while unavailable. */
export function GitLabUserAvatar({ sessionId, size, user }: { sessionId: string | null | undefined; size?: number; user: GitLabUser }) {
  // Without a session or an avatar there is nothing to read, and no query client is needed (the UI catalog).
  if (!sessionId || !user.avatarUrl) return <UserAvatar id={user.id} name={user.name || user.username} size={size} src={null} />
  return <LoadedAvatar sessionId={sessionId} size={size} url={user.avatarUrl} user={user} />
}

function LoadedAvatar({ sessionId, size, url, user }: { sessionId: string; size?: number; url: string; user: GitLabUser }) {
  const src = useGitLabAvatar(sessionId, url)
  return <UserAvatar id={user.id} name={user.name || user.username} size={size} src={src} />
}
