import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'

import { useNotify } from '../../components/feedbackContext'
import { ReadView } from '../../components/ReadView'
import type { MessageKey } from '../../i18n/i18n'
import { useT, type Translator } from '../../i18n/useT'
import { dateTimeFormat } from '../../lib/format'
import { SLOW_INTERACTION_MS, type OpenOperation, type TimingData, type TimingRecord, type TimingScreen } from '../../lib/timings/record'
import { readTimings } from '../../lib/timings/recorder'
import { summarizeTimings, withinDays, type OpenSummary, type ScreenSummary } from '../../lib/timings/summary'
import { Button } from '../../ui/Button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../ui/Dialog'
import { Row } from '../../ui/Row'
import { Body, Hint, Meta, SectionHeading, StatusText } from '../../ui/Text'
import { ToggleGroup, ToggleGroupItem } from '../../ui/ToggleGroup'
import styles from './TimingSettings.module.css'

const operationLabels: Record<OpenOperation, MessageKey> = {
  changes: 'settings.timings.operation.changes',
  discussion: 'settings.timings.operation.discussion',
  openMr: 'settings.timings.operation.openMr',
  openMrChanges: 'settings.timings.operation.openMrChanges',
  openMrDiscussion: 'settings.timings.operation.openMrDiscussion',
}
const screenLabels: Record<TimingScreen, MessageKey> = {
  mr: 'settings.timings.screen.mr',
  mrChanges: 'settings.timings.screen.mrChanges',
  mrDiscussion: 'settings.timings.screen.mrDiscussion',
  mrList: 'settings.timings.screen.mrList',
  mrOverview: 'settings.timings.screen.mrOverview',
  mrPipelines: 'settings.timings.screen.mrPipelines',
  project: 'settings.timings.screen.project',
  projects: 'settings.timings.screen.projects',
  settings: 'settings.timings.screen.settings',
  user: 'settings.timings.screen.user',
}
const periods = ['7', '30'] as const

function milliseconds(value: number, t: Translator) {
  return new Intl.NumberFormat(t.locale, { style: 'unit', unit: 'millisecond' }).format(value)
}

/** What was recorded on this device, added up, with the slowest operations. */
export function TimingDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const notify = useNotify()
  const [period, setPeriod] = useState<typeof periods[number]>('7')
  // Read again each time it opens, and not kept: the record goes on meanwhile.
  const read = useQuery({ gcTime: 0, queryFn: readTimings, queryKey: ['timings'], staleTime: Infinity })
  const data = read.data ? withinDays(read.data, Number(period)) : null
  const copy = async (shown: TimingData) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(shown, null, 1))
      notify({ message: t('settings.timings.copied'), severity: 'success' })
    } catch {
      notify({ message: t('settings.timings.copyFailed'), severity: 'error' })
    }
  }
  return <Dialog onOpenChange={onClose} open>
    <DialogTitle>{t('settings.timings.title')}</DialogTitle>
    <DialogBody dividers>
      <Row className={styles.period} gap={8}>
        <ToggleGroup required label={t('settings.timings.period')} onValueChange={setPeriod} value={period}>
          {periods.map((days) => <ToggleGroupItem key={days} value={days}>{t('settings.timings.days', { count: Number(days) })}</ToggleGroupItem>)}
        </ToggleGroup>
        <Button disabled={!data} onClick={() => { if (data) void copy(data) }} variant="outline">{t('settings.timings.copy')}</Button>
      </Row>
      <ReadView state={{ data, error: read.error, loading: read.isPending }} loading={<StatusText role="status">{t('app.loading')}</StatusText>}
        failed={() => <StatusText role="status">{t('settings.timings.readFailed')}</StatusText>}
        isEmpty={(shown) => !shown.records.length && !shown.days.length} empty={<StatusText role="status">{t('settings.timings.empty')}</StatusText>}>
        {(shown) => <TimingTables data={shown} />}
      </ReadView>
    </DialogBody>
    <DialogActions><Button onClick={onClose}>{t('settings.timings.close')}</Button></DialogActions>
  </Dialog>
}

function TimingTables({ data }: { data: TimingData }) {
  const t = useT()
  const { opens, screens, slowest } = summarizeTimings(data)
  const slow = milliseconds(SLOW_INTERACTION_MS, t)
  return <>
    {opens.length ? <TimingTable title={t('settings.timings.opens.title')} hint={t('settings.timings.opens.hint')}
      columns={[t('settings.timings.column.operation'), t('settings.timings.column.count'), t('settings.timings.column.median'), t('settings.timings.column.p95'), t('settings.timings.column.longest')]}>
      {opens.map((open) => <OpenRow key={`${open.operation}:${open.kept}`} open={open} />)}
    </TimingTable> : null}
    {screens.length ? <TimingTable title={t('settings.timings.screens.title')} hint={t('settings.timings.screens.hint', { slow })}
      columns={[t('settings.timings.column.screen'), t('settings.timings.column.interactions'), t('settings.timings.column.slow'), t('settings.timings.column.inp'), t('settings.timings.column.longest')]}>
      {screens.map((screen) => <ScreenRow key={screen.screen} screen={screen} slow={slow} />)}
    </TimingTable> : null}
    {slowest.length ? <TimingTable title={t('settings.timings.slowest.title')}
      columns={[t('settings.timings.column.operation'), t('settings.timings.column.when'), t('settings.timings.column.time')]}>
      {slowest.map((record, index) => <tr key={index}>
        <Cells values={[
          recordLabel(record, t),
          dateTimeFormat({ dateStyle: 'short', timeStyle: 'short' }, t.locale).format(record.at),
          milliseconds(record.kind === 'open' ? record.shown : record.duration, t),
        ]} />
      </tr>)}
    </TimingTable> : null}
  </>
}

function recordLabel(record: TimingRecord, t: Translator) {
  if (record.kind === 'open') return t(operationLabels[record.operation])
  const screen = t(screenLabels[record.screen])
  return record.input === 'key' ? t('settings.timings.slowest.key', { screen }) : t('settings.timings.slowest.pointer', { screen })
}

function OpenRow({ open }: { open: OpenSummary }) {
  const t = useT()
  const { before, http, network, render, saved } = open.parts
  return <tr>
    <Cells values={[t(operationLabels[open.operation]), open.count, milliseconds(open.median, t), milliseconds(open.p95, t), milliseconds(open.longest, t)]}
      details={[
        open.kept ? t('settings.timings.opens.kept') : null,
        t('settings.timings.opens.parts', { before: milliseconds(before, t), http: milliseconds(http, t), network: milliseconds(network, t), render: milliseconds(render, t), saved: milliseconds(saved, t) }),
        t('settings.timings.opens.sources', open.sources),
      ]} />
  </tr>
}

function ScreenRow({ screen, slow }: { screen: ScreenSummary; slow: string }) {
  const t = useT()
  const below = screen.interactions ? t('settings.timings.below', { time: slow }) : '–'
  return <tr>
    <Cells values={[t(screenLabels[screen.screen]), screen.interactions, screen.slow, screen.inp === null ? below : milliseconds(screen.inp, t), screen.longest === null ? below : milliseconds(screen.longest, t)]}
      details={[
        screen.frames ? t('settings.timings.screens.frames', { blocking: milliseconds(screen.blocking, t), count: screen.frames, longest: milliseconds(screen.longestFrame, t) }) : null,
        screen.abandoned ? t('settings.timings.screens.abandoned', { count: screen.abandoned }) : null,
      ]} />
  </tr>
}

function Cells({ details = [], values: [name, ...numbers] }: { details?: Array<string | null>; values: Array<string | number> }) {
  return <>
    <td>
      <Body as="span">{name}</Body>
      {details.map((detail, index) => detail ? <Meta as="span" className={styles.detail} key={index}>{detail}</Meta> : null)}
    </td>
    {numbers.map((value, index) => <td key={index}><Body as="span">{value}</Body></td>)}
  </>
}

function TimingTable({ children, columns, hint, title }: { children: ReactNode; columns: string[]; hint?: string; title: string }) {
  return <section aria-label={title} className={styles.section}>
    <SectionHeading level={3}>{title}</SectionHeading>
    {hint ? <Hint>{hint}</Hint> : null}
    <table className={styles.table}>
      <thead><tr>{columns.map((column) => <th key={column} scope="col"><Meta as="span">{column}</Meta></th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </section>
}
