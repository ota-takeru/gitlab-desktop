import { formatLocation, parseLocation, resolveLocation, type Destination } from '../router/location'
import { currentHash, navigate, useCommittedHash } from '../router/navigation'
import { useEffect, useMemo } from 'react'

export function useSessionLocation(status: string, connected: boolean, awaitingReauth: boolean, start: Destination) {
  const { hash, recentMrId } = useCommittedHash()
  // A connection attempt from Settings must leave the form and its input mounted.
  const restoring = !connected && !awaitingReauth && status === 'checking' && !hash.startsWith('#client/settings')
  const mode = connected ? 'connected' : awaitingReauth ? 'reauth' : restoring ? 'checking' : 'disconnected'
  const location = useMemo(() => resolveLocation(parseLocation(hash, start), mode), [hash, mode, start])
  useEffect(() => {
    if (mode === 'checking' || mode === 'reauth' || hash !== currentHash()) return
    if (hash !== formatLocation(location)) navigate(location, { replace: true })
  }, [hash, location, mode])
  return { hash, location, restoring, recentMrId }
}
