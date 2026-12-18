import { ListOwner } from '../commands/rows'
import { Activity, memo, useEffectEvent, useLayoutEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react'
import { AppErrorBoundary } from '../../components/AppErrorBoundary'
import { fadeIn } from '../../components/paneMotion'
import { Preparation } from './Preparation'
import { ScreenActiveContext, ScreenActiveRefContext, useScreenActive } from './context'

function ScreenActivity({ active, children }: { active: boolean; children: ReactNode }) {
  const parentActive = useScreenActive()
  const interactive = parentActive && active
  const latest = useRef(interactive)
  useLayoutEffect(() => { latest.current = interactive }, [interactive])
  return <ScreenActiveRefContext value={latest}>
    <ScreenActiveContext value={interactive}>{children}</ScreenActiveContext>
  </ScreenActiveRefContext>
}

interface ScreenStackProps {
  activeKey: string | null
  children: ReactNode
  max: number
  keep?: readonly string[]
  coveredKey?: string | null
  covered?: ReactNode
  maxCovered?: number
  listClassName?: string
  listLabel?: string
  className?: string
  component?: 'div' | 'main' | 'section'
  arrivalBackground?: 'background.default' | 'surface.list'
  revealWhenReady?: boolean
  timeoutMs?: number
  onActivate?: (key: string) => void
}

type Entry = { key: string; list: boolean; ready: boolean }
type Stack = {
  entries: Entry[]
  recent: string[]
  current: string | null
  previous: string | null
  phase: 'preparing' | 'entering' | 'active'
  generation: number
}

const initial: Stack = { entries: [], recent: [], current: null, previous: null, phase: 'active', generation: 0 }

function navigate(stack: Stack, { activeKey, coveredKey, max, maxCovered, keep, revealWhenReady, listClassName }: ScreenStackProps): Stack {
  const changed = activeKey !== stack.current
  const current = stack.entries.find(entry => entry.key === activeKey)
  const previous = changed
    ? stack.phase === 'active' ? stack.current : stack.previous
    : stack.previous
  const under = activeKey === null || previous === activeKey ? null : previous
  // Only a replacement needs to wait. A nested stack's first screen passes
  // its reads to the surrounding preparation instead of starting a second one.
  const prepare = under !== null && revealWhenReady && !current?.ready
  const requested = [activeKey, coveredKey].filter((key): key is string => key != null)
  // Keep DOM order stable. Recency only determines which hidden entries are evicted.
  const entries = stack.entries.filter(entry => !changed || entry.ready || entry.key === coveredKey)
  for (const key of requested) {
    if (!entries.some(entry => entry.key === key)) entries.push({
      key, list: key === coveredKey || (listClassName !== undefined && !coveredKey),
      ready: key === coveredKey || !prepare,
    })
  }
  const lists = new Set(entries.filter(e => e.list).map(e => e.key))
  let slots = Math.max(1, max)
  let listSlots = Math.max(1, maxCovered ?? max)
  const recent = [...requested, ...stack.recent.filter(key => !requested.includes(key) && entries.some(entry => entry.key === key))]
    .filter(key => lists.has(key) ? listSlots-- > 0 : (key !== activeKey && keep?.includes(key)) || slots-- > 0)
  const retained = entries.filter(entry => recent.includes(entry.key) || entry.key === under)
  if (!changed && retained.length === stack.entries.length && retained.every((entry, i) => entry === stack.entries[i])
    && recent.length === stack.recent.length && recent.every((key, i) => key === stack.recent[i])) return stack
  return {
    current: activeKey, previous: under, entries: retained, recent,
    generation: stack.generation + Number(changed),
    phase: !changed ? stack.phase : under === null ? 'active' : prepare ? 'preparing' : 'entering',
  }
}

type Action = { commit: Stack } | { generation: number; event: 'ready' | 'entered' }

function advance(stack: Stack, action: Action): Stack {
  if ('commit' in action) return action.commit
  if (action.generation !== stack.generation) return stack
  if (action.event === 'ready' && stack.phase === 'preparing') {
    return { ...stack, phase: 'entering', entries: stack.entries.map(e => e.key === stack.current ? { ...e, ready: true } : e) }
  }
  if (action.event === 'entered' && stack.phase === 'entering') return { ...stack, phase: 'active', previous: null }
  return stack
}

export function ScreenStack(props: ScreenStackProps) {
  const { activeKey, coveredKey, children, covered, className, component = 'div', listClassName, arrivalBackground, timeoutMs = 1000 } = props
  const [snapshot, dispatch] = useReducer(advance, initial)
  const stack = navigate(snapshot, props)
  const { generation, phase, previous } = stack
  const arriving = useRef<HTMLDivElement>(null)
  const active = useScreenActive()
  const activated = useRef(-1)
  const focus = useEffectEvent((key: string) => props.onActivate?.(key))

  useLayoutEffect(() => {
    if (stack !== snapshot) dispatch({ commit: stack })
  }, [snapshot, stack])

  useLayoutEffect(() => {
    if (phase !== 'entering') return
    const animation = arriving.current?.getAnimations?.().find(item => item.playState === 'running')
    let cancelled = false
    const finish = () => { if (!cancelled) dispatch({ generation, event: 'entered' }) }
    // The promise belongs to this animation instance, including on cancellation.
    if (animation) void animation.finished.then(finish, finish)
    else finish()
    return () => { cancelled = true }
  }, [generation, phase])

  useLayoutEffect(() => {
    if (active && activeKey !== null && phase === 'active' && activated.current !== generation) {
      activated.current = generation
      focus(activeKey)
    }
  }, [active, activeKey, generation, phase])

  return <>{stack.entries.map(({ key, list }) => {
    const current = key === activeKey
    const under = key === previous
    const state = current ? phase : under && phase === 'preparing' ? 'active' : under || key === coveredKey ? 'covered' : 'hidden'
    const interactive = state === 'active'
    const hidden = state === 'hidden' || (state === 'covered' && !under)
    const Root = list && listClassName !== undefined ? 'section' : listClassName !== undefined ? 'main' : component
    const backgroundColor = list || arrivalBackground === 'surface.list' ? 'var(--list)' : 'var(--canvas)'
    const style = hidden ? { display: 'none' } : state === 'preparing'
      ? { position: 'absolute', inset: 0, opacity: 0 } as const
      : state === 'entering'
        ? { position: 'absolute', inset: 0, zIndex: 'var(--z-raised)', backgroundColor } as const
        : under ? { position: 'absolute', inset: 0, isolation: 'isolate' } as const : undefined
    return <Root key={key} data-state={state} data-screen-active={interactive ? 'true' : 'false'}
      aria-label={list && listClassName !== undefined ? props.listLabel : undefined}
      data-list-pane={list && listClassName !== undefined ? 'true' : undefined}
      className={[list ? listClassName ?? className : className, state === 'entering' && fadeIn].filter(Boolean).join(' ')}
      ref={state === 'entering' ? arriving : undefined} inert={!interactive} aria-hidden={!interactive || undefined} style={style}>
      <ScreenBody active={interactive} hidden={state === 'hidden'} waiting={state === 'preparing'}
        generation={state === 'preparing' ? generation : 0} dispatch={dispatch} timeoutMs={timeoutMs}
        retained={!current && key !== coveredKey}>
        {current ? children : key === coveredKey ? covered : null}
      </ScreenBody>
    </Root>
  })}</>
}

const ScreenBody = memo(function ScreenBody({ active, hidden, waiting, generation, dispatch, timeoutMs, retained, children }: {
  active: boolean; hidden: boolean; waiting: boolean; generation: number; dispatch: Dispatch<Action>
  timeoutMs: number; retained: boolean; children: ReactNode
}) {
  return <ScreenActivity active={active}>
    <Activity mode={hidden ? 'hidden' : 'visible'}>
      <Preparation waiting={waiting} timeoutMs={timeoutMs} onReady={() => dispatch({ generation, event: 'ready' })}>
        <AppErrorBoundary compact>
          <ListOwner value={!retained}>
            <Content retained={retained}>{children}</Content>
          </ListOwner>
        </AppErrorBoundary>
      </Preparation>
    </Activity>
  </ScreenActivity>
})

const Content = memo(function Content({ children }: { children: ReactNode; retained: boolean }) {
  return children
}, (prev, next) => next.retained || prev.children === next.children)
