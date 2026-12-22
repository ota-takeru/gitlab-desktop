import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useCallback, useMemo } from 'react'

import type { Approval } from '../../components/ApprovalIcon'
import type { MrApproval, MrApprovalsQuery } from '../../types/gitlab'
import { heldGitLabRead, useGitLabQueries, type GitLabPageState, type GitLabRead } from '../shared/useGitLabQuery'

/** GitLab is asked for the approvals of at most one page of MRs at once. */
const APPROVALS_PER_READ = 30

/** An MR's name in an approvals read. */
export function approvalKey(mergeRequest: { projectPath?: string | null; iid: string }): string {
  return `${mergeRequest.projectPath}!${mergeRequest.iid}`
}

/** One approvals read, whose `itemsKey` names its MRs by `approvalKey`, sorted and joined by spaces. */
export function approvalsQuery(itemsKey: string): MrApprovalsQuery {
  return { items: itemsKey.split(' ').map((key) => { const at = key.lastIndexOf('!'); return { iid: key.slice(at + 1), projectPath: key.slice(0, at) } }), kind: 'mrApprovals' }
}

/** An MR's approval, or why it is not shown: still being read, or GitLab gave no answer. */
export type ApprovalState = Approval | 'pending' | 'unknown'

/**
 * The approvals of the MRs named by `keys` (see approvalKey), read a page at once. Nothing on screen waits
 * for them. An MR added to the set makes a new read; until it answers, each MR keeps what the last read
 * that held it said, the lists' reads included, so the marks on screen stay.
 */
export function useApprovalStates(sessionId: string | null, currentUserId: string, keys: readonly string[]): Record<string, ApprovalState> {
  const queryClient = useQueryClient()
  // Sorted, so a new order asks nothing again.
  const allKeys = [...new Set(keys)].sort().join(' ')
  const pages = useMemo(() => {
    const sorted = allKeys ? allKeys.split(' ') : []
    return Array.from({ length: Math.ceil(sorted.length / APPROVALS_PER_READ) }, (_, page) => sorted.slice(page * APPROVALS_PER_READ, (page + 1) * APPROVALS_PER_READ))
  }, [allKeys])
  const reads = pages.map((page): GitLabRead<MrApprovalsQuery> => ({ background: true, query: approvalsQuery(page.join(' ')) }))
  // React Query keeps the combined object, and each approval in it, while they are equal to the last ones.
  const combine = useCallback((states: GitLabPageState<MrApproval[]>[]) => {
    const found: Record<string, ApprovalState> = {}
    pages.forEach((page, index) => {
      const { data, error } = states[index] ?? {}
      const answers = data ? new Map(data.map((item) => [approvalKey(item), item.approvedBy])) : error ? null : heldApprovals(queryClient, sessionId)
      for (const key of page) {
        const users = answers?.get(key)
        found[key] = users ? { byMe: users.includes(currentUserId), count: users.length } : data || error ? 'unknown' : 'pending'
      }
    })
    return found
  }, [currentUserId, pages, queryClient, sessionId])
  return useGitLabQueries(sessionId, reads, combine)
}

/** Who approved each MR, by the newest answer in memory that holds it. */
function heldApprovals(queryClient: QueryClient, sessionId: string | null): Map<string, string[] | null> {
  const held = new Map<string, string[] | null>()
  const queries = queryClient.getQueryCache().findAll({ queryKey: ['gitlab', sessionId, { kind: 'mrApprovals' }] })
  for (const query of queries.sort((left, right) => left.state.dataUpdatedAt - right.state.dataUpdatedAt)) {
    for (const item of heldGitLabRead<MrApproval[]>(query).data ?? []) held.set(approvalKey(item), item.approvedBy)
  }
  return held
}
