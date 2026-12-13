import AccessTimeOutlinedIcon from '../../ui/icons/AccessTimeOutlined'
import ArrowBackRoundedIcon from '../../ui/icons/ArrowBackRounded'
import FavoriteBorderOutlinedIcon from '../../ui/icons/FavoriteBorderOutlined'
import FavoriteOutlinedIcon from '../../ui/icons/FavoriteOutlined'
import SearchOutlinedIcon from '../../ui/icons/SearchOutlined'
import TextSnippetOutlinedIcon from '../../ui/icons/TextSnippetOutlined'
import { Button } from '../../ui/Button'
import place from '../../ui/place.module.css'
import { TextLink } from '../../ui/TextLink'
import { Tag, type TagTone } from '../../ui/Tag'
import { IconButton } from '../../ui/IconButton'
import { Tab, Tabs } from '../../ui/Tabs'
import { Input } from '../../ui/Input'
import { useMemo } from 'react'

import { EmptyState } from '../EmptyState'
import { getDiscussionCount, type MockMergeRequest, type MockProject } from '../../mock/fixtures'
import styles from './MockProjectPage.module.css'
import { panelFrame } from '../../ui/lines'

export type ProjectMrFilter = 'all' | 'open' | 'merged' | 'closed'

interface MockProjectPageProps {
  favorite: boolean
  filter: ProjectMrFilter
  mergeRequests: MockMergeRequest[]
  onBackToProjects: () => void
  onFilterChange: (filter: ProjectMrFilter) => void
  onOpenMr: (id: string) => void
  onQueryChange: (query: string) => void
  onToggleFavorite: () => void
  project: MockProject
  query: string
}

const filterTabs: Array<{ key: ProjectMrFilter; label: string }> = [
  { key: 'all', label: 'すべて' },
  { key: 'open', label: 'Open' },
  { key: 'merged', label: 'Merged' },
  { key: 'closed', label: 'Closed' },
]

function projectStateLabel(mergeRequest: MockMergeRequest) {
  if (mergeRequest.state === 'merged') return 'Merged'
  if (mergeRequest.state === 'closed') return 'Closed'
  if (mergeRequest.reviewState === 'approved') return '承認済み'
  if (mergeRequest.reviewState === 'changes-requested') return '要修正'
  return '要レビュー'
}

function projectStateTone(mergeRequest: MockMergeRequest): TagTone {
  if (mergeRequest.state === 'merged') return 'info'
  if (mergeRequest.state === 'closed') return 'neutral'
  if (mergeRequest.reviewState === 'approved') return 'success'
  if (mergeRequest.reviewState === 'changes-requested') return 'error'
  return 'warning'
}

function countForFilter(mergeRequests: MockMergeRequest[], filter: ProjectMrFilter) {
  return filter === 'all' ? mergeRequests.length : mergeRequests.filter((mergeRequest) => mergeRequest.state === filter).length
}

export function MockProjectPage({
  favorite,
  filter,
  mergeRequests,
  onBackToProjects,
  onFilterChange,
  onOpenMr,
  onQueryChange,
  onToggleFavorite,
  project,
  query,
}: MockProjectPageProps) {
  const results = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('ja-JP')
    return mergeRequests.filter((mergeRequest) => {
      const matchesStatus = filter === 'all' || mergeRequest.state === filter
      const searchable = `${mergeRequest.title} ${mergeRequest.description}`.toLocaleLowerCase('ja-JP')
      return matchesStatus && (!normalizedQuery || searchable.includes(normalizedQuery))
    })
  }, [filter, mergeRequests, query])

  const openCount = countForFilter(mergeRequests, 'open')
  const mergedCount = countForFilter(mergeRequests, 'merged')
  const closedCount = countForFilter(mergeRequests, 'closed')

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <div className={styles.header}>
          <Button aria-label="プロジェクト一覧へ戻る" className={place.alignStart} compact icon={<ArrowBackRoundedIcon />} onClick={onBackToProjects}>
            プロジェクト一覧
          </Button>
          <div className={styles.projectHead}>
            <div className={styles.projectAvatar}>
              {project.name.slice(0, 1)}
            </div>
            <div className={styles.titleBlock}>
              <div className={styles.titleRow}>
                <h1 className={styles.projectName}>
                  {project.name}
                </h1>
                <IconButton label={favorite ? `${project.name}をお気に入りから外す` : `${project.name}をお気に入りに追加`} onClick={onToggleFavorite} tooltip={favorite ? 'お気に入りを外す' : 'お気に入りに追加'}>
                    {favorite ? <FavoriteOutlinedIcon color="warning" className={styles.favoriteIcon} /> : <FavoriteBorderOutlinedIcon className={styles.favoriteIcon} />}
                  </IconButton>
              </div>
              <p className={styles.projectPath}>{project.path}</p>
              <p className={styles.projectDescription}>{project.description}</p>
            </div>
          </div>
          <div className={styles.summaryRow}>
            <Tag label={`${mergeRequests.length} MR`} />
            <Tag label={`${openCount} open`} tone="primary" />
            <p className={styles.meta}>{mergedCount} merged · {closedCount} closed</p>
            <p className={styles.metaDot}>·</p>
            <p className={styles.meta}>{project.activity}</p>
          </div>
        </div>

        <section className={`${panelFrame()} ${styles.mrSection}`} aria-label={`${project.name}のMerge requests`}>
          <div className={styles.sectionBody}>
            <div className={styles.sectionHeader}>
              <div>
                <h2 className={styles.sectionTitle}>Merge requests</h2>
                <p className={styles.sectionDescription}>このプロジェクトの変更を、現在と過去の両方から確認できます。</p>
              </div>
              <Input onChange={(event) => onQueryChange(event.target.value)} placeholder="タイトル・説明を検索" value={query} aria-label={`${project.name}のMRをタイトル・説明で検索`} leading={<SearchOutlinedIcon className={styles.searchIcon} />} />
            </div>
            <div className={styles.filterRow}>
              <Tabs
                label={`${project.name}のMerge request状態`}
                onValueChange={(value: ProjectMrFilter) => onFilterChange(value)}
                value={filter}
                overflow="scroll"
              >
                {filterTabs.map(({ key, label }) => <Tab key={key} label={`${label} ${countForFilter(mergeRequests, key)}`} value={key} />)}
              </Tabs>
              <p className={styles.resultCount}>{results.length}件</p>
            </div>
          </div>
        </section>

        {results.length > 0 ? (
          <ul aria-label={`${project.name}のMerge request一覧`} className={styles.mrList}>
            {results.map((mergeRequest) => (
              <article className={`${panelFrame()} ${styles.mrCard}`} key={mergeRequest.id}>
                <div className={styles.mrCardBody}>
                  <div className={styles.mrCardHead}>
                    <div className={styles.titleBlock}>
                      <div className={styles.titleRow}>
                        <p className={styles.mrIid}>!{mergeRequest.iid}</p>
                        <Tag label={projectStateLabel(mergeRequest)} tone={projectStateTone(mergeRequest)} />
                      </div>
                      <TextLink aria-label={`!${mergeRequest.iid} ${mergeRequest.title}を開く`} onClick={() => onOpenMr(mergeRequest.id)} truncate>
                        {mergeRequest.title}
                      </TextLink>
                    </div>
                    <Button aria-label={`MR !${mergeRequest.iid}を開く`} className={place.noShrink} compact kind="secondary" onClick={() => onOpenMr(mergeRequest.id)}>
                      開く
                    </Button>
                  </div>
                  <p className={styles.mrSummary}>
                    {mergeRequest.description}
                  </p>
                  <div className={styles.mrMetaRow}>
                    <p className={styles.meta}>{mergeRequest.author.name}</p>
                    <p className={styles.metaDot}>·</p>
                    <div className={styles.metaItem}>
                      <TextSnippetOutlinedIcon className={styles.metaIcon} />
                      <p className={styles.meta}>{mergeRequest.files.length} files</p>
                    </div>
                    <div className={styles.metaItem}>
                      <p className={styles.meta}>{getDiscussionCount(mergeRequest)} comments</p>
                    </div>
                    <div className={styles.metaSpacer} />
                    <div className={styles.metaItem}>
                      <AccessTimeOutlinedIcon className={styles.metaIcon} />
                      <p className={styles.meta}>{mergeRequest.updatedAt}</p>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </ul>
        ) : (
          <EmptyState
            description={query.trim() ? '検索語か状態を変えて、このプロジェクトのMRを探してください。' : filter === 'open' ? '現在オープンのMRはありません。過去のMRは「すべて」または「Merged」から確認できます。' : 'この条件に一致するMRはありません。'}
            title={query.trim() ? '一致するMRがありません' : `${filter === 'open' ? 'オープン' : filter === 'merged' ? 'Merged' : filter === 'closed' ? 'Closed' : '表示対象'}のMRがありません`}
          />
        )}
      </div>
    </main>
  )
}
