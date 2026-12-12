# Measuring screen performance

`npm run perf` measures how the client's screens respond on large data, and compares builds with each other. Use it before and after a change that could make a screen slower or smoother. Then give the results in [Validation results](validation.md), as described under "Writing the results down" below.

## Running it

Microsoft Edge must be installed. The script drives the installed Edge with the Playwright package of this repository.

Compare the working tree with `main`:

```powershell
npm run perf -- --target main --target worktree
```

Measure the working tree alone:

```powershell
npm run perf
```

When the run ends, the report is in `output/perf/<time>/report.md`. Git ignores this folder. Building a commit for the first time takes about a minute. On the PC the scripts were written on, with the CPU slowed 4×, one run of the scenario took 1 to 2 minutes. The comparison above runs 2 targets × 5 rounds, so it takes 15 to 20 minutes.

| Option | Default | Meaning |
| --- | --- | --- |
| `--target <ref>` | `worktree` | A git ref, or `worktree` for this checkout with its uncommitted changes. Give it more than once to compare. The first target is the base. |
| `--runs <n>` | 5 | Number of rounds, each measuring every target once. |
| `--cpu <rate>` | 4 | How many times slower the CPU runs, 1 being full speed. |
| `--low-memory` | off | Starts the app with memory pressure simulated (`&lowMemory`). |
| `--auto-refresh` | off | Leaves 自動更新 (auto refresh) on. Without it, the script switches 自動更新 off, as described under "What is measured". |
| `--diff-lines <n>` | 3000 | Number of lines in the first diff file. Every fifth line is changed and shows as a removed row and an added row, so 3,000 lines show as 3,600 rows. |
| `--files <n>` | 40 | Number of extra diff files, 120 lines each. |
| `--threads <n>` | 60 | Number of threads added to the discussion, 3 comments each. |
| `--out <folder>` | `output/perf/<time>` | Where the results go. |
| `--no-switch` | off | Leaves out the steps from `returnDiscussion` to `switchMrAgain`, which go back and forth between tabs and MRs. |
| `--trace` | off | Saves a Chromium trace of each step, as described under "Tracing a step". |
| `--high-priority` | off | On Windows only: sets the Edge under test to High priority and turns off its power throttling (EcoQoS). |

Use `--no-switch` to compare with an older commit that lacks what these steps look for, such as the MRs in the sidebar or the back button. It also makes a run shorter. Use `--high-priority` when other work on the PC cannot be stopped.

To see how a screen slows down as the data grows, measure the same target with `--diff-lines` or `--threads` at several sizes. The script makes a separate build for each size.

## What is measured

Each run opens the fixture client (`?fixture=ready`) in a new browser context of headless Edge, at 1280×840. It then goes through these steps. Every MR of the fixture gets the large data. The scenario opens MR 101-42.

自動更新 (auto refresh) is off during the runs, as if switched off in the settings. With 自動更新 on, the app reads the open MR, the MR list, the to-do list and approvals again every 60 s (180 s with `--low-memory`), and when the window gets focus. It then renders them again. When such a read falls inside a step, the time of reading and rendering is added to the step. The script switches 自動更新 off by changing what the app reads from `personal-workspace` in `localStorage`, where the app stores its personal workspace. What is stored is left as it is. The report says whether this worked in every run. An older commit that stores the setting elsewhere keeps 自動更新 on.

| Step | Action | Conditions |
| --- | --- | --- |
| `load` | The page opens | cond0: the MR list shows |
| `openMr` | Click on the MR in the list | cond0: its title shows |
| `changes` | Click on the Changes tab | cond0: the tab is selected; cond1: the first rows show; cond2: the first file is highlighted from its first row to its last rendered row |
| `scrollDiff` | Scroll the diff down 900 px every 50 ms, 20 times | The last scroll is done |
| `discussion` | Click on the Discussion tab | cond0: its content shows |
| `scrollDiscussion` | Scroll the discussion down 900 px every 50 ms, 20 times | The last scroll is done |
| `returnChanges` | Click back to the Changes tab | cond0: the tab is selected; cond1: the first rows show |
| `returnDiscussion` | Click back to the Discussion tab | cond0: its content shows |
| `changesAgain` | Click back to the Changes tab once more | As `returnChanges` |
| `backToList` | Click on the back button of the MR | cond0: the MR list shows |
| `openOtherMr` | Click on a second MR (101-39) in the list | cond0: its title shows |
| `switchMr` | Click on the MR that `openMr` opened, in the sidebar | cond0: its title shows; cond1: the Changes tab is selected; cond2: the first rows show |
| `switchOtherMr` | Click on the MR that `openOtherMr` opened, in the sidebar | cond0: its title shows |
| `switchMrAgain` | Click on the MR that `openMr` opened, in the sidebar, once more | As `switchMr` |
| `end` | Force a garbage collection | – |

A step waits until all of these have happened:

- its conditions hold
- the last animation with an end stops
- the last long task ends

The step then ends 500 ms later, if no new animation or long task has started by then. For `load`, the wait is 1.5 s instead of 500 ms.

Older commits that show a diff in pages of 600 rows render only the first page, so their cond2 covers 600 rows, not 3,600. Compare cond2 with such a commit only as the time until the first page is highlighted.

Some commits render only the rows near the view, in pieces. On those commits, cond2 likewise covers only the first pieces rendered, up to their last row. On a commit that renders every row, cond2 waits until the whole first file, up to row 3,600, is highlighted. So cond2 does not measure the same thing on the two kinds of commit. Do not compare it between them.

On older commits whose diff rows carry no `data-line-index`, the script cannot tell when the first file is highlighted. On those commits, the `changes` step does not wait for cond2. The report shows cond2 as – and gives no ratio for it. The highlighting may then go on into `scrollDiff`. When cond2 shows as – for one target, do not report the ratios of `changes` and `scrollDiff` as differences. Write that they could not be compared.

In the Changes tab, a scroll moves the scrollable element that contains the first diff row. In the Discussion tab, it moves the scrollable element that contains the first article, list item or paragraph.

The actions stand in for a reader's input in two ways:

- Each scroll follows a wheel event on the scrolled element. Until the reader scrolls with a wheel, touch, pointer or key, the Discussion tab keeps the comment it opened at in view and moves the view back to it while threads mount.
- Each click follows a `pointerdown` event sent to `window` only, so no control reacts to it. The emoji picker loads its glyphs ahead of time while the page is idle, by measuring them on a canvas (`warmGlyphs` in `src/components/EmojiPicker.tsx`). It pauses for 1 s after a wheel, scroll, `pointerdown` or `keydown` on `window`. A reader's click pauses it, so a click step does too.

Runs made before this change, pull request #122, sent neither event, and `scrollDiscussion` scrolled up from the top of the discussion, so it did not move. These include runs 1 to 3 of "Screen performance after the Base UI migration" in [validation.md](validation.md). Do not compare their `scrollDiscussion`, or the main thread busy, script, layout and style of their click steps, with later runs. Why is in "Why layout rose, and the scenario fixed" in validation.md.

## Reading the report

For each step and each target, the report gives the median of each number. Lower is better for every number.

| Number | Meaning |
| --- | --- |
| settled | Time from the action until the conditions hold, the animations stop and the last long task ends, whichever is last. It does not include the 500 ms of waiting. |
| cond0–2 | Time until each condition first held. |
| frame p95 / p99 | The time between frames that 95% (p95) or 99% (p99) of frames were drawn within. Shown for the scrolling steps only. |
| longest frame | The longest time between two frames. |
| dropped frames (%) | Of the frames that were due, the share that were not drawn. A gap of n × 16.7 ms between two frames counts as n − 1 dropped frames, so a 50 ms gap counts as 2. |
| long tasks, total | The total length of main thread tasks of 50 ms or more that overlap the step. A task that overlaps the step only in part counts in full. |
| LoAF blocking | The total time that long animation frames blocked input. A long animation frame is a frame of 50 ms or more, as reported by the Long Animation Frames API. |
| speed check just before | Time the page took to run a fixed computation just before the step. See below. |
| main thread busy, script, layout, style | Time the page's main thread spent working, in total and on script, layout and style recalculation. |
| main thread CPU, renderer CPU | CPU time of the page's main thread, and of the page's whole renderer process. |
| DOM nodes | Nodes on the page at the end of the step. |
| JS heap | Memory the page's JavaScript holds, after `end` only. |

At 60 Hz, one frame lasts 16.7 ms. For `load`, settled and cond0 count from the start of the page load.

Main thread busy, script, layout and style are read from the CDP `Performance.getMetrics` counters before and after the step. They include work during the 500 ms of waiting. Unlike the times above, they do not depend on when the work happened, so they show how much work the step took.

Main thread CPU and renderer CPU are read the same way, from the `ThreadTime` and `ProcessTime` counters. They count only the time the thread or process ran on a CPU. So when other work on the PC takes the CPU, they grow less than the other times.

What to look at first:

- Click steps: settled, the conditions, long tasks, and main thread busy. The click steps are all steps except `load`, `end` and the two scrolling steps.
- Scrolling steps: frame p95, longest frame, and dropped frames.
- Memory: DOM nodes and JS heap at `end`.

With more than one target, a column headed `<target> ÷ <base> (lower/higher/pairs)` compares each target with the first. For each round, the target's value is divided by the base's. The ratio is the median of these, leaving out rounds where the base's value was 0. `pairs` is the number of rounds in which both the target and the base ran. Of those rounds, `lower` counts the ones where the target's value was lower than the base's, and `higher` the ones where it was higher. Equal values, such as 0 long tasks on both, count as neither.

When every pair is equal (0/0/5), there is no difference. Call it a difference when both of these hold:

- The ratio is below 0.90 or above 1.10.
- Every pair that differs goes the same way, as in 5/0/5, 0/5/5, or 3/0/5 with 2 equal pairs.

Otherwise, measure again with more rounds (`--runs 10`). If the pairs still split, report no clear difference. These thresholds are a rule of thumb, not derived from measurements.

The report also gives how busy the whole PC was during the runs, including the browser under test. In the runs made while the scripts were written, this value ranged from 21% to 50%. So a wide range alone does not show that other work was running. Close other apps before measuring. When the numbers vary much from round to round, check Task Manager.

Before each step from `openMr` to `switchMrAgain`, the script runs the same fixed computation in the page and records how long it took (speed check). The speed check runs on the same CPU as the steps, with the same slowdown. So it takes longer while other work on the PC uses the CPU. In runs on 2026-12-10, `scrollDiff` tended to take longer in the runs where its speed check took longer. For `discussion`, the link was not clear. With CPU slowed 4×, the speed check itself varied up to 4× between runs.

The usual time of the speed check differs between steps. So the report compares it within each step only. In three runs with CPU slowed 4×, the speed check before most steps took about 95–270 ms. Before `returnChanges`, it took only 25–40 ms in all three runs, and before `scrollDiscussion` 27 ms in one of them. That is about as long as without the slowdown. So the slowdown does not seem to apply evenly. Why is not known.

For each step, the report lists the runs in which the speed check took over 1.5 times its median for that step. In those runs, the numbers of the step may be high because of other work on the PC or the uneven slowdown. When the result of a comparison depends on such a step, measure again with fewer apps running.

Compare only targets measured in the same `npm run perf`, not results from different runs.

The report also gives the accessibility modes of Edge. The script reads them from `edge://accessibility` before and after the runs. While web accessibility is on, the browser keeps an accessibility tree and updates it as the page changes. The measured times of the steps include these updates. In a trace of a diff scroll on 2026-12-09, the main thread worked for 5.1 s. Updating the accessibility tree took 2.1 s of that.

On the PC the scripts were written on, web accessibility was on in the trace above, although nothing asked for it. It was off before and after the runs of `output/perf/refresh-off-1x`. Why and when Edge switches it on is not known, so compare targets measured in the same `npm run perf` only.

`results.jsonl` has every number of every run. This includes the count of layouts, the count of style recalculations, and the number of frames of 50 ms or more. `meta.json` records the options, the commits and the PC.

## Finding wasted renders

A wasted render is a render that React could have skipped. The component rendered again, but nothing it receives changed. The render audit finds them. Use it when a step is slow and you need to know which components render in it and why. It works in three places, with the same code (`src/lib/renderAudit.ts`):

- `npm run perf -- --render-audit`: the steps of the scenario, in React's profiling build (see "In npm run perf").
- The development server with `?renderAudit` in the address: whatever you do on the screen.
- Unit tests, with `recordRenders` from `src/test/renderAudit.ts`.

The audit also finds two kinds of render time that are not wasted renders. One is needed renders that take long. The other is renders that React threw away. See "Slow needed renders and renders thrown away".

### Deciding what to fix

1. In the step's part of the report, read **Where they started** from the top row. The top row is the origin with the most wasted time below it. An origin is described under "Where a chain started". Compare the wasted time with the step's main thread busy time in the same run with `--render-audit`. When the wasted time is small next to it, wasted renders are not what makes the step slow.
2. In the table of components below it, find the components under that origin. The report does not link them to the origin. So look for the origin's name, or the components written before it, in the `where` column of each component.

   `where` holds only the three nearest components above that are the app's, not a library's (see "Where a chain started"). So when three or more of the app's components lie between a component and the origin, the component's `where` shares none of its components with the origin. For such a component, follow the components above it in the code.

   Look at how their renders were wasted:
   - When their renders are under `wasted: same content`, they got new objects or functions with the same content. Pass the same ones, with `useMemo` or `useCallback` in the component that makes them. The report names these props in the column of props passed as new objects with the same content.
   - When their renders are under `wasted: parent rendered`, nothing they get changed. Wrap them in `memo`.

   The origin itself rendered for a reason, and needs no fix when the reason is real. Its reason is `props` when a prop holds something different, or something too large to compare, such as the `children` of a long list.

   The component above the origin made those props. It may make different props on every render, although what the origin shows has not changed. Then make the component above pass the same ones. If the origin is not wrapped in `memo`, wrap it too. Otherwise the origin renders again with its parent, and the chain only starts one level higher.
3. Run the audit again with two targets (see "In npm run perf"), and check that the wasted renders of those components are gone.
4. Add a unit test so that they do not come back (see "In unit tests").

On the development server, read `origins` from `__renderAudit.stop()` first, as in step 1, and then `components`, as in step 2 (see "On the development server").

### Why a component rendered

After each React commit, the audit looks at each component that rendered in it. It compares the component with its previous render and gives one cause. The last column tells where the report counts each cause.

| Cause | Meaning | Wasted | Column in the report |
| --- | --- | --- | --- |
| mount | It appeared. | No | Only in the step's totals, as mounts, not as renders |
| state | Its own state changed, or React rendered it again on its own, as it does for `useDeferredValue`. | No | – |
| context | A context it reads has a new value. | No | – |
| props | A prop has a new value. | No | – |
| identity | Only new objects or functions with the same content were passed. | Yes | `wasted: same content` in the table of components |
| parent | Nothing it receives changed. Its parent rendered, and it is not wrapped in `memo`. | Yes | `wasted: parent rendered` in the table of components |

Plain objects, arrays, dates, sets, maps and React elements are compared by what they hold. The items of a set and the keys of a map must be the same values, not copies, so a new set of new objects counts as changed. A value too large or too deep to compare counts as changed.

Two functions with the same source text count as the same. A function made again on every render looks the same each time, but it may hold other values. So read an `identity` render with a function prop (shown as `onClick()`) as a likely waste, not a sure one.

### Where a chain started

For each wasted render, the audit records its origin. The origin is the nearest component above it whose render was not wasted. The chain of wasted renders below it started there. The report shows origins under **Where they started**. `__renderAudit` and `results.jsonl` show them under `origins`. For `__renderAudit`, see "On the development server".

An origin begins with up to three of the app's components above it. Then come its name and why it rendered, with up to three of the props that changed. For example, `ChangesTab > DiffViewer > Row > Styled(div) (props: children)` means that a `Styled(div)` rendered for new `children`, and the wasted renders below it followed. The `Styled(div)` is in `Row`, which is in `DiffViewer`, which is in `ChangesTab`.

A value too large to compare counts as changed, so its component rendered for `props`. There is one exception. When only such props changed, and the render of the component above was wasted, the component is not an origin. The chain then goes on through it, and its origin is the origin of the component above. For example, a box that holds 3,600 rows gets `children` too large to compare. When its parent's render was wasted, the box is not an origin.

Components are named by their functions. Components with the same name count together, in one row. A library's components show under their own names, such as Base UI's parts.

In an origin and in the `where` column, the components written before a name are the app's only. The audit leaves out the components without a name of their own, and the names that MUI's components had, so that the paths compare with the runs from before MUI was removed (s0-perf). It leaves out:

- in `npm run perf` only, the names that `@mui/material` 9.5.0 exported, such as `Box`, `Grid` and `Tooltip`, kept in `scripts/perf/mui-components.json`. An app component with one of these names, such as the app's `Tooltip`, is left out too
- the names that start with `Mui` or `Styled(`
- the names in `LIBRARY_NAMES` in `src/lib/renderAudit.ts`. These are the names of MUI's inner components, such as `NotchedOutline`, of MUI's icons (`Component`), of Emotion's `Insertion` and of React Transition Group's `Transition` and `TransitionGroup`, and components without a name of their own, such as `Anonymous`.

The audit leaves these components out in `npm run perf`. On the development server, it leaves out those of the last two rules. In unit tests, origins and the `where` column keep every component. An app component is left out too when its name matches one of the rules above.

### Slow needed renders and renders thrown away

A needed render is a render that was not wasted. It is a mount, or a render for `state`, `context` or `props`. The time of a component's needed renders is its needed time.

A needed render can still be slow, for example when a component draws a long list. The audit lists the components with the most needed time. To make them faster, render less. For example, show only the visible rows, or split the component so that only the changed part renders.

React sometimes starts a render and throws it away before it commits. The audit counts these renders by the reason that React gives them:

- `Interrupted Render`, `Interrupted Hydration`: another update came first, so React started again.
- `Prewarm`: a component waited for data (suspended), so React threw the render away. React renders again when the data comes. React also gives this name to any render it threw away to render hidden content ahead of time instead.
- `Teared Render`: a store read with `useSyncExternalStore` changed during the render, so React rendered again.

The audit reads these from the marks that React puts on the Performance panel of the browser's developer tools. The marks tell why and how long, but not which components rendered. The Performance panel shows the same marks on the `Scheduler ⚛` track. It does not show the components of a render thrown away either: React marks the components only for the renders it commits.

The time of such a render runs from its start to when React threw it away. It includes the pauses in which React let the browser do other work, so it can be far longer than the work itself.

For example, on 2026-12-10, three runs were made of the code after 546e378. In them, `changes` listed `DiffViewer` first, with 1,757 ms of needed time per run. In `returnChanges`, React threw away one `Interrupted Render` per run. It was 1,073, 1,026 and 316 ms long in the three runs, including the pauses.

### In npm run perf

```powershell
npm run perf -- --render-audit --runs 3
```

To see how a change moved the renders, give two targets, as described under "Running it": `npm run perf -- --render-audit --runs 3 --target main --target worktree`. The audit is put in the page from this checkout, so a commit from before the audit was added can be compared too.

With `--render-audit`, the target is built with React's profiling build (`react-dom/profiling`), which times each component's render. The audit runs in the page from before the app loads.

Wasted time is the time of the wasted renders. Each render counts only the component's own time, without its children. A component's wasted time covers its own wasted renders. An origin's wasted time covers the wasted renders below it. For each step, the report adds:

- The number of commits, renders, mounts and wasted renders, per run on average.
- The renders React threw away before a commit, by reason, with their count and time.
- The components with the most needed time. For each component, the report gives:
  - its renders and its mounts
  - its needed time
  - all its time: its needed and wasted time together
  - `where`
- **Where they started**: the origins with the most wasted time below them.
- The components with the most wasted time. For each component, the report gives:
  - its renders, and the wasted ones by cause
  - its wasted time
  - the props passed as new objects with the same content
  - `where`: up to three of the app's components above it, nearest last

In both tables, `where` is taken from one of the component's wasted renders, or from one of its renders when none was wasted. So in the table of needed time, `where` may show a place where the component's render was wasted.

For each step, `results.jsonl` keeps the 40 components and 20 origins with the most wasted time. It also keeps the 20 components with the most needed time, under `heavy`. A component that was not among a run's 40 with the most wasted time, or among its 20 with the most needed time, counts as 0 for that run in the mean of that table. So the lower rows of the report may read lower than they were.

The totals say "Renders were not timed in this build" when React did not time the renders, and also when nothing rendered in the step, as in `scrollDiff` at times.

The audit itself takes time after each commit, and the profiling build is slower than the production build. So the times of a run with `--render-audit` are not comparable with those of a run without it. Measure times and audit renders in separate runs.

The counts vary between runs too. The same step of the same commit can render a different number of times. In three runs of the code after 546e378 on 2026-12-10, `returnChanges` rendered 2,943 to 5,159 times. Why is not known. How React batches and interrupts updates, depending on timing, may be the cause.

The report gives the mean per run. Use `--runs 3` or more when you compare counts. A component that has wasted renders on every run shows already in one run, as in the example below.

For example, 6cc8299 is the commit before the fix described under "Returning to the Changes tab" in [Validation results](validation.md). In each run of it, `returnChanges` listed `UnifiedRows` with 72 renders. All of them were under `wasted: same content`, with `folds` as the prop. The 3,600 renders of `LineThreads` below them were under `wasted: parent rendered`. After the fix, `returnChanges` lists neither component.

The top origin of `returnChanges` on 6cc8299 was `ChangesTab > DiffViewer > Row > Styled(div) (props: children)`, with 3,725 wasted renders below it per run. That origin is no longer among the top origins of `returnChanges`.

### On the development server

Open the app with `?renderAudit`, for example `http://localhost:1420/?fixture=ready&renderAudit`. From the start, the audit writes a commit to the browser console as a collapsed group when the commit has wasted renders, or needed renders of 1 ms or more. The group holds up to two tables:

- the wasted renders, with the component, the cause, the props, the time, where it is, and its origin
- the needed renders of 1 ms or more, the slowest first, with the component, the cause, the props or contexts that changed, the time, and where it is

Each render that React threw away is written as a line of its own, such as `render audit: React threw a render away (Interrupted Render, 1.7 ms)`.

The audit is also at `window.__renderAudit` in every development build, without `?renderAudit`. This is useful in the desktop app (`npm run desktop:dev`), where the address cannot be changed. In the console:

- `__renderAudit.start()` starts recording and writing commits to the console.
- `__renderAudit.peek()` gives the totals so far.
- `__renderAudit.stop()` stops and gives the totals:
  - `components` and `origins`, the most wasted time first
  - `heavy`, the most needed time first
  - `discarded`, the renders React threw away

`console.table(__renderAudit.stop().components)` shows the components as a table.

The development build of React times the renders too. It renders each component twice in `StrictMode`; the audit counts the two as one. A production build contains none of this code.

The audit can fail on a commit, for example after React was updated and its internals changed. Then it writes a `render audit:` warning to the console and leaves that commit out. The app goes on.

### In unit tests

Every test file has the audit installed (`src/test/renderAudit.setup.ts`). It records only inside `recordRenders`:

```tsx
import { recordRenders, rendersOf } from '../../test/renderAudit'

const { rerender } = render(view())
const summary = await recordRenders(() => { rerender(view()) })
expect(rendersOf(summary, 'UnifiedRows').wasted).toBe(0)
```

`rendersOf` gives one component's numbers, with zeros when it did not render. The numbers are the fields of `ComponentSummary` in `src/lib/renderAudit.ts`, such as `renders`, `mounts`, `wasted`, `parent`, `identity`, `identityKeys` and `neededMs`.

To check that a component no longer renders for nothing, but may still render for a reason, compare `wasted` with 0. To check that it does not render again, compare `renders` with 0. `renders` does not count mounts. If the component must not appear either, compare `mounts` with 0 too.

`summary.discarded.count` gives the number of renders React threw away. The test environment lacks `console.timeStamp` and `performance.measure`. React needs them to mark the renders it throws away. So `src/test/renderAudit.setup.ts` puts empty ones in place before React loads.

### The render budget

`src/features/renderBudget.test.tsx` stops a change from making the screens render more unnoticed. It runs the steps of the `npm run perf` scenario on the fixture client in jsdom. It runs them from `load` to `switchMrAgain`, including the scrolling steps. It counts the renders of each step. It compares two of the counts with the values kept in `src/features/renderBudget.json`:

- `rendered`: renders of components already on the screen, needed or not. Mounts are not counted.
- `wasted`: renders with the cause `identity` or `parent` (see "Why a component rendered").

The file also keeps `mounts`, which the test does not compare.

`npm test`, `npm run test:watch`, `npm run check`, and `npm run test:coverage` all include the test. CI runs `npm run test:coverage`. It is left out only when you name test files on the command line and this one is not among them. Run alone, it takes about 25 seconds.

#### When it fails

`rendered` and `wasted` may each differ from the file, in either direction. The allowed difference is 8% or 20 renders, whichever is larger. This covers the few renders most steps move from run to run. It also covers `openMr`, which moves by about 6%. In some runs, `openMr` renders the Overview tab once more.

When `rendered` or `wasted` of a step goes past that range, the message names the step and which of the two went past. It shows the value in the file and the value in this run. It says `more` or `fewer`. For `more`, read "When it fails with more renders" below. For `fewer`, read "When it fails with fewer renders".

It also lists the components whose renders moved most, such as `IconButton 72 → 96`. The file keeps renders per component only for this list. It keeps them only for components with 10 renders or more. So when only components under 10 renders moved, the message lists none.

Two other messages come from a change to the steps of the scenario. Record the numbers again for both (see "Recording the numbers"):

- `<step>: not in renderBudget.json`: a step was added or renamed.
- `<step>: in renderBudget.json but no longer measured`: a step was removed or renamed.

Three failures come before any comparison. The recording run fails the same way, so recording the numbers does not clear them. The three are:

- `Nothing to click: the screen differs from what the scenario expects.`: the element a step clicks is missing.
- `step <step>: the screen did not get ready`: in 20 seconds, the screen did not show what the step waits for. Either the change altered the screen, or the machine ran slowly. The machine runs slowly, for example, when other tests run alongside. Run the test again alone first. If the same step fails again, take it that the screen changed, and change the step.
- The whole test times out after 300 seconds. After each step, the test waits until 500 ms pass without a commit. Most often, the commits of a step did not stop, for example because an effect changes state on every render. It can also happen when the machine runs slowly. Run the test again alone first. If it times out again, look for a step whose commits do not stop.

The steps, with what each clicks and waits for, are in `renderBudget.test.tsx`. When the change alters the screen so that a step no longer works, change the step there to match.

#### When it fails with more renders

1. See which number went past. When `wasted` did, the new renders are ones React could skip. This test is there to stop such renders. Fix their cause. Record them only when you judge they are not worth fixing, and write why in the pull request's description. When only `rendered` did, check that the change is meant to make the step render more, for example because it puts more on the screen.
2. Find the components. Run `npm run perf -- --render-audit`. It runs the whole scenario, and its report has a part for each step (see "Reading the report"). In the step's part, look for the components the message lists (see "Finding wasted renders").

   The report keeps only the components with the most wasted or needed time. So a listed component may be missing from the report, or the message may list none. Then look elsewhere in the step's part, as the next sentences describe. When `wasted` went past, read **Where they started** from the top. When only `rendered` did, read the components with the most needed time (see "Slow needed renders and renders thrown away"). Compare which components render, not how many times (see "What the test cannot see").
3. Fix the renders that are not needed. If the new renders are needed, record the numbers. The change to `renderBudget.json` then shows in the pull request for the reviewer. In the pull request's description, write which components of which step render more, and why.

#### When it fails with fewer renders

Fewer renders may mean that something is no longer shown. So first check that the components that render less should still be on the screen. Then record the numbers. The test fails here so that the file keeps the gain, and a later change cannot take it back unnoticed.

#### Recording the numbers

With `RENDER_BUDGET_UPDATE` set, the test compares nothing. It writes the numbers of the run to `renderBudget.json` instead. Any value that is not empty turns recording on, even `0`. The test writes the file at its path from the repository's root. So run it from the root.

In PowerShell:

```powershell
$env:RENDER_BUDGET_UPDATE = '1'; npx vitest run src/features/renderBudget.test.tsx; Remove-Item Env:RENDER_BUDGET_UPDATE
```

In bash:

```bash
RENDER_BUDGET_UPDATE=1 npx vitest run src/features/renderBudget.test.tsx
```

The file takes the numbers of that one run for every step. So the steps that did not fail change too, by as much as they move from run to run (see "When it fails").

Run the test again without the variable. This checks that another run stays within the allowed difference from the recorded numbers. Commit `renderBudget.json` with the change.

The file does not keep where it was recorded. CI runs on ubuntu-24.04 with coverage. No one has checked whether it counts the same numbers as a run on Windows. When the test fails only in CI just after numbers were recorded on Windows, suspect this difference.

#### What the test cannot see

These limits matter when the test passes, and when `npm run perf` disagrees with it.

- jsdom lays nothing out and has no `IntersectionObserver`. `src/test/fakeIntersectionObserver.ts` stands in for `IntersectionObserver` with a made-up layout. So the scrolling steps run. But what is in view differs from what is in view in a browser. So lists that draw only the rows on view may render other rows than in a browser. `scrollDiscussion` also scrolls down from the top of the discussion, while `npm run perf` scrolls up from near its end.
- It covers only the screens of the scenario: the MR list, an MR's tabs and switching between MRs.
- It counts renders only. It does not measure their time, and does not count the renders React threw away. A change in mounts does not fail it.
- It renders the fixture data in React's development build. `npm run perf` renders larger data in a production build, or in React's profiling build with `--render-audit`. The test does not see renders that only the larger data or those builds cause.

## Tracing a step

To see where a step spends its time, run with `--trace`. It saves a Chromium trace of each step, with CPU samples, in `<out>/traces/<target>-<round>-<step>.json`. Rounds are counted from 0. Summarize one or more traces:

```powershell
node scripts/perf/trace-summary.mjs output/perf/<time>/traces/worktree-0-changes.json
```

It lists the main thread's time by trace event and by JavaScript function. Trace events include `Layout`, and `UpdateLayoutTree`, which is style recalculation. With several traces, it gives the mean per trace. With `--timeline 15`, it lists instead each main thread task of 15 ms or more in one trace. For each task, it gives when the task started and what took most of its time:

```powershell
node scripts/perf/trace-summary.mjs output/perf/<time>/traces/worktree-0-changes.json --timeline 15
```

Tracing slows the page. In a traced run, the trace event `V8.InvokeApiInterruptCallbacks` can take a large share of a step. So do not compare the times of a run with `--trace` with those of a run without it.

## Writing the results down

In [Validation results](validation.md), add a section with:

- The date, the commits compared, and the options (`--runs`, `--cpu`, data sizes, `--low-memory`, `--high-priority`, `--no-switch`). The first paragraph of the report gives all of these, the targets' commits included.
- The rows of the report that show a difference, with their ratios and `lower/higher/pairs`.
- How busy the PC was.
- What can be said and what cannot, as in the existing sections.

## How a target is built

Each target is built for production with the fixture client switched on, without minifying.

- A commit is checked out in a temporary git worktree under `output/perf/worktrees/`, which is removed after the build. The temporary worktree uses this checkout's `node_modules`. A commit's build is kept in `output/perf/builds/<sha>-<data sizes>` and reused.
- `worktree` is this checkout, not a git worktree. It is built again on every `npm run perf`, into `output/perf/builds/worktree-<data sizes>`.
- The build adds the large data by rewriting `src/mock/fixtureIpc.ts`, not the app's code. So an older commit gets the same data. Each added thread takes its author from a comment already in the MR's discussion. An MR with no comment gets no threads.

## When something goes wrong

| Message or symptom | What to do |
| --- | --- |
| The build stops with "not found in fixtureIpc.ts" | The lines the build rewrites have changed. Update `replacements` in `scripts/perf/vite.perf.config.mjs`. |
| The build stops with "the FixtureApp switch was not found in App.tsx" | The line that switches the fixture client on has changed. Update `fixtureInProduction` in `scripts/perf/vite.perf.config.mjs`. A commit without that line cannot be measured. |
| A commit's build fails on a package | The commit needs other dependencies than this checkout has. Pick a base commit with the same `package-lock.json`. |
| The report says runs failed | `results.jsonl` gives each failure. See "Timed out steps" below. |
| A run fails with a Playwright timeout on `waitForFunction` | The MR list did not show within 120 s of opening the page. Serve the target's build with `npx vite preview --outDir output/perf/builds/<build>`. `<build>` is the folder named under "How a target is built". Open the page with `?fixture=ready` and look for an error in the console. |

Timed out steps: "step … timed out" means a step from `openMr` to `switchMrAgain` did not end in time. The limit is 60 s, or 180 s with `--render-audit`. Either a condition did not hold, or animations or long tasks did not stop. An older commit may lack what a condition looks for. In that case, pick a newer base commit, or change the condition in `scripts/perf/inpage.js` so that it holds on both the base and the target.

## What it does not measure

- WebView2, which the product runs on, and the native side. The client runs in Edge on fixed data, with no GitLab connection and no Tauri.
- Memory pressure from the system. `--low-memory` only switches the app's own memory-pressure rules on.
- Whether the users' WebView2 has web accessibility on. Whenever Edge had web accessibility on, the numbers include the time spent updating the accessibility tree.
- Rapid clicks, and switching between more than two open MRs. To measure them, add steps to `runOnce` in `scripts/perf/run.mjs`, and conditions and actions to `scripts/perf/inpage.js`.
- Frames during page load.

`npm run test:release` tests the calculations in `scripts/perf/stats.mjs`. It does not test the report's layout or run the measurement.
