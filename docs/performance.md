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
| `scrollDiscussion` | Scroll the discussion up 900 px every 50 ms, 20 times | The last scroll is done |
| `returnChanges` | Click back to the Changes tab | cond0: the tab is selected; cond1: the first rows show |
| `end` | Force a garbage collection | – |

A step waits until all of these have happened:

- its conditions hold
- the last animation with an end stops
- the last long task ends

The step then ends 500 ms later, if no new animation or long task has started by then. For `load`, the wait is 1.5 s instead of 500 ms.

Older commits that show a diff in pages of 600 rows render only the first page, so their cond2 covers 600 rows, not 3,600. Compare cond2 with such a commit only as the time until the first page is highlighted.

On older commits whose diff rows carry no `data-line-index`, the script cannot tell when the first file is highlighted. On those commits, the `changes` step does not wait for cond2. The report shows cond2 as – and gives no ratio for it. The highlighting may then go on into `scrollDiff`. When cond2 shows as – for one target, do not report the ratios of `changes` and `scrollDiff` as differences. Write that they could not be compared.

In the Changes tab, a scroll moves the scrollable element that contains the first diff row. In the Discussion tab, it moves the scrollable element that contains the first article, list item or paragraph.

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
| DOM nodes | Nodes on the page at the end of the step. |
| JS heap | Memory the page's JavaScript holds, after `end` only. |

At 60 Hz, one frame lasts 16.7 ms. For `load`, settled and cond0 count from the start of the page load.

Main thread busy, script, layout and style are read from the CDP `Performance.getMetrics` counters before and after the step. They include work during the 500 ms of waiting. Unlike the times above, they do not depend on when the work happened, so they show how much work the step took.

What to look at first:

- Click steps (`openMr`, `changes`, `discussion`, `returnChanges`): settled, the conditions, long tasks, and main thread busy.
- Scrolling steps: frame p95, longest frame, and dropped frames.
- Memory: DOM nodes and JS heap at `end`.

With more than one target, a column headed `<target> ÷ <base> (lower/higher/pairs)` compares each target with the first. For each round, the target's value is divided by the base's. The ratio is the median of these, leaving out rounds where the base's value was 0. `pairs` is the number of rounds in which both the target and the base ran. Of those rounds, `lower` counts the ones where the target's value was lower than the base's, and `higher` the ones where it was higher. Equal values, such as 0 long tasks on both, count as neither.

When every pair is equal (0/0/5), there is no difference. Call it a difference when both of these hold:

- The ratio is below 0.90 or above 1.10.
- Every pair that differs goes the same way, as in 5/0/5, 0/5/5, or 3/0/5 with 2 equal pairs.

Otherwise, measure again with more rounds (`--runs 10`). If the pairs still split, report no clear difference. These thresholds are a rule of thumb, not derived from measurements.

The report also gives how busy the whole PC was during the runs, including the browser under test. In the runs made while the scripts were written, this value ranged from 21% to 50%. So a wide range alone does not show that other work was running. Close other apps before measuring. When the numbers vary much from round to round, check Task Manager.

Before each step from `openMr` to `returnChanges`, the script runs the same fixed computation in the page and records how long it took (speed check). The speed check runs on the same CPU as the steps, with the same slowdown. So it takes longer while other work on the PC uses the CPU. In runs on 2026-12-10, `scrollDiff` tended to take longer in the runs where its speed check took longer. For `discussion`, the link was not clear. With CPU slowed 4×, the speed check itself varied up to 4× between runs.

The usual time of the speed check differs between steps. So the report compares it within each step only. In three runs with CPU slowed 4×, the speed check before most steps took about 95–270 ms. Before `returnChanges`, it took only 25–40 ms in all three runs, and before `scrollDiscussion` 27 ms in one of them. That is about as long as without the slowdown. So the slowdown does not seem to apply evenly. Why is not known.

For each step, the report lists the runs in which the speed check took over 1.5 times its median for that step. In those runs, the numbers of the step may be high because of other work on the PC or the uneven slowdown. When the result of a comparison depends on such a step, measure again with fewer apps running.

Compare only targets measured in the same `npm run perf`, not results from different runs.

The report also gives the accessibility modes of Edge. The script reads them from `edge://accessibility` before and after the runs. While web accessibility is on, the browser keeps an accessibility tree and updates it as the page changes. The measured times of the steps include these updates. In a trace of a diff scroll on 2026-12-09, the main thread worked for 5.1 s. Updating the accessibility tree took 2.1 s of that.

On the PC the scripts were written on, web accessibility was on in the trace above, although nothing asked for it. It was off before and after the runs of `output/perf/refresh-off-1x`. Why and when Edge switches it on is not known, so compare targets measured in the same `npm run perf` only.

`results.jsonl` has every number of every run. This includes the count of layouts, the count of style recalculations, and the number of frames of 50 ms or more. `meta.json` records the options, the commits and the PC.

## Writing the results down

In [Validation results](validation.md), add a section with:

- The date, the commits compared, and the options (`--runs`, `--cpu`, data sizes, `--low-memory`). The first paragraph of the report gives all of these, the targets' commits included.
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

Timed out steps: "step … timed out" means the step did not end within 60 s. Either a condition did not hold, or animations or long tasks did not stop. An older commit may lack what a condition looks for. In that case, pick a newer base commit, or change the condition in `scripts/perf/inpage.js` so that it holds on both the base and the target.

## What it does not measure

- WebView2, which the product runs on, and the native side. The client runs in Edge on fixed data, with no GitLab connection and no Tauri.
- Memory pressure from the system. `--low-memory` only switches the app's own memory-pressure rules on.
- Whether the users' WebView2 has web accessibility on. Whenever Edge had web accessibility on, the numbers include the time spent updating the accessibility tree.
- Rapid clicks and switching between several open MRs. To measure them, add steps to `runOnce` in `scripts/perf/run.mjs`, and conditions and actions to `scripts/perf/inpage.js`.
- Frames during page load.

`npm run test:release` tests the calculations in `scripts/perf/stats.mjs`. It does not test the report's layout or run the measurement.
