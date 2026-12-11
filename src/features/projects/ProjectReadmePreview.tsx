import { Alert } from '../../ui/Alert'
import { lazy, Suspense, useMemo } from 'react'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { useT } from '../../i18n/useT'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { MockMarkdown } from '../../components/mock/MockMarkdown'
import type { BlobQuery, Project, TreeQuery } from '../../types/gitlab'
import styles from './ProjectReadmePreview.module.css'
import { chooseReadmeFile } from './readmeFiles'
import text from './text.module.css'
import { useGitLabQuery } from '../shared/useGitLabQuery'

// A README that is not Markdown is rare; the file view (and its highlighting) loads only for one.
const FullFileView = lazy(() => import('../mergeRequests/FullFileView').then(({ FullFileView }) => ({ default: FullFileView })))

export function ProjectReadmePreview({ project, sessionId, instanceUrl }: { project: Pick<Project, 'id' | 'name'> & Partial<Pick<Project, 'webUrl'>>; sessionId: string; instanceUrl: string }) {
  const t = useT()
  const treeQuery = useMemo<TreeQuery>(() => ({ kind: 'tree', projectId: project.id, path: '', page: 1 }), [project.id])
  const tree = useGitLabQuery(sessionId, treeQuery)
  const readme = chooseReadmeFile(tree.data ?? [])
  // The query cache keys its data by serialized parameters. No useMemo is
  // needed here, avoiding stale dependencies when the selected README changes.
  const blobQuery: BlobQuery | null = readme?.id
    ? { kind: 'blob', projectId: project.id, sha: readme.id }
    : null
  const blob = useGitLabQuery(sessionId, blobQuery)
  const repository = readme ? { projectId: project.id, path: readme.path } : undefined
  const markdown = Boolean(readme && (isMarkdownFilePath(readme.name) || /^readme$/iu.test(readme.name)))
  return <section aria-label={t('project.readme.label', { project: project.name })} className={styles.readme}>
    <h2 className={`${text.subtitle1} ${text.bold} ${styles.title}`}>{readme ? readme.name : t('project.overview.readme')}</h2>
    {tree.loading || readme && blob.loading ? <p className={`${text.body2} ${text.muted}`}>{t('project.readme.loading')}</p> : null}
    {tree.error ? <Alert tone="warning">{t('project.readme.listFailed', { message: tree.error.message })}</Alert> : null}
    {readme && blob.error ? <Alert tone="warning">{t('project.readme.loadFailed', { message: blob.error.message })}</Alert> : null}
    {tree.data && !readme ? <p className={`${text.body2} ${text.muted}`}>{tree.snapshot?.nextPage ? t('project.readme.notInFirstPage') : t('project.readme.none')}</p> : null}
    {blob.data && markdown ? <MarkdownLinkProvider instanceUrl={instanceUrl} projectUrl={project.webUrl} repository={repository} sessionId={sessionId}><div className={styles.body}><MockMarkdown body={blob.data.content} size="body1" /></div></MarkdownLinkProvider> : null}
    {blob.data && !markdown ? <Suspense fallback={null}><FullFileView content={blob.data.content} language="text" loading={false} /></Suspense> : null}
  </section>
}
