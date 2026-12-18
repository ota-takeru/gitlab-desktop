import { createPreference } from '../../app/preferences/store'
// Only the GitLab URL is remembered so the connection form can start with it.
// It is not a secret; tokens never leave the Rust side.
const lastInstance = createPreference<string | null>('last-instance-url', value => /^https:\/\//u.test(value) ? value : null, null, { scope: 'device' })

export const readLastInstanceUrl = lastInstance.get
export const writeLastInstanceUrl = lastInstance.set

export function normalizeInstanceInput(value: string): string {
  const trimmed = value.trim().replace(/\/+$/u, '')
  return trimmed && !/^[a-z][a-z\d+.-]*:\/\//iu.test(trimmed) ? `https://${trimmed}` : trimmed
}

export function sameInstance(left: string, right: string): boolean {
  return normalizeInstanceInput(left).toLowerCase() === normalizeInstanceInput(right).toLowerCase()
}
