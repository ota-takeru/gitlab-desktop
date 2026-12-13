import { Tab, Tabs } from '../../ui/Tabs'
import { Tooltip } from '../../ui/Tooltip'

import type { MockCommit } from '../../mock/commits'
import styles from './MockCommitTimeline.module.css'

export type MockCommitTimelineValue = 'overall' | string

interface MockCommitTimelineProps {
  commits: MockCommit[]
  onChange: (value: MockCommitTimelineValue) => void
  value: MockCommitTimelineValue
}

function TimelineDot({ selected }: { selected: boolean }) {
  return (
    <div aria-hidden="true" className={styles.dot} data-selected={selected ? 'true' : undefined} />
  )
}

function TimelineLabel({
  commit,
  selected,
  overall = false,
}: {
  commit?: MockCommit
  overall?: boolean
  selected: boolean
}) {
  const subject = overall ? 'すべての変更' : commit?.message.split('\n')[0] ?? ''
  const secondary = overall ? 'MR全体' : `${commit?.sha ?? '—'} · ${commit?.date ?? ''}`

  return (
    <div className={styles.label} data-selected={selected ? 'true' : undefined}>
      <div className={styles.dotLine}>
        <TimelineDot selected={selected} />
      </div>
      <p className={`${styles.line} ${styles.secondary}`}>
        {secondary}
      </p>
      <Tooltip side="bottom" align="start" content={commit?.message ?? subject} describes>
        <p className={styles.line}>
          {subject}
        </p>
      </Tooltip>
    </div>
  )
}

/**
 * Compact comparison strip for the changes view. The overall MR is always
 * the first stop, followed by commits in the order supplied by the API.
 */
export function MockCommitTimeline({ commits, onChange, value }: MockCommitTimelineProps) {
  return (
    <div aria-label="比較対象のタイムライン" className={styles.timeline}>
      <Tabs
        label="比較対象のタイムライン"
        onValueChange={(nextValue: MockCommitTimelineValue) => onChange(nextValue)}
        activateOnFocus
        value={value}
        overflow="scroll"
      >
        <Tab
          aria-label="MR全体"
          label={<TimelineLabel overall selected={value === 'overall'} />}
          value="overall"
        />
        {commits.map((commit) => {
          const selected = value === commit.id
          const label = <TimelineLabel commit={commit} selected={selected} />
          return (
            <Tab
              key={commit.id}
              aria-label={`${commit.sha} ${commit.message.split('\n')[0]}`}
              label={label}
              value={commit.id}
            />
          )
        })}
      </Tabs>
    </div>
  )
}
