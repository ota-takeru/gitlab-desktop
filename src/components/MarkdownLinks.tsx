import { useContext, type ReactNode } from 'react'

import { MarkdownLinkContext, type MarkdownLinks } from './markdownLinksContext'

/** Tells rendered Markdown below where it was written and how to open its links; inner providers add to outer ones. */
export function MarkdownLinkProvider({ children, instanceUrl, oldRepository, open, projectUrl, repository, sessionId }: MarkdownLinks & { children: ReactNode }) {
  const outer = useContext(MarkdownLinkContext)
  const value = {
    instanceUrl: instanceUrl ?? outer.instanceUrl,
    oldRepository: oldRepository ?? outer.oldRepository,
    open: open ?? outer.open,
    projectUrl: projectUrl ?? outer.projectUrl,
    repository: repository ?? outer.repository,
    sessionId: sessionId ?? outer.sessionId,
  }
  return <MarkdownLinkContext.Provider value={value}>{children}</MarkdownLinkContext.Provider>
}
