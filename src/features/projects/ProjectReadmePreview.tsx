import { ReadView } from '../../components/ReadView'
import { Alert } from '../../ui/Alert'
import { lazy, Suspense, useMemo } from 'react'

import { MarkdownLinkProvider } from '../../components/MarkdownLinks'
import { useT } from '../../i18n/useT'
import { isMarkdownFilePath } from '../../lib/markdownFiles'
import { MarkdownBody } from '../../components/MarkdownBody'
import type { BlobQuery, Project, TreeQuery } from '../../types/gitlab'
import styles from './ProjectReadmePreview.module.css'
import { chooseReadmeFile } from './readmeFiles'
import { ItemTitle, StatusText } from '../../ui/Text'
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
    <ItemTitle as="h2" className={styles.title} weight="bold">{readme ? readme.name : t('project.overview.readme')}</ItemTitle>
    <ReadView state={tree} loading={<StatusText>{t('project.readme.loading')}</StatusText>}
      failed={error => <Alert tone="danger">{t('project.readme.listFailed', { message: error.message })}</Alert>}
      warning={error => <Alert tone="warning">{t('project.readme.listFailed', { message: error.message })}</Alert>}
      isEmpty={() => !readme} empty={<StatusText>{tree.snapshot?.nextPage ? t('project.readme.notInFirstPage') : t('project.readme.none')}</StatusText>}>
      {() => <ReadView state={blob} loading={<StatusText>{t('project.readme.loading')}</StatusText>}
        failed={error => <Alert tone="danger">{t('project.readme.loadFailed', { message: error.message })}</Alert>}
        warning={error => <Alert tone="warning">{t('project.readme.loadFailed', { message: error.message })}</Alert>}>
        {data => markdown
          ? <MarkdownLinkProvider instanceUrl={instanceUrl} projectUrl={project.webUrl} repository={repository} sessionId={sessionId}><div className={styles.body}><MarkdownBody body={data.content} size="body1" /></div></MarkdownLinkProvider>
          : <Suspense fallback={null}><FullFileView content={data.content} language="text" loading={false} /></Suspense>}
      </ReadView>}
    </ReadView>
  </section>
}
