import { CSPProvider } from '@base-ui/react/csp-provider'
import type { ReactNode } from 'react'

/**
 * Keeps Base UI from writing <style> elements (CSP, AGENTS.md). Its one rule, which hides the native scrollbar
 * of Select's list with scroll arrows and of ScrollArea, is in global.css instead.
 */
export function NoStyleElements({ children }: { children: ReactNode }) {
  return <CSPProvider disableStyleElements>{children}</CSPProvider>
}
