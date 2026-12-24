/* global window, document, performance, requestAnimationFrame, setTimeout, getComputedStyle, PerformanceObserver, Storage, PointerEvent, WheelEvent */
// Injected before the app loads (page.addInitScript). Collects long tasks, long animation frames and
// every animation frame, and offers conditions, actions and `__measure`, which runs one step of a
// scenario and waits until the screen has settled. `window.__perfConfig` is set by the runner first.
(() => {
  window.__lt = []
  window.__loaf = []
  window.__frames = []
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__lt.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  } catch {
    // Not supported by this browser.
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__loaf.push([e.startTime, e.duration, e.blockingDuration ?? 0])
    }).observe({ type: 'long-animation-frame', buffered: true })
  } catch {
    // Not supported by this browser.
  }
  // Every frame's timestamp, kept only while a step is measured; and when the MR list first showed,
  // from the start of navigation.
  let recording = false
  window.__listAt = null
  const onFrame = (time) => {
    if (recording) window.__frames.push(time)
    if (window.__listAt === null && window.__conds?.listShown(config().mr)) window.__listAt = performance.now()
    requestAnimationFrame(onFrame)
  }
  requestAnimationFrame(onFrame)

  const config = () => window.__perfConfig ?? {}

  // With autoRefresh false, the stored personal workspace reads as if 自動更新 were switched off
  // in the settings, so open reviews are not read again every 60 s while a step is measured.
  // __autoRefreshOff counts the reads it changed: 0 means the build stores the setting elsewhere.
  window.__autoRefreshOff = 0
  if (config().autoRefresh === false) {
    const getItem = Storage.prototype.getItem
    // The app reads the setting on every render that follows the workspace: the answer for the same
    // stored text is kept, so the change costs one parse per write.
    let last = { raw: undefined, answer: undefined }
    Storage.prototype.getItem = function (key) {
      const raw = getItem.call(this, key)
      if (typeof key !== 'string' || !key.endsWith(':personal-workspace')) return raw
      window.__autoRefreshOff += 1
      if (last.raw === raw) return last.answer
      let answer = raw
      try {
        const value = raw ? JSON.parse(raw) : {}
        answer = JSON.stringify({ ...value, settings: { ...value.settings, autoRefresh: false } })
      } catch {
        // Not JSON: left as it is, and the app falls back to its defaults.
      }
      last = { raw, answer }
      return answer
    }
  }
  const activeMain = () => document.querySelector('main[data-screen-active="true"]')
  const activeTabPanel = () => activeMain()?.querySelector('[data-screen-active="true"]') ?? null
  const vis = (el) => !!el && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  // Older commits have no data-diff-viewer: the tab's content stands in for it.
  const viewer = () => activeTabPanel()?.querySelector('[data-diff-viewer]') ?? activeTabPanel()
  const selectedTab = (index) => [...activeMain()?.querySelectorAll('[role=tab]') ?? []].at(index)?.getAttribute('aria-selected') === 'true'
  const scrollerOf = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return node
    }
    return document.scrollingElement
  }

  window.__conds = {
    listShown: (id) => vis(document.querySelector(`[data-list-row="true"][data-mr-id="${id}"]`)),
    mrShown: () => vis(activeMain()?.querySelector('h1')),
    // The MR with this title is on view.
    mrTitled: (title) => { const h1 = activeMain()?.querySelector('h1'); return vis(h1) && h1.textContent === title },
    tabSelected: (index) => selectedTab(index) && vis(activeTabPanel()),
    // The selected tab's own content is on view: only the Changes tab holds a diff viewer.
    tabContent: (index) => {
      const panel = activeTabPanel()
      if (!selectedTab(index) || !vis(panel)) return false
      const hasViewer = !!panel.querySelector('[data-diff-viewer], :is(.diff-rows, [data-diff-rows])')
      return index === config().changesTab ? hasViewer : !hasViewer && panel.textContent.length > 20
    },
    changesShown: () => vis(viewer()?.querySelector(':is(.diff-row, [data-diff-row=unified])')),
    // The first generated file is on view and its first and last rendered rows are highlighted. Older
    // commits that show a diff in pages render only the first page's rows; those whose rows carry no
    // data-line-index cannot tell: 'n/a' once their rows show.
    firstFileColored: () => {
      const v = viewer()
      if (vis(v?.querySelector(':is(.diff-row, [data-diff-row=unified])')) && !v.querySelector(':is(.diff-row, [data-diff-row=unified])[data-line-index]')) return 'n/a'
      const first = v?.querySelector(':is(.diff-row, [data-diff-row=unified])[data-line-index="0"]')
      if (!vis(first) || !(first.querySelector(':is(.line-action, [data-line-action])')?.getAttribute('aria-label') ?? '').startsWith(config().firstFile)) return false
      if (!first.querySelector('.hljs-keyword, [data-syntax~="hljs-keyword"]')) return false
      // Commits before 2026-11-05 show a diff in pages of 600 rows, with page controls labelled 行ページ
      // (the runner uses the Japanese locale). Commits from then to 2026-12-10 render every row, in pieces;
      // later ones render only the pieces near the view, and an empty piece stands for each of the others.
      const paged = !!v.querySelector('[aria-label="行ページ"]')
      const windowed = !!v.querySelector(':is(.diff-chunk, [data-window-piece])[data-empty]')
      const last = paged || windowed
        ? [...v.querySelectorAll(':is(.diff-row, [data-diff-row=unified])[data-line-index]')].at(-1)
        : v.querySelector(`:is(.diff-row, [data-diff-row=unified])[data-line-index="${config().firstFileRows - 1}"]`)
      return !!last?.querySelector('.hljs-keyword, [data-syntax~="hljs-keyword"]')
    },
    scrollDone: () => window.__scrollDone === true,
  }

  // A click as a reader's: the pointer goes down first. Only window hears it, so no control reacts to it, but idle work
  // that waits for the reader to stop (the emoji glyph warm-up in EmojiPicker.tsx) pauses as it does for a real click.
  const press = (el) => {
    window.dispatchEvent(new PointerEvent('pointerdown'))
    el.click()
  }

  window.__actions = {
    clickMr: (id) => press(document.querySelector(`[data-list-row="true"][data-mr-id="${id}"]`)),
    // Back from the open MR to the list with Esc, which works with and without the back button older versions had.
    back: () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })),
    // The MR's tab in the sidebar, by its iid: the labelled button that is a direct child of its list item (its pin and close buttons sit deeper).
    sidebarTab: (iid) => press([...document.querySelectorAll('nav li > [aria-label]')].find((el) => new RegExp(`!${iid}([^0-9]|$)`).test(el.getAttribute('aria-label')))),
    tab: (index) => press([...activeMain().querySelectorAll('[role=tab]')].at(index)),
    // Scrolls the active tab's scroller down by `px` every `interval` ms, `steps` times, as a wheel does. Each scroll
    // follows a wheel event, so the page sees a reader scrolling: the discussion stops holding its opening position
    // (DiscussionList.tsx), which would otherwise put the view back, and the emoji glyph warm-up pauses.
    scroll: ({ steps, px, interval }) => {
      window.__scrollDone = false
      const panel = activeTabPanel()
      const start = panel.querySelector(':is(.diff-row, [data-diff-row=unified])') ?? panel.querySelector('article, li, p') ?? panel
      const scroller = scrollerOf(start)
      let done = 0
      const step = () => {
        scroller.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: px }))
        scroller.scrollBy(0, px)
        done += 1
        if (done < steps) setTimeout(step, interval)
        else window.__scrollDone = true
      }
      step()
    },
    none: () => {},
  }

  /**
   * The same pure computation every time, run before each step: how fast the page could run just then.
   * It shares the renderer's CPU and the CPU slowdown with the steps, so it grows when other work on
   * the PC takes the CPU. The middle of three runs, in ms.
   */
  window.__speedCheck = () => {
    const once = () => {
      const t = performance.now()
      let h = 0
      for (let i = 0; i < 3e6; i += 1) {
        h = (h * 31 + (i % 97)) | 0
        h ^= h >>> 7
      }
      window.__speedSink = h
      return performance.now() - t
    }
    return [once(), once(), once()].sort((a, b) => a - b)[1]
  }

  const finite = (a) => { try { return a.effect && a.effect.getComputedTiming().endTime !== Infinity } catch { return true } }
  const inWindow = (list, from, to) => list.filter(([s, d]) => s + d > from && s < to + 1)

  /**
   * Runs an action and waits until every condition holds, no finite animation runs and `quiet` ms
   * have passed since the last long task ended. Times are relative to just before the action.
   * A condition that answers 'n/a' does not apply to this build: it is not waited for and has no time.
   */
  window.__measure = (action, actionArg, conds, opts = {}) => new Promise((resolve) => {
    const quiet = opts.quiet ?? 500
    const timeout = opts.timeout ?? 60000
    window.__frames = []
    recording = true
    const t0 = performance.now()
    window.__actions[action](actionArg)
    const firstTrue = conds.map(() => null)
    const notApplicable = conds.map(() => false)
    let tAnim = null
    const finish = (base, timedOut) => {
      recording = false
      const end = base ?? performance.now()
      const lts = inWindow(window.__lt, t0, end)
      const loafs = inWindow(window.__loaf, t0, end)
      resolve({
        t0,
        conds: firstTrue.map((t) => (t === null ? null : t - t0)),
        settled: base === null ? null : base - t0,
        longTasks: lts.map(([, d]) => d),
        loafs: loafs.map(([, d, b]) => [d, b]),
        // Frame timestamps up to the moment the screen settled, the first one being just before the action.
        frames: [t0, ...window.__frames.filter((t) => t > t0 && t <= end)],
        timedOut,
      })
    }
    const frame = () => {
      const now = performance.now()
      conds.forEach(([name, arg], i) => {
        if (firstTrue[i] !== null || notApplicable[i]) return
        const answer = window.__conds[name](arg)
        if (answer === 'n/a') notApplicable[i] = true
        else if (answer) firstTrue[i] = now
      })
      if (firstTrue.every((t, i) => t !== null || notApplicable[i])) {
        const running = document.getAnimations().some((a) => a.playState === 'running' && finite(a))
        if (running) tAnim = null
        else if (tAnim === null) tAnim = now
        if (tAnim !== null) {
          const lastEnd = window.__lt.reduce((m, [s, d]) => (s + d > t0 ? Math.max(m, s + d) : m), 0)
          const base = Math.max(...firstTrue.filter((t) => t !== null), tAnim, lastEnd)
          if (now - base >= quiet) return finish(base, false)
        }
      }
      if (now - t0 > timeout) return finish(null, true)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
})()
