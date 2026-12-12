import ArrowForwardRoundedIcon from '../ui/icons/ArrowForwardRounded'
import MergeTypeOutlinedIcon from '../ui/icons/MergeTypeOutlined'
import ReportProblemOutlinedIcon from '../ui/icons/ReportProblemOutlined'
import TimelineOutlinedIcon from '../ui/icons/TimelineOutlined'
import { ButtonLink } from '../ui/ButtonLink'
import { Pressable } from '../ui/Pressable'
import { textClass } from '../ui/textClass'
import surfaces from './surfaces.module.css'
import styles from './OverviewPage.module.css'
import { panelFrame } from '../ui/lines'

import { HealthPanel } from '../components/HealthPanel'
import { Tag } from '../ui/Tag'
import type { PageKey } from '../components/AppShell'

interface OverviewPageProps {
  onPageChange: (page: PageKey) => void
}

const modules = [
  {
    key: 'merge-requests' as const,
    title: 'Merge requests',
    description: 'レビュー待ちの変更を確認します。',
    icon: MergeTypeOutlinedIcon,
  },
  {
    key: 'issues' as const,
    title: 'Issues',
    description: '課題の一覧と次のアクションをまとめます。',
    icon: ReportProblemOutlinedIcon,
  },
  {
    key: 'pipelines' as const,
    title: 'Pipelines',
    description: '実行状況を軽く確認できる場所を用意します。',
    icon: TimelineOutlinedIcon,
  },
]

export function OverviewPage({ onPageChange }: OverviewPageProps) {
  return (
    <div className={surfaces.page}>
      <div className={surfaces.heading}>
        <span className={`${textClass('groupLabel', { tone: 'primary' })} ${styles.eyebrow}`}>
          Workspace overview
        </span>
        <h1 className={textClass('paneTitle')}>
          自分の GitLab 作業を、軽く始める
        </h1>
        <p className={`${textClass('lead', { tone: 'muted' })} ${surfaces.lead}`}>
          ここは個人向けクライアントの基礎画面です。まず実行環境を確かめ、接続レイヤーを追加したあとに各モジュールを育てていきます。
        </p>
        <div>
          <ButtonLink href="#mock" endIcon={<ArrowForwardRoundedIcon />} kind="secondary">
            UIモックを開く
          </ButtonLink>
          <span className={`${textClass('meta', { tone: 'muted' })} ${styles.mockNote}`}>
            サンプルデータで画面と操作を確認できます。GitLabには接続しません。
          </span>
        </div>
      </div>

      <HealthPanel />

      <div className={styles.modules}>
        <div className={styles.modulesHeader}>
          <div>
            <h2 className={textClass('sectionHeading')}>
              Workspace modules
            </h2>
            <p className={textClass('body', { tone: 'muted' })}>
              いずれも GitLab 接続後にデータを表示する領域です。
            </p>
          </div>
          <Tag label="未接続" />
        </div>
        <div className={styles.grid}>
          {modules.map(({ description, icon: Icon, key, title }) => (
            <div className={`${surfaces.card} ${panelFrame()}`} key={key}>
              <Pressable className={styles.open} onClick={() => onPageChange(key)}>
                <div className={styles.content}>
                  <div className={styles.cardBody}>
                    <div className={styles.cardTop}>
                      <div className={styles.tile}>
                        <Icon fontSize="small" />
                      </div>
                      <ArrowForwardRoundedIcon color="disabled" fontSize="small" />
                    </div>
                    <div className={styles.cardText}>
                      <h3 className={`${textClass('sectionSubheading')} ${styles.cardTitle}`}>
                        {title}
                      </h3>
                      <p className={textClass('body', { tone: 'muted' })}>
                        {description}
                      </p>
                    </div>
                  </div>
                </div>
              </Pressable>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
