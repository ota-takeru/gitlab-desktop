import type { MergeRequest } from '../../types/gitlab'

/** GitLab's draft prefix, in the forms GitLab reads. */
export const draftPrefix = /^\s*(?:\[draft\]|\(draft\)|draft:)\s*/iu

/** The title without GitLab's draft prefix, since the row already shows a Draft icon and the prefix makes titles look alike. */
export function listTitle(mergeRequest: Pick<MergeRequest, 'draft' | 'title'>): string {
  if (!mergeRequest.draft) return mergeRequest.title
  return mergeRequest.title.replace(draftPrefix, '') || mergeRequest.title
}
