import { accountStorage } from '../../app/preferences/store'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'

import type { Diff } from '../../types/gitlab'
import { scopedKey, type PreferenceScope } from '../shared/preferences'
import { isDiffValid } from './diffParser'
import { isDiffOmitted } from './omittedDiff'

export interface ReviewedFileContext extends PreferenceScope {
  projectId: string
  mergeRequestIid: string
  /** Current MR head SHA, for the marks of files whose diff does not say what changed. */
  revision: string
}

const STORAGE_NAME = 'reviewed-files'
const MAX_MERGE_REQUESTS = 100
const MAX_FILES_PER_MERGE_REQUEST = 500

type StoredReviewState = Record<string, Record<string, string>>

const pathOf = (diff: Diff) => diff.newPath || diff.oldPath

/**
 * Tracks file checks separately for each account and MR. A mark holds a
 * fingerprint of the file's diff, so a push returns only the files whose diff
 * it changed to the unreviewed state.
 */
export function useReviewedFiles(context: ReviewedFileContext | undefined, diffs: Diff[]) {
  const key = context ? scopedKey(context, STORAGE_NAME) : null
  const mergeRequestKey = context ? `${context.projectId}:${context.mergeRequestIid}` : null
  const revision = context?.revision ?? ''
  const identity = `${key ?? ''}\0${mergeRequestKey ?? ''}\0${revision}`
  const enabled = Boolean(key && mergeRequestKey && revision)
  const [snapshot, setSnapshot] = useState<{ identity: string; files: Record<string, string> }>(() => ({
    identity,
    files: key && mergeRequestKey ? readState(key)[mergeRequestKey] ?? {} : {},
  }))
  const files = useMemo(() => snapshot.identity === identity
    ? snapshot.files
    : key && mergeRequestKey ? readState(key)[mergeRequestKey] ?? {} : {}, [identity, key, mergeRequestKey, snapshot])
  const reviewable = useMemo(() => enabled ? diffs.filter(canReview) : [], [diffs, enabled])
  const reviewablePaths = useMemo(() => new Set(reviewable.map(pathOf)), [reviewable])
  const reviewed = useMemo(() => reviewable.filter((diff) => isMarked(files[pathOf(diff)], revision, diff)), [files, reviewable, revision])
  const reviewedPaths = useMemo(() => new Set(reviewed.map(pathOf)), [reviewed])

  // Up to 0.42 a mark also held the head SHA. Those that count on this head are saved again without it, to outlive the next push.
  const saveAgain = useEffectEvent(() => {
    const outdated = reviewed.filter((diff) => files[pathOf(diff)] !== diffFingerprint(revision, diff))
    if (context && outdated.length) setFilesReviewed(context, outdated, true)
  })
  useEffect(() => { saveAgain() }, [reviewed])

  const toggleReviewed = (diff: Diff) => {
    if (!context || !enabled) return
    setSnapshot({ identity, files: setFilesReviewed(context, [diff], !reviewedPaths.has(pathOf(diff))) })
  }

  return {
    enabled,
    isReviewed: (path: string) => reviewedPaths.has(path),
    /** The files that can be marked. */
    reviewablePaths,
    reviewedPaths,
    toggleReviewed,
  }
}

/** Whether a file can be marked, found once for each diff: every file of a merge request is asked about when it opens. */
const reviewableDiffs = new WeakMap<Diff, boolean>()

/**
 * A mark is for the changes shown, so the file's diff has to be there, and all of it.
 * A file of a local clone can have no lines, and then its content ID tells a change.
 */
function canReview(diff: Diff): boolean {
  let result = reviewableDiffs.get(diff)
  if (result === undefined) {
    result = !isDiffOmitted(diff) && (diff.diff === '' ? diff.contentId !== undefined : isDiffValid(diff.diff))
    reviewableDiffs.set(diff, result)
  }
  return result
}

export function setFilesReviewed(context: ReviewedFileContext, diffs: Diff[], reviewed: boolean): Record<string, string> {
  if (!context.revision) return {}
  const key = scopedKey(context, STORAGE_NAME)
  const mergeRequestKey = `${context.projectId}:${context.mergeRequestIid}`
  const state = readState(key)
  const files = { ...(state[mergeRequestKey] ?? {}) }
  for (const diff of diffs) {
    if (reviewed) files[pathOf(diff)] = diffFingerprint(context.revision, diff)
    else delete files[pathOf(diff)]
  }
  trimObject(files, MAX_FILES_PER_MERGE_REQUEST)
  delete state[mergeRequestKey]
  if (Object.keys(files).length > 0) state[mergeRequestKey] = files
  trimObject(state, MAX_MERGE_REQUESTS)
  writeState(key, state)
  return files
}

/** Marks a fingerprint of the diff alone. */
const DIFF_ALONE = 'd'

function diffFingerprint(revision: string, { contentId, diff }: Diff): string {
  if (contentId !== undefined) return DIFF_ALONE + textFingerprint(`${contentId}\0${diff}`)
  // For a binary file GitLab sends one sentence that stays the same whatever the file becomes, so its mark is for the head.
  return /^@@ /mu.test(diff) ? DIFF_ALONE + textFingerprint(diff) : headFingerprint(revision, diff)
}

function headFingerprint(revision: string, diff: string): string {
  return textFingerprint(`${revision}\0${diff}`)
}

/** Only marked files are hashed; an unmarked one cannot match. */
function isMarked(mark: string | undefined, revision: string, diff: Diff): boolean {
  return mark !== undefined && mark === (mark.startsWith(DIFF_ALONE) ? diffFingerprint(revision, diff) : headFingerprint(revision, diff.diff))
}

function textFingerprint(value: string): string {
  // Two independent 32-bit hashes plus the input length keep local storage
  // compact while making accidental collisions very unlikely.
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193)
    second = Math.imul(second ^ code, 0x85ebca6b)
  }
  return `${value.length}:${(first >>> 0).toString(36)}:${(second >>> 0).toString(36)}`
}

function readState(key: string): StoredReviewState {
  try {
    const parsed: unknown = JSON.parse(accountStorage.getItem(key) ?? 'null')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const state: StoredReviewState = {}
    for (const [mergeRequestKey, candidateFiles] of Object.entries(parsed).slice(-MAX_MERGE_REQUESTS)) {
      if (!candidateFiles || typeof candidateFiles !== 'object' || Array.isArray(candidateFiles)) continue
      const files = Object.entries(candidateFiles as Record<string, unknown>)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
        .slice(-MAX_FILES_PER_MERGE_REQUEST)
      if (files.length) state[mergeRequestKey] = Object.fromEntries(files)
    }
    return state
  } catch {
    return {}
  }
}

function writeState(key: string, value: StoredReviewState): void {
  try {
    accountStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Review marks are optional and must not block reading a diff.
  }
}

function trimObject<T>(value: Record<string, T>, limit: number): void {
  const keys = Object.keys(value)
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) delete value[key]
}
