import { useMemo, type ReactNode } from 'react'

import { HtmlPreview } from '../../components/HtmlPreview'
import { RepositoryMedia } from '../../components/RepositoryMedia'
import { useT } from '../../i18n/useT'
import type { MarkdownRepositoryFile } from '../../lib/markdownLinks'
import { renderedFileKind } from '../../lib/renderedFiles'
import type { FileQuery } from '../../types/gitlab'
import { Surface } from '../../ui/Surface'
import { GroupLabel, StatusText } from '../../ui/Text'
import { useGitLabQuery } from '../shared/useGitLabQuery'
import type { ParsedLine } from './diffParser'
import { fileVersions } from './markdownDiff'
import styles from './RenderedDiff.module.css'

/** A file's two versions beside each other, or one under the other where there is no room; a new or deleted file has one. */
function Versions({ after, before, label }: { after?: ReactNode; before?: ReactNode; label: string }) {
  const t = useT()
  return <section aria-label={label} className={styles.versions}>
    {before === undefined ? null : <Surface renderAs="section" divider="left" lineTone="error" lineWidth={3} aria-label={t('review.renderedDiff.before')} className={styles.version}>
      <GroupLabel>{t('review.renderedDiff.before')}</GroupLabel>{before}
    </Surface>}
    {after === undefined ? null : <Surface renderAs="section" divider="left" lineTone="success" lineWidth={3} aria-label={t('review.renderedDiff.after')} className={styles.version}>
      <GroupLabel>{t('review.renderedDiff.after')}</GroupLabel>{after}
    </Surface>}
  </section>
}

/** An image or a video before and after the change. */
export function MediaDiff({ after, before }: { after?: MarkdownRepositoryFile; before?: MarkdownRepositoryFile }) {
  const t = useT()
  const video = renderedFileKind((after ?? before)?.path) === 'video'
  return <Versions label={t(video ? 'review.renderedDiff.video' : 'review.renderedDiff.image')} before={before && <RepositoryMedia file={before} />} after={after && <RepositoryMedia file={after} />} />
}

interface HtmlDiffProps {
  /** The new version, when it has been read. */
  content?: string | null
  deleted: boolean
  isNew: boolean
  lines: readonly ParsedLine[]
  loading?: boolean
}

/** An HTML file rendered before and after the change; the old version is rebuilt from the new one and the diff. */
export function HtmlDiff({ content, deleted, isNew, lines, loading = false }: HtmlDiffProps) {
  const t = useT()
  // The diff of a new or a deleted file holds all of it.
  const versions = useMemo(() => fileVersions(lines, isNew || deleted ? undefined : content, isNew || deleted), [content, deleted, isNew, lines])
  if (!versions) return <StatusText className={styles.message} role="status">{t(loading ? 'review.renderedDiff.htmlLoading' : 'review.renderedDiff.htmlUnavailable')}</StatusText>
  const page = (text: string, version: string) => <HtmlPreview content={text} title={`${t('review.fullFile.htmlPreview')} · ${version}`} />
  return <Versions label={t('review.renderedDiff.html')}
    before={isNew ? undefined : page(versions.old, t('review.renderedDiff.before'))}
    after={deleted ? undefined : page(versions.new, t('review.renderedDiff.after'))} />
}

/** The same with the new version read from GitLab. */
export function FetchedHtmlDiff({ query, sessionId, ...props }: HtmlDiffProps & { query: FileQuery; sessionId: string }) {
  const file = useGitLabQuery<FileQuery>(sessionId, query)
  return <HtmlDiff {...props} content={file.data?.content} loading={file.loading} />
}
