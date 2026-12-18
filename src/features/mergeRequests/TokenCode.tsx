import { renderCode } from './diffShared'
import type { DiffTokenStore } from './diffTokenStore'
import { useLineTokens } from './useDiffTokens'

export function TokenCode({ store, index, text, query = '' }: { store: DiffTokenStore; index: number; text: string; query?: string }) {
  const tokens = useLineTokens(store, index)
  return renderCode(tokens ?? [{ text }], query)
}
