import type { MergeRequest } from '../../types/gitlab'
import type { OrderBy, SortDirection } from './mergeRequestSearch'

/**
 * The rows of the reader's own MRs in one order. Each page joins the same page of two GitLab lists, the MRs
 * assigned to the reader and those they only authored (fetch_involved_mrs in gitlab_api.rs), and the two reach
 * back in time at different speeds. While more pages follow, rows older than what the list that reached less far has
 * shown wait for it, so a later page never puts a row above one already shown.
 */
export function orderInvolvedRows(pages: MergeRequest[][], { hasMore, orderBy, search, sort, userId }: { hasMore: boolean; orderBy: OrderBy; search: string; sort: SortDirection; userId: string }): MergeRequest[] {
  const direction = sort === 'asc' ? 1 : -1
  const place = (row: MergeRequest) => direction * (Date.parse(orderBy === 'created_at' ? row.createdAt ?? row.updatedAt : row.updatedAt) || 0)
  // A bare number lists the MRs with that number first, whatever their age.
  const number = /^\s*(\d+)\s*$/u.exec(search)?.[1]
  const leads = (row: MergeRequest) => row.iid === number
  // How far each list has come: its last row on the last page. A list without a row there has ended.
  const reached = hasMore ? splitInvolvedPage(pages.at(-1) ?? [], userId).flatMap((rows) => {
    const places = rows.filter((row) => !leads(row)).map(place)
    return places.length ? [Math.max(...places)] : []
  }) : []
  const limit = Math.min(...reached, Infinity)
  return pages.flat()
    .filter((row) => leads(row) || place(row) <= limit)
    .sort((left, right) => Number(leads(right)) - Number(leads(left)) || place(left) - place(right))
}

/** A page's rows by the list they came from, each at most one GitLab page long. */
export function splitInvolvedPage(page: MergeRequest[], userId: string): MergeRequest[][] {
  const assigned = (row: MergeRequest) => Boolean(row.assignees?.some((user) => user.id === userId))
  return [page.filter(assigned), page.filter((row) => !assigned(row))].filter((rows) => rows.length)
}
