import MergeTypeOutlinedIcon from '../ui/icons/MergeTypeOutlined'
import ReportProblemOutlinedIcon from '../ui/icons/ReportProblemOutlined'
import TimelineOutlinedIcon from '../ui/icons/TimelineOutlined'

import { EmptyState } from '../components/EmptyState'
import { Tag } from '../ui/Tag'
import { textClass } from '../ui/textClass'
import surfaces from './surfaces.module.css'
import styles from './ModulePage.module.css'

export type ModuleKey = 'merge-requests' | 'issues' | 'pipelines'

const moduleDetails: Record<ModuleKey, {
  title: string
  eyebrow: string
  description: string
  emptyTitle: string
  emptyDescription: string
  icon: typeof MergeTypeOutlinedIcon
}> = {
  'merge-requests': {
    title: 'Merge requests',
    eyebrow: 'Review flow',
    description: 'レビュー中の変更を、自分の作業コンテキストに合わせて確認する領域です。',
    emptyTitle: 'Merge requests は未接続です',
    emptyDescription: 'GitLab の接続設定が完了すると、ここにレビュー対象を表示できます。現在はデータを読み込んでいません。',
    icon: MergeTypeOutlinedIcon,
  },
  issues: {
    title: 'Issues',
    eyebrow: 'Work queue',
    description: '課題の優先度と次に進める作業を整理する領域です。',
    emptyTitle: 'Issues は未接続です',
    emptyDescription: 'GitLab の接続設定が完了すると、ここに課題を表示できます。現在はデータを読み込んでいません。',
    icon: ReportProblemOutlinedIcon,
  },
  pipelines: {
    title: 'Pipelines',
    eyebrow: 'Delivery signal',
    description: 'パイプラインの状態と失敗の兆候を確認する領域です。',
    emptyTitle: 'Pipelines は未接続です',
    emptyDescription: 'GitLab の接続設定が完了すると、ここに実行履歴を表示できます。現在はデータを読み込んでいません。',
    icon: TimelineOutlinedIcon,
  },
}

export function ModulePage({ module }: { module: ModuleKey }) {
  const details = moduleDetails[module]
  const Icon = details.icon

  return (
    <div className={surfaces.page}>
      <div className={surfaces.heading}>
        <div className={styles.eyebrow}>
          <Icon color="primary" fontSize="small" />
          <span className={`${textClass('groupLabel', { tone: 'primary' })} ${styles.eyebrowText}`}>
            {details.eyebrow}
          </span>
        </div>
        <div className={styles.titleRow}>
          <h1 className={textClass('paneTitle')}>
            {details.title}
          </h1>
          <Tag label="未接続" />
        </div>
        <p className={`${textClass('lead', { tone: 'muted' })} ${surfaces.lead}`}>
          {details.description}
        </p>
      </div>
      <EmptyState description={details.emptyDescription} title={details.emptyTitle} />
    </div>
  )
}
