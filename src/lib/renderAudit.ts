// Finds renders that changed nothing: after each React commit, it goes through the components that
// rendered and tells why each one did, from what React kept of its previous render.
//
// It listens where React DevTools does (__REACT_DEVTOOLS_GLOBAL_HOOK__), so it must be installed
// before react-dom loads, unless a hook is already there (React Refresh puts one in development).
// React calls the hook in production builds too. Components are named by their functions, so a
// minified build shows short names. Time is known only where React times renders: development
// builds and react-dom/profiling.
//
// It also counts the renders React started and threw away before a commit, from the marks React puts
// on the Performance panel with console.timeStamp. Those marks tell why and how long, not which
// components, and React puts them only in development builds and react-dom/profiling.
//
// installRenderAudit must stay self-contained, using nothing outside its own body: npm run perf
// injects its source text into the page (scripts/perf/run.mjs).

/**
 * Why a component rendered.
 * - mount: it appeared.
 * - state: its own state changed, or it had an update of its own.
 * - context: a context it reads has a new value.
 * - props: a prop has a new value.
 * - identity: only new objects or functions with the same content were passed (wasted: useMemo, useCallback).
 * - parent: nothing it receives changed; its parent rendered (wasted: memo).
 */
export type RenderCause = 'mount' | 'state' | 'context' | 'props' | 'identity' | 'parent'

export interface RenderRecord {
  name: string
  cause: RenderCause
  /** props: the props with a new value; identity: the props passed as new objects ("name()" for a function); context: the contexts. */
  keys: string[]
  /** Time React spent in this component alone, without its children; null where React does not time renders. */
  selfMs: number | null
  /** The named components above it that are not a library's (setLibrary), nearest last, at most three. */
  path: string
  /**
   * For a wasted render: the nearest component above it that rendered for a reason in the same
   * commit: the components above it, its name and why it rendered, with up to three props, such as
   * "MergeRequestScreen > Box > Styled(div) (props: children)". The chain of wasted renders starts there.
   */
  origin: string | null
}

export interface ComponentSummary {
  name: string
  /** Renders after the first, mounts excluded. */
  renders: number
  mounts: number
  /** Renders with cause parent or identity. */
  wasted: number
  parent: number
  identity: number
  /** For identity renders: how often each prop was passed as a new object with the same content. */
  identityKeys: Record<string, number>
  /** Time in renders and mounts, in wasted renders alone, and in the rest (needed); 0 where renders are not timed. */
  selfMs: number
  wastedMs: number
  neededMs: number
  /** Where one of its wasted renders happened, or else one of its renders. */
  path: string
}

export interface OriginSummary {
  /** A component and why it rendered, as in RenderRecord.origin. */
  origin: string
  /** The wasted renders below it, and their time. */
  wasted: number
  wastedMs: number
}

/**
 * Renders React started and threw away before a commit, by React's name for why:
 * - Interrupted Render, Interrupted Hydration: another update came first, so React started again.
 * - Prewarm: a component waited for data (suspended), so React threw the render away until the data came.
 *   React also gives this name to any render it threw away to render hidden content ahead of time instead.
 * - Teared Render: a store read with useSyncExternalStore changed during the render, so React rendered again.
 * React's "Suspended" mark is left out: it covers the wait after such a render, not a render.
 */
export interface DiscardedRenders {
  count: number
  /** From the start of each render to when React threw it away, waits between pieces of work included. */
  ms: number
  kinds: Record<string, { count: number, ms: number }>
}

export interface RenderSummary {
  commits: number
  rendered: number
  mounts: number
  wasted: number
  /** Whether React timed the renders: false makes every time 0. */
  timed: boolean
  /** Most wasted time first, or most wasted renders where renders are not timed. */
  components: ComponentSummary[]
  /** Where the wasted renders started, most wasted time first. */
  origins: OriginSummary[]
  /** The components that spent time in needed renders and mounts, most needed time first; empty where renders are not timed. */
  heavy: ComponentSummary[]
  discarded: DiscardedRenders
}

export interface RenderAudit {
  /** Starts recording, forgetting what was recorded before. */
  start(): void
  /** Stops recording and sums up what was recorded. */
  stop(): RenderSummary
  /** Sums up what was recorded so far, still recording. */
  peek(): RenderSummary
  /**
   * Names the components of libraries, such as MUI's: those with one of the names, or a name starting
   * with one of the prefixes. Paths, and so origins, leave them out, so they show the app's components.
   */
  setLibrary(names: string[], prefixes?: string[]): void
  readonly recording: boolean
}

export interface RenderAuditOptions {
  /** Called after each commit recorded, with the components that rendered in it. */
  onCommit?: (records: RenderRecord[]) => void
  /** Called for each render React threw away while recording, with React's name for why (DiscardedRenders). */
  onDiscard?: (kind: string, ms: number) => void
}

/**
 * What this app's audit leaves out of paths besides the components MUI exports (exportedComponents of
 * @mui/material): MUI's styled parts and inner components, Emotion's, React Transition Group's, MUI's
 * icons (Component), and the components without a name of their own.
 */
export const LIBRARY_PREFIXES = ['Mui', 'Styled(']
export const LIBRARY_NAMES = ['Anonymous', 'ForwardRef', 'Component', 'Insertion', 'NotchedOutline', 'SelectInput', 'SwitchBase', 'Ripple', 'TouchRipple', 'TabScrollButton', 'Transition', 'TransitionGroup', 'FocusTrap']

/** The names of the components a module exports: those starting with a capital letter. */
export function exportedComponents(module: object): string[] {
  return Object.keys(module).filter((name) => /^[A-Z]/.test(name))
}

/** Installs the audit on a window, or returns the one already installed there. It records nothing until start(). */
export function installRenderAudit(target: object, options: RenderAuditOptions = {}): RenderAudit {
  // The parts of React's internals read here: fibers, hooks and context dependencies.
  interface Hook { memoizedState: unknown, queue: unknown, next: Hook | null }
  interface ContextDependency { context: { displayName?: string }, memoizedValue: unknown, next: ContextDependency | null }
  interface Fiber {
    tag: number
    type: unknown
    elementType: unknown
    flags: number
    lanes: number
    memoizedProps: Record<string, unknown> | null
    memoizedState: unknown
    dependencies: { firstContext: ContextDependency | null } | null
    alternate: Fiber | null
    child: Fiber | null
    sibling: Fiber | null
    return: Fiber | null
    selfBaseDuration?: number
  }
  interface DevToolsHook {
    supportsFiber?: boolean
    renderers?: Map<number, unknown>
    inject?: (internals: unknown) => number
    onCommitFiberRoot?: (id: number, root: { current: Fiber }, ...rest: unknown[]) => void
    [key: string]: unknown
  }
  type Named = { displayName?: string, name?: string, render?: Named, type?: Named }
  const host = target as { __renderAudit?: RenderAudit, __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevToolsHook }
  if (host.__renderAudit) return host.__renderAudit

  // React's fiber tags and flags (react-reconciler ReactWorkTags, ReactFiberFlags). MemoComponent (14)
  // only wraps the component that renders, which has a fiber of its own below it.
  const FUNCTION = 0
  const CLASS = 1
  const FORWARD_REF = 11
  const SIMPLE_MEMO = 15
  const COMPONENT_TAGS = new Set([FUNCTION, CLASS, FORWARD_REF, SIMPLE_MEMO])
  const PERFORMED_WORK = 1

  let recording = false
  let commits = 0
  let records: RenderRecord[] = []
  let discarded: DiscardedRenders = { count: 0, ms: 0, kinds: {} }

  const nameOf = (fiber: Fiber): string => {
    const type = fiber.type as Named | null
    const element = fiber.elementType as Named | null
    if (fiber.tag === FORWARD_REF) return type?.displayName || type?.render?.displayName || type?.render?.name || 'ForwardRef'
    return element?.displayName || type?.displayName || type?.name || 'Anonymous'
  }
  let libraryNames = new Set<string>()
  let libraryPrefixes: string[] = []
  const inLibrary = (name: string) => libraryNames.has(name) || libraryPrefixes.some((prefix) => name.startsWith(prefix))
  const pathOf = (fiber: Fiber): string => {
    const names: string[] = []
    for (let up = fiber.return; up && names.length < 3; up = up.return) {
      if (!COMPONENT_TAGS.has(up.tag)) continue
      const name = nameOf(up)
      if (!inLibrary(name)) names.unshift(name)
    }
    return names.join(' > ')
  }

  // Whether two values have the same content: plain objects, arrays, dates and React elements are
  // compared by what they hold, as are sets and maps; functions with the same source text count as
  // the same. A large or deep value counts as changed.
  let budget = 0
  const same = (a: unknown, b: unknown, depth: number): boolean => {
    if (Object.is(a, b)) return true
    if (typeof a === 'function' && typeof b === 'function') return a.toString() === b.toString()
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
    budget -= 1
    if (depth > 8 || budget < 0) return false
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
      return a.every((item, index) => same(item, b[index], depth + 1))
    }
    if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    if (a instanceof Set || b instanceof Set) return a instanceof Set && b instanceof Set && a.size === b.size && [...a].every((item) => b.has(item))
    if (a instanceof Map || b instanceof Map) {
      if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false
      return [...a].every(([key, value]) => b.has(key) && same(value, b.get(key), depth + 1))
    }
    const x = a as Record<string, unknown>
    const y = b as Record<string, unknown>
    if (x.$$typeof !== undefined || y.$$typeof !== undefined) {
      return x.$$typeof === y.$$typeof && Object.is(x.type, y.type) && x.key === y.key && same(x.props, y.props, depth + 1)
    }
    const plain = (value: object) => { const proto = Object.getPrototypeOf(value); return proto === Object.prototype || proto === null }
    if (!plain(x) || !plain(y)) return false
    const keys = Object.keys(x)
    if (keys.length !== Object.keys(y).length) return false
    return keys.every((key) => Object.prototype.hasOwnProperty.call(y, key) && same(x[key], y[key], depth + 1))
  }

  const stateChanged = (prev: Fiber, next: Fiber): boolean => {
    if (next.tag === CLASS) return !Object.is(prev.memoizedState, next.memoizedState)
    // Hooks with an update queue hold state: useState, useReducer, useSyncExternalStore and the like.
    let a = prev.memoizedState as Hook | null
    let b = next.memoizedState as Hook | null
    while (a && b && typeof b === 'object' && 'next' in b) {
      if (b.queue && !Object.is(a.memoizedState, b.memoizedState)) return true
      a = a.next
      b = b.next
    }
    return false
  }

  const changedContexts = (prev: Fiber, next: Fiber): string[] => {
    const names: string[] = []
    let before = prev.dependencies?.firstContext ?? null
    for (let now = next.dependencies?.firstContext ?? null; now; now = now.next) {
      if (!before || !Object.is(before.memoizedValue, now.memoizedValue)) names.push(now.context.displayName || 'Context')
      before = before?.next ?? null
    }
    return names
  }

  const wastedCause = (cause: RenderCause) => cause === 'parent' || cause === 'identity'
  /** The records of the commit being gone through, by fiber: parents come before their children. */
  let rendered = new Map<Fiber, RenderRecord>()
  /**
   * Components of this commit whose changed props were all too large to compare, below a wasted render:
   * such a prop is most likely what the wasted render passed on, such as children, so the chain goes
   * on through them with the origin it had.
   */
  let passedOn = new Map<Fiber, string>()
  const originOf = (fiber: Fiber): string => {
    for (let up = fiber.return; up; up = up.return) {
      const through = passedOn.get(up)
      if (through) return through
      const above = rendered.get(up)
      if (!above) continue
      if (wastedCause(above.cause)) return above.origin ?? 'root'
      const keys = above.keys.length ? `: ${above.keys.slice(0, 3).join(', ')}${above.keys.length > 3 ? ', …' : ''}` : ''
      return `${above.path ? `${above.path} > ` : ''}${above.name} (${above.cause}${keys})`
    }
    return 'root'
  }
  /** Whether the nearest component above that rendered in this commit rendered for nothing. */
  const belowWasted = (fiber: Fiber): boolean => {
    for (let up = fiber.return; up; up = up.return) {
      if (passedOn.has(up)) return true
      const above = rendered.get(up)
      if (above) return wastedCause(above.cause)
    }
    return false
  }

  const examine = (fiber: Fiber, out: RenderRecord[]) => {
    const prev = fiber.alternate
    const record = (cause: RenderCause, keys: string[] = []) => {
      const r: RenderRecord = {
        name: nameOf(fiber), cause, keys, selfMs: typeof fiber.selfBaseDuration === 'number' ? fiber.selfBaseDuration : null, path: pathOf(fiber),
        origin: wastedCause(cause) ? originOf(fiber) : null,
      }
      rendered.set(fiber, r)
      out.push(r)
    }
    if (!prev) return record('mount')
    if ((fiber.flags & PERFORMED_WORK) === 0) return
    if (stateChanged(prev, fiber)) return record('state')
    const contexts = changedContexts(prev, fiber)
    if (contexts.length) return record('context', contexts)
    // An update scheduled on the component itself, such as useDeferredValue's second render.
    const ownUpdate = prev.lanes !== 0
    const before = prev.memoizedProps ?? {}
    const now = fiber.memoizedProps ?? {}
    const changed = before === now ? [] : [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((key) => !Object.is(before[key], now[key]))
    if (!changed.length) return record(ownUpdate ? 'state' : 'parent')
    let undecided = 0
    const real = changed.filter((key) => {
      budget = 2000
      const differs = !same(before[key], now[key], 0)
      if (differs && budget < 0) undecided += 1
      return differs
    })
    if (real.length && undecided === real.length && belowWasted(fiber)) passedOn.set(fiber, originOf(fiber))
    if (real.length) return record('props', real)
    if (ownUpdate) return record('state')
    record('identity', changed.map((key) => (typeof now[key] === 'function' ? `${key}()` : key)))
  }

  // Goes down the committed tree, skipping each part that was not rendered again: React then keeps
  // the previous children, so a fiber's child is its previous version's child.
  const onCommit = (root: { current: Fiber }) => {
    const out: RenderRecord[] = []
    rendered = new Map()
    passedOn = new Map()
    const stack: Fiber[] = [root.current]
    while (stack.length) {
      const fiber = stack.pop() as Fiber
      if (COMPONENT_TAGS.has(fiber.tag)) examine(fiber, out)
      if (fiber.alternate && fiber.child === fiber.alternate.child) continue
      for (let child = fiber.child; child; child = child.sibling) stack.push(child)
    }
    rendered = new Map()
    passedOn = new Map()
    commits += 1
    records.push(...out)
    options.onCommit?.(out)
  }

  const summarize = (): RenderSummary => {
    const byName = new Map<string, ComponentSummary>()
    const byOrigin = new Map<string, OriginSummary>()
    let timed = false
    for (const r of records) {
      let s = byName.get(r.name)
      if (!s) {
        s = { name: r.name, renders: 0, mounts: 0, wasted: 0, parent: 0, identity: 0, identityKeys: {}, selfMs: 0, wastedMs: 0, neededMs: 0, path: r.path }
        byName.set(r.name, s)
      }
      const ms = r.selfMs ?? 0
      timed ||= r.selfMs !== null
      s.selfMs += ms
      if (r.cause === 'mount') { s.mounts += 1; s.neededMs += ms; continue }
      s.renders += 1
      if (!wastedCause(r.cause)) { s.neededMs += ms; continue }
      const origin = r.origin ?? 'root'
      const o = byOrigin.get(origin) ?? { origin, wasted: 0, wastedMs: 0 }
      o.wasted += 1
      o.wastedMs += ms
      byOrigin.set(origin, o)
      if (!s.wasted) s.path = r.path
      s.wasted += 1
      s.wastedMs += ms
      if (r.cause === 'parent') s.parent += 1
      else {
        s.identity += 1
        for (const key of r.keys) s.identityKeys[key] = (s.identityKeys[key] ?? 0) + 1
      }
    }
    const components = [...byName.values()].sort((a, b) => b.wastedMs - a.wastedMs || b.wasted - a.wasted || b.selfMs - a.selfMs || b.renders - a.renders)
    const total = (pick: (s: ComponentSummary) => number) => components.reduce((n, s) => n + pick(s), 0)
    const origins = [...byOrigin.values()].sort((a, b) => b.wastedMs - a.wastedMs || b.wasted - a.wasted)
    const heavy = components.filter((s) => s.neededMs > 0).sort((a, b) => b.neededMs - a.neededMs)
    const kinds = Object.fromEntries(Object.entries(discarded.kinds).map(([kind, k]) => [kind, { ...k }]))
    return { commits, rendered: total((s) => s.renders), mounts: total((s) => s.mounts), wasted: total((s) => s.wasted), timed, components, origins, heavy, discarded: { ...discarded, kinds } }
  }

  let hook = host.__REACT_DEVTOOLS_GLOBAL_HOOK__
  if (!hook) {
    const renderers = new Map<number, unknown>()
    hook = {
      supportsFiber: true,
      renderers,
      inject: (internals) => { renderers.set(renderers.size + 1, internals); return renderers.size },
      onCommitFiberUnmount: () => undefined,
      onPostCommitFiberRoot: () => undefined,
      checkDCE: () => undefined,
    }
    host.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook
  }
  const previous = hook.onCommitFiberRoot
  hook.onCommitFiberRoot = function (this: unknown, id, root, ...rest) {
    if (recording) {
      try {
        onCommit(root)
      } catch (error) {
        // React's internals may change: a failing audit must not break the app.
        console.warn('render audit:', error)
      }
    }
    return previous?.call(this, id, root, ...rest)
  }

  // React marks a render it threw away on its Scheduler track: console.timeStamp(name, start, end,
  // track, "Scheduler ⚛", color) in react-dom (prepareFreshStack and performWorkOnRoot).
  const DISCARDED = new Set(['Interrupted Render', 'Interrupted Hydration', 'Prewarm', 'Teared Render'])
  const hostConsole = (target as { console?: { timeStamp?: (...args: unknown[]) => void } }).console
  const timeStamp = hostConsole?.timeStamp
  if (hostConsole && typeof timeStamp === 'function') {
    hostConsole.timeStamp = function (this: unknown, ...args: unknown[]) {
      const [kind, start, end, , group] = args
      if (recording && group === 'Scheduler \u269b' && typeof kind === 'string' && DISCARDED.has(kind) && typeof start === 'number' && typeof end === 'number') {
        const ms = end - start
        const k = discarded.kinds[kind] ?? { count: 0, ms: 0 }
        k.count += 1
        k.ms += ms
        discarded.kinds[kind] = k
        discarded.count += 1
        discarded.ms += ms
        options.onDiscard?.(kind, ms)
      }
      return timeStamp.apply(this, args)
    }
  }

  const audit: RenderAudit = {
    start: () => { records = []; commits = 0; discarded = { count: 0, ms: 0, kinds: {} }; recording = true },
    stop: () => { recording = false; return summarize() },
    peek: summarize,
    setLibrary: (names, prefixes = []) => { libraryNames = new Set(names); libraryPrefixes = prefixes },
    get recording() { return recording },
  }
  host.__renderAudit = audit
  return audit
}
