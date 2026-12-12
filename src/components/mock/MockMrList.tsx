import AccessTimeOutlinedIcon from '../../ui/icons/AccessTimeOutlined'
import CheckCircleOutlineOutlinedIcon from '../../ui/icons/CheckCircleOutlineOutlined'
import FilterListOutlinedIcon from '../../ui/icons/FilterListOutlined'
import SearchOutlinedIcon from '../../ui/icons/SearchOutlined'
import TextSnippetOutlinedIcon from '../../ui/icons/TextSnippetOutlined'
import { IconButton } from '../../ui/IconButton'
import { NavList } from '../../ui/NavList'
import { navItem } from '../../ui/navItem'
import { Pressable } from '../../ui/Pressable'
import styles from './MockMrList.module.css'
import { Tab, Tabs } from '../../ui/Tabs'
import { Input } from '../../ui/Input'

import { Tag, type TagTone } from '../../ui/Tag'
import { getDiscussionCount, type MockMergeRequest } from '../../mock/fixtures'
import { hairline } from '../../ui/lines'

export type MrFilter = 'all' | 'open' | 'merged' | 'closed' | 'needs-review'

interface MockMrListProps {
  allMergeRequests: MockMergeRequest[]
  mergeRequests: MockMergeRequest[]
  query: string
  filter: MrFilter
  selectedId: string
  onFilterChange: (filter: MrFilter) => void
  onQueryChange: (query: string) => void
  onSelect: (id: string) => void
}

const filterTabs: Array<{ key: MrFilter; label: string }> = [
  { key: 'needs-review', label: '要レビュー' },
  { key: 'open', label: 'オープン' },
  { key: 'all', label: 'すべて' },
  { key: 'merged', label: 'Merged' },
]

function stateLabel(mergeRequest: MockMergeRequest) {
  if (mergeRequest.state === 'merged') return 'Merged'
  if (mergeRequest.state === 'closed') return 'Closed'
  if (mergeRequest.reviewState === 'approved') return '承認済み'
  if (mergeRequest.reviewState === 'changes-requested') return '要修正'
  return '要レビュー'
}

function stateTone(mergeRequest: MockMergeRequest): TagTone {
  if (mergeRequest.state === 'merged') return 'info'
  if (mergeRequest.state === 'closed') return 'neutral'
  if (mergeRequest.reviewState === 'approved') return 'success'
  if (mergeRequest.reviewState === 'changes-requested') return 'error'
  return 'warning'
}

function filterCount(mergeRequests: MockMergeRequest[], filter: MrFilter) {
  if (filter === 'all') return mergeRequests.length
  if (filter === 'needs-review') {
    return mergeRequests.filter((mergeRequest) => mergeRequest.state === 'open' && mergeRequest.reviewState !== 'approved').length
  }
  return mergeRequests.filter((mergeRequest) => mergeRequest.state === filter).length
}

export function MockMrList({
  allMergeRequests,
  mergeRequests,
  query,
  filter,
  selectedId,
  onFilterChange,
  onQueryChange,
  onSelect,
}: MockMrListProps) {
  return (
    <section
      className={styles.box1}
      aria-label="Merge request一覧"
    >
      <div className={styles.stack1}>
        <div className={styles.stack2}>
          <div>
            <p className={styles.text1}>レビューキュー</p>
            <p className={styles.text2}>
              サンプルデータ · {mergeRequests.length}件のMR
            </p>
          </div>
          <IconButton label={filter === 'needs-review' ? 'すべて表示' : '要レビューだけ表示'} onClick={() => onFilterChange(filter === 'needs-review' ? 'all' : 'needs-review')} tooltip>
              <FilterListOutlinedIcon className={styles.icon1} />
            </IconButton>
        </div>
        <Input fill onChange={(event) => onQueryChange(event.target.value)} placeholder="タイトル・説明を検索" value={query} aria-label="タイトル・説明を検索" leading={<SearchOutlinedIcon className={styles.icon2} />} />
        <Tabs
          label="Merge requestの状態"
          onValueChange={(value: MrFilter) => onFilterChange(value)}
          value={filter}
          overflow="scroll"
        >
          {filterTabs.map(({ key, label }) => (
            <Tab key={key} label={`${label} ${filterCount(allMergeRequests, key)}`} value={key} />
          ))}
        </Tabs>
      </div>
      <hr className={`${hairline('top')} ${styles.divider1}`} />
      <div className={styles.box2}>
        {mergeRequests.length > 0 ? (
          <NavList>
            {mergeRequests.map((mergeRequest) => {
              const discussionCount = getDiscussionCount(mergeRequest)
              return (
                <Pressable
                  key={mergeRequest.id}
                  aria-current={selectedId === mergeRequest.id ? 'true' : undefined}
                  aria-label={`${mergeRequest.projectName} !${mergeRequest.iid} ${mergeRequest.title}`}
                  className={`${navItem} ${styles.item}`}
                  data-selected={selectedId === mergeRequest.id ? 'true' : undefined}
                  onClick={() => onSelect(mergeRequest.id)}
                >
                  <div className={styles.stack3}>
                    <div className={styles.stack4}>
                      <p className={styles.text3}>
                        {mergeRequest.projectPath} · !{mergeRequest.iid}
                      </p>
                      <Tag label={stateLabel(mergeRequest)} tone={stateTone(mergeRequest)} />
                    </div>
                    <div className={styles.box3}>
                      <span
                        className={styles.text4}
                      >
                        {mergeRequest.title}
                      </span>
                    </div>
                    <div className={styles.stack5}>
                      <div className={styles.avatar1}>
                        {mergeRequest.author.initials}
                      </div>
                      <p className={styles.text5}>
                        {mergeRequest.author.name}
                      </p>
                      <div className={styles.box4} />
                      <div className={styles.stack6}>
                        <TextSnippetOutlinedIcon className={styles.icon3} />
                        <p className={styles.text6}>{mergeRequest.files.length}</p>
                        <p className={styles.text7}>·</p>
                        <p className={styles.text6}>{discussionCount}</p>
                      </div>
                    </div>
                    <div className={styles.stack7}>
                      <CheckCircleOutlineOutlinedIcon className={styles.checksMark} data-passed={mergeRequest.checksPassed === mergeRequest.checksTotal ? 'true' : undefined} />
                      <p className={styles.text6}>{mergeRequest.checksPassed}/{mergeRequest.checksTotal} checks</p>
                      <div className={styles.box4} />
                      <AccessTimeOutlinedIcon className={styles.icon3} />
                      <p className={styles.text6}>{mergeRequest.updatedAt}</p>
                    </div>
                  </div>
                </Pressable>
              )
            })}
          </NavList>
        ) : (
          <div className={styles.paper1}>
            <p className={styles.text8}>一致するMRがありません</p>
            <p className={styles.text9}>検索語か状態を変えてみてください。</p>
          </div>
        )}
      </div>
    </section>
  )
}
