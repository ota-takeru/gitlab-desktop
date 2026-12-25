# Validation results

Records since v0.37.0, when the move from MUI to Base UI was finished. Older records, among them the first connection to GitLab.com and the measurements behind the diff and discussion rendering, are in the [validation archive](validation-archive.md). [Product readiness](product-readiness.md) sums up what is verified and what is not.

A record says what was run on its date. It does not say that a later version behaves the same. "Stage" in a heading means a stage of the UI rebuild of December 2026, whose plan is in git at v0.42.0 (`docs/ui-foundation.md`).

## Review actions and input

On 2026-12-17 the Edge fixture client opened MR !42 at 960×640 in the light theme and 1280×840 in the dark theme. In both cases the heading received focus. Text entered in Discussion survived a switch to Overview and back. Returning to the MR list worked. No comment was submitted.

The shared read tests cover saved content, timestamps, failed refresh, recovery and retained input. The MR tests exercise description and draft edits. The action tests cover duplicate clicks, cancellation, failed writes and the order of cache updates, refresh and notification.

The Rust tests selected by `cargo test --locked --manifest-path src-tauri/Cargo.toml --lib receipt` passed (11 tests). They cover cancellation after the request starts, refusal to resend, reopening the store, clearing a draft and rejecting an old receipt ID. The separate Rust test `cache_clear_and_prune_do_not_delete_local_drafts` also passed. It checks that clearing the cache leaves the draft and pending operation intact. The frontend mutation tests cover failed receipt loading, remounting and acknowledgement. These are simulated failures and storage tests. A forced shutdown of a packaged client during a live GitLab write remains untested.


## Navigation and keyboard

On 2026-12-16, the fixture client in Edge opened an MR, moved focus to its heading, returned focus to the originating row on one Escape and focused the search box on Ctrl+K. This worked in both themes at 960×640 and 1280×840. No screen stayed in the entering state and the document did not overflow horizontally. The Edge tests also cover keyboard resizing, dialog focus and independent discussion and diff scrolling.

The screen stack tests cover interruptions while preparing and fading, Back during preparation, reads finishing out of order and the path without animation. Unit tests simulate composition events. Four additional Edge tests use Chromium’s `Input.imeSetComposition` and check that ArrowDown, Escape and Enter arrive with `isComposing` set. The MR list used to submit its search form on that Enter even though the suggestion handler skipped it. The shared search field now prevents that implicit submission. In the focused rerun, the first Enter left the URL unchanged and Enter after conversion applied the search. The reply editor retained the text, the emoji picker stayed open until the next Enter and the title dialog stayed open until the next Escape.

These checks exercise the browser’s composition state. The Windows IME candidate window and native window dragging still need an unlocked desktop. The isolated Tauri debug build opened the disconnected settings screen, but Windows denied pointer and keyboard input while locked.

A separate WebView2 159 probe found `document.startViewTransition`, `window.navigation` and `CSSStartingStyleRule`. This only establishes API presence. Navigation in the packaged app and interception of mouse side buttons in Tauri remain unverified. The router uses the History API and keeps the 50 ms fallback. Screen activation follows CSS animation completion or cancellation and runs immediately when there is no animation.

On 2026-12-22, a bare wry window with WebView2 159.0.4402.72 received F3, Ctrl+F and Ctrl+G as posted key messages. On a plain page each key opened the webview's own search bar, a window of 780×168 px. On the fixture client's Changes tab the page prevented all three, the webview's bar did not open and the app's code search did. This was not the packaged app, but it uses the same wry version and the default accelerator setting.

The focused Edge checks do not settle the 14 screenshot differences from the earlier full comparison.

## Text alignment in Chromium

The mixed-script checks in `tests/visual/text-centre.visual.ts` use the bundled fonts. Chrome puts baselines on whole pixels, so the text centre sits 0.1 to 0.6px from the exact middle depending on the size.

## Layout components

On 2026-12-15 the Edge checks in `tests/visual/layout.visual.ts` passed with light and dark themes and with reduced motion on and off. They cover dialog focus, Tab, Escape, keyboard resizing at 1280×840 and collapse at 960×640. A separate drag check moved the sample column from 240 to 280 CSS pixels at device scale factors 1 and 1.25.

Replacing the catalog frames initially shortened seven samples. After restoring the inset space, their widths and heights matched the committed light 960×640 baselines at both scales. The samples were the empty state, MR tabs, page parts, project shortcuts, reaction bar, resolve toggle and sidebar. This check covered dimensions only. At that point, the full screenshot comparison was pending. The local MR captures differed in the window controls and discussion position, and one Changes capture still showed commits loading. The layout samples themselves had changed. See the [integrated comparison](#integrated-ui-checks) for the later baseline update.

## Screen skeleton

On 2026-12-15 a WebView2 158 test page used one scroll area with a zero-width vertical scrollbar and a 12px horizontal scrollbar. The measured scrollbar sizes were 0 and 12 CSS pixels. After hiding the element with display none, forcing layout and showing it again, the vertical and horizontal offsets were still 70 and 43 pixels.

In Edge the ready MR, Settings and empty MR list fit 960×640 and 1280×840 in light and dark themes. At 960×640 the Changes tab had 404px of available height and a 520px body. The discussion stayed at 260px after switching to Changes, maximizing the diff, pressing Escape and switching back. With simulated desktop controls, the minimize click reached its handler. Hit testing found draggable header space. These checks did not move an actual Tauri window.

The full local Playwright run passed 75 of 95 tests before corrections. Fourteen failures involved screenshot comparisons, including missing local baselines. The other six covered contrast in Changes, alignment of the warning for stale reactions, two checks tied to the old scrolling header and the position of the composer after a post. After the corrections, all 11 selected browser tests passed, including those six and the new two-axis scroll test. The screenshot baselines were left unchanged. The [later full run](#stage-7-local-screenshot-checks) passed.

## Positions and highlighting

On 2026-12-18, the stage 6 trial used the local stage 5 production build of the highlighting worker in headless Microsoft Edge. Each of five trials created a new module worker and sent 20 TypeScript lines (one exported numeric constant per line). The same worker then received the same input again. The measurement ends when tokens arrive on the page. It includes startup for the first request and excludes React rendering.

| Request | Elapsed time in ms, in trial order | Animation frames before reply |
| --- | --- | --- |
| First | 165.5, 283.0, 432.5, 605.2, 186.2 | 11, 25, 42, 60, 19 |
| Second | 1.9, 6.8, 14.5, 4.4, 2.8 | 0, 1, 1, 0, 0 |

For D4, keep synchronous highlighting for small inputs. Waiting for a cold worker would leave the first lines without colour for several frames. This trial does not establish an optimal size threshold.

For D3, the Edge trial opened the generated MR at 1280×840 with 60 generated threads (64 articles including the fixture). After a wheel event the trial aligned article 31 at the top. Its viewport coordinate was 184 px for 30 consecutive animation frames and 184 px after opening Changes and returning. The browser reported `content-visibility: auto`. Short discussions keep their normal layout. The six browser checks in `scroll.visual.ts` and `screen.visual.ts` passed, including the composer after posting and scrolling a maximized diff without losing the discussion position. The latter check now starts by scrolling into the middle. Opening the unchanged stage 5 fixture at the first unread thread gave a scroll offset of 52 px, below the test's former fixed minimum of 260 px.

The controller tests cover a clipped right-edge commit and cancellation of a pending focus request. The viewer tests jump to each side of row 350 in a 400-pair split diff and check the logical ID and offset after switching to unified and back. These tests supply geometry in jsdom.

### Stage 6 paired measurement (2026-12-18)

The baseline was a local snapshot of the uncommitted stage 5 files, built before the stage 6 edits. The second build used the clean working tree at `0c1eaf30eb`. The runner used the prebuilt snapshot for its first target. Both targets used the same Edge scenario and data (3,000 lines, 40 more files and 60 added threads), five pairs, CPU 1× and high priority. Machine use was 21–64% (median 43%). All ten runs finished. The local results are in `output/perf/s6-verified/`. An earlier run timed out looking for the old highlighting class. The readiness check now recognises the worker's keyword tokens in both builds.

The table includes every metric that passed the [comparison rule](performance.md#measuring-screen-performance). Values are medians. The ratio is the median of the five individual ratios. Counts show lower, higher and total pairs for stage 6.

| Step | Metric | Stage 5 | Stage 6 | Ratio (lower/higher/pairs) |
| --- | --- | ---: | ---: | ---: |
| `openMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `openMr` | LoAF blocking (ms) | 0 | 0 | 0.00 (1/0/5) |
| `scrollDiff` | layout (ms) | 151 | 117 | 0.76 (5/0/5) |
| `discussion` | main thread busy (ms) | 740 | 513 | 0.73 (5/0/5) |
| `discussion` | main thread CPU (ms) | 721 | 506 | 0.72 (5/0/5) |
| `discussion` | renderer CPU (ms) | 1,100 | 828 | 0.81 (5/0/5) |
| `discussion` | layout (ms) | 94.7 | 51.2 | 0.58 (5/0/5) |
| `discussion` | style (ms) | 65.9 | 37.7 | 0.56 (5/0/5) |
| `scrollDiscussion` | layout (ms) | 4.3 | 16.2 | 3.74 (0/5/5) |
| `scrollDiscussion` | style (ms) | 3 | 13.5 | 4.48 (0/5/5) |
| `backToList` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `backToList` | LoAF blocking (ms) | 0 | 0 | 0.00 (1/0/5) |
| `openOtherMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `openOtherMr` | LoAF blocking (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchMr` | renderer CPU (ms) | 172 | 483 | 3.15 (0/5/5) |
| `switchOtherMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchOtherMr` | LoAF blocking (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchOtherMr` | speed check just before (ms) | 4.1 | 14.1 | 3.36 (0/5/5) |
| `switchOtherMr` | DOM nodes | 17,716 | 19,638 | 1.11 (0/5/5) |
| `switchMrAgain` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchMrAgain` | DOM nodes | 17,966 | 19,938 | 1.11 (0/5/5) |
| `end` | DOM nodes | 17,116 | 19,634 | 1.15 (0/5/5) |

At this checkpoint, Stage 6 remained open. Diff scrolling used less layout time. Discussion scrolling used more layout and style time, and switching back to the MR used more renderer CPU. More DOM nodes remained after garbage collection. The speed check before switching to the other MR was also slower. This check measures the environment. The run does not isolate the cause of the CPU change. Discussion opening took 409 ms and 623 ms respectively, but the pairs split 1/4/5. The five pairs do not establish a difference for that step.

### Stage 6 shared scroll controller (2026-12-18)

The focused Vitest run passed 230 tests across 16 files. The screen and scroll suites passed all six Edge tests, including position retention while scrolling the diff. The production build, type check, design guard and migration check passed. Lint reported seven Fast Refresh warnings and no errors.

We repeated the [paired measurement](#stage-6-paired-measurement-2026-12-18) with the saved Stage 5 build and the Stage 6 working tree based on `c24344a933`. This compares all Stage 6 changes together. It cannot isolate the effect of the scroll controller. All five pairs completed in headless Edge at CPU rate 1 with high priority, 3,000 lines, 40 extra files and the default `--threads 60` setting. Machine busy time ranged from 13% to 62% (median 29.5%). The local report is in `output/perf/s6-common/report.md`.

Median time to settle rose from 259 to 284 ms when returning to the MR, from 353 to 384 ms when opening Changes and from 260 to 282 ms when returning to Changes. Increases of a few tens of milliseconds are acceptable for now. Opening Discussion went from 416 to 653 ms, with four slower pairs and one faster pair. This larger difference needs another check. No settling time met the consistency rule below.

Renderer CPU time when returning to the MR rose in every pair. Its median went from 172 to 484 ms. The final DOM node count after garbage collection also rose in every pair, from a median of 17,116 to 19,634. Both remain open issues.

The table includes metrics that moved in the same direction in all five pairs with a median paired ratio outside 0.90–1.10. The two stage columns show separate medians. The ratio is the median of the five individual ratios.

| Step | Metric | Stage 5 | Stage 6 | Ratio (lower/higher/pairs) |
| --- | --- | ---: | ---: | ---: |
| `changes` | cond2 (ms) | 302 | 262 | 0.84 (5/0/5) |
| `scrollDiff` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `scrollDiff` | speed check just before (ms) | 17.4 | 14.6 | 0.85 (5/0/5) |
| `scrollDiff` | layout (ms) | 163 | 123 | 0.70 (5/0/5) |
| `discussion` | layout (ms) | 97.5 | 55.8 | 0.47 (5/0/5) |
| `discussion` | style (ms) | 70.6 | 39.9 | 0.50 (5/0/5) |
| `scrollDiscussion` | dropped frames (%) | 0 | 0 | 0.00 (1/0/5) |
| `openOtherMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `openOtherMr` | DOM nodes | 17,198 | 40,512 | 2.36 (0/5/5) |
| `switchMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchMr` | renderer CPU (ms) | 172 | 484 | 2.81 (0/5/5) |
| `switchMr` | DOM nodes | 17,448 | 19,636 | 1.13 (0/5/5) |
| `switchOtherMr` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchOtherMr` | LoAF blocking (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchOtherMr` | speed check just before (ms) | 4.5 | 17.1 | 3.05 (0/5/5) |
| `switchOtherMr` | DOM nodes | 17,450 | 19,638 | 1.13 (0/5/5) |
| `switchMrAgain` | long tasks, total (ms) | 0 | 0 | 0.00 (1/0/5) |
| `switchMrAgain` | DOM nodes | 17,700 | 19,938 | 1.13 (0/5/5) |
| `end` | DOM nodes | 17,116 | 19,634 | 1.15 (0/5/5) |

### Windowed Discussion opening

D3 is decided. Rendering only the nearby threads and navigation targets reduced the time to open Discussion in both comparisons. Each used five pairs in headless Edge at 1280×840, high priority and CPU rate 1. The fixture added 60 threads of three comments each, a 3,000-line first diff and 40 more files. Each run started in a fresh context and followed the usual scenario through the first Discussion opening. We stopped before scrolling the discussion. The times below are medians from the click until the active panel met the content and settling checks.

| Comparison | All threads | Windowed | Faster with windowing | Median paired ratio |
| --- | ---: | ---: | ---: | ---: |
| Dec 18, 2026, saved pre-windowing build and first windowed build | 899 ms | 380 ms | 5 of 5 | 0.46 |
| Dec 19, 2026, same build with only the keep rule changed | 717 ms | 408 ms | 5 of 5 | 0.58 |

The speed check before the click favoured the windowed build in the first comparison (median paired ratio 0.64). To isolate windowing, the second comparison used the same production fixture build for both targets. The local server forced the 12-thread keep rule to apply at every list size for the control. The median paired speed check ratio was 1.00. At the end of the step, the active panel contained 184 comment elements in the control and 10 with windowing in every pair. Median script time for the step fell from 361 to 106 ms. The local results are in `output/perf/disc-window-result/results.jsonl` and `output/perf/disc-control-result/results.jsonl`. These measurements cover generated data and exclude GitLab network latency.

At 960×640 and 1280×840, a separate Edge check moved to the middle of the list, focused the next unresolved thread with N, went to the end and returned to the top. Initially, replacing estimated heights left the last thread below the viewport. After preserving the end during that update, the remaining distance to the bottom was zero at both sizes.

## Stage 7 keyboard and focus

In Edge, the menu-to-dialog test in `tests/visual/overlay-focus.visual.ts` typed immediately after opening the editor. The field received all three characters and kept focus. Escape closed the dialog and returned focus to the menu trigger. This passed with normal and reduced motion. The same suite checked that Escape clears a closed single-value combobox and that choosing a reviewer leaves the multiple-choice list open.

Two focus overrides remain. After a menu selection, `Menu.tsx` waits one frame and restores focus only if nothing else took it. This gives the dialog time to focus its field even when the menu has no exit animation. For modal popovers, `popupFocus` in `overlayPlace.ts` focuses the popup only if no child already has focus.

`src/ui/choice.test.tsx` checks that pressing an active toggle again clears an optional selection and keeps a required mode selected. The catalog check covered light and dark themes at 960×640 and 1280×840. Tabbing to the next toggle showed a 2 px focus outline in all four combinations.

## Stage 7 layout and spacing

In Edge, the catalog showed two cards side by side at 960×640 and 1280×840 in both themes. Constraining the main content to 800px without resizing the window stacked the cards in all four cases. In each case Enter opened the file picker twice and selecting the same file triggered both change events.

Nine grid checks initially reported a 7.70px box for a numeric chip label. Trimming the line to the font's cap height and baseline had left the label as tall as the digits. Centring that text inside a 16px box preserved the measured text position in Edge. All 65 checks across the grid, layout, accessibility, overlay focus and screen suites then passed. This run did not update the screenshot baselines.

After the JSX style migration, all 28 Edge checks across the scroll, screen, layout, overlay focus and accessibility suites passed. The screen test checked the computed intrinsic height against the Discussion row estimate and verified the saved position after visiting Changes. The scroll suite also checked that posting a comment leaves the composer in place.

## Stage 7 field and column sizes

The Edge comparison used the catalog's small input and fixture MR 101-42. Both 24px and 28px inputs displayed the sample Japanese text. The 28px field leaves more space around the text and a trailing action.

In the split diff, the available width per code column depended on the Blame width. The table uses CSS pixels with wrapping on.

| Window | 106px Blame | 120px Blame | 132px Blame |
| --- | ---: | ---: | ---: |
| 960×640 | 236 | 222 | 210 |
| 1280×840 | 318 | 304 | 292 |

The sample author needed 43px beside the short commit ID. At 106px only 36px remained. Both wider options showed the full sample name. The 120px choice keeps 12px more code per side than 132px.

At 1440px window width, increasing overview details from 280px to 340px reduced the description width from 888px to 828px. Neither size clipped the sample details or changed their height. Discussion had the same count of overflowing descendants at both sizes. Increasing the file navigator from 240px to 340px reduced the code area from 932px to 832px. These observations describe the fixture and do not guarantee that every path or name fits.

### Stage 7 local screenshot checks

The first comparison passed 31 of 32 Edge tests across the catalog, user navigation, overlays and previews. In the light stale-data capture the thread position differed by 36px. The check now waits for the separate reaction warning, scrolls to the top and checks that the discussion warning is in view. Both themes and the dark 1280×840 catalog passed twice after the change. The catalog test gets extra time because it captures every section in one test. The image difference tolerance is unchanged.

The subsequent full Edge run passed all 104 tests across 10 files in 6.5 minutes with local baselines and two workers. Both `ui:check` and the UI preview workflow now include the screen, layout and overlay focus tests.

Use `npm run ui:snap:update -- catalog.visual.ts user.visual.ts` to update local baselines. The script specifies the update mode so Playwright treats the first file name as a test filter. Use the [CI baseline workflow](../README.md#after-a-visual-change) for the committed images.

### Stage 7 regression checks

The emoji picker kept the previous grid visible while the tab indicator moved and switched immediately with reduced motion. Edge covered both settings. Unit tests also covered replacing a cancelled transition and typing during a switch.

All 1,261 unit tests and 75 release checks passed locally. The build passed and lint reported seven Fast Refresh warnings. The Discussion loading check now reads the height variable, and the Markdown comparison recognises the shared class that hides footnote labels visually. The initial load test counted 171 wasted renders against the previous baseline of 201. The repeat run passed with the new baseline and unchanged tolerance. These are render counts, not elapsed times.

## Integrated UI checks

The two local branches were integrated at `cf908a3`. The MR list uses the shared scrolling and keyboard navigation components with the rows in the order shown by the approval filter. Each MR tab already had an independent scroll area, so the integration retained that implementation. In Edge at 960×640 in light mode and 1280×840 in dark mode, the approved view showed an empty queue and switching back to all five MRs removed the approval filter from the URL.

[UI Preview](https://github.com/ota-takeru/gitlab-desktop/actions/runs/50568289434) passed the preview and accessibility/layout jobs and regenerated 164 baselines. The regeneration job did not compare against the previous images. All 20 catalog and user tests then passed locally in Edge against the new images in `e4ab7fb`.

The integrated build, 1,265 unit tests and 75 release checks passed. Lint reported seven Fast Refresh warnings. The native checks passed with 197 Rust tests and seven ignored. Native window dragging and Windows IME input were excluded from acceptance. The browser checks above do not verify those interactions.

## The record of operation times

Measured on 2026-12-22 for the [record in the installed app](performance.md#the-record-in-the-installed-app), on a PC with 22 logical processors that other work kept 40–80% busy.

### What WebView2 supports

A small wry 0.57 window with WebView2 159.0.4402.72 was used, not the app itself.

- Event Timing and Long Animation Frames report entries. A click blocked for 120 ms was reported as 128 ms.
- `invoker` and `sourceURL` of a long frame's scripts hold element ids and URLs, so neither is recorded.
- `performance.interactionCount` was one off (6 for 5 clicks). The app counts clicks and key presses itself.
- A minimised window stayed `visible` and kept drawing frames.
- IndexedDB kept 5,400 rows over a restart, in about 4.4 MB.

### Cost of recording

The recorder's own code, in the same WebView2 window at full CPU speed:

| Part | Main thread |
| --- | ---: |
| One click or key press | 2 µs |
| One opening with its reads, long frames and slow click, without saving | 0.15 ms |
| Saving five such openings, while idle | 3.6 ms |
| Reading 4,920 records for the dialog | 34 ms until they arrived |

The times of the second and third rows are task times less those of the same loop without the recorder. In a CPU profile of one run of the `npm run perf` scenario in Edge, functions of the recorder took 15 ms of about 9,300 ms of JavaScript. Most of it was the first two saves.

The whole app was compared in three ways:

| Comparison | Pairs | Changes, on against off | Discussion, on against off |
| --- | ---: | --- | --- |
| `npm run perf`, CPU slowed 4×, a new page per run | 6 | 1.69 times, slower in 5 | 1.66 times, slower in 5 |
| The same at full speed | 12 | 1.13 times, slower in 8 | 1.16 times, slower in 7 |
| One page, the record switched on and off between returns to the tabs, full speed | 60 | −4.2 ms of 385 ms (95%: −12.6 to 15.0), slower in 28 | 0.2 ms of 335 ms (95%: −14.7 to 9.1), slower in 30 |

The first two cannot tell the record from the PC's other work. A fixed calculation run before each step, which the record does not affect, was itself 1.64 times slower before Changes in the first comparison. Single runs of the same build differed by up to 5 times. The third compares neighbouring switches of one page and shows no difference; it would not show one below about 15 ms. It covers returns to kept tabs only. For first openings, the profile above is the evidence.

### Render count

`returnChanges` and `changesAgain` of the [render budget](performance.md#the-render-budget) already stood 19 renders over the kept numbers before this change, with 20 allowed. The component that notes a shown screen therefore does not render again on a switch, and the kept numbers were not changed.

### Not measured

- The record in the installed app on real GitLab data, and its times against a stopwatch or a screen recording.
- Logging out in the installed app. Component tests cover the removal.

### Checks

The full frontend run passed 1,291 of 1,299 tests on the busy PC. One failure was real, a call written in a form the check of command names does not read, and was fixed. The other seven ran out of time, and passed when their files were run again. The build, lint (seven Fast Refresh warnings), 75 release checks, the render budget, formatting and clippy passed. In Edge, `timings.visual.ts` recorded, showed, copied and removed operations of the fixture, and the accessibility, grid and screenshot checks of the settings passed.

Of the Rust tests, 199 passed and one failed each time: `child_capture_is_bounded_and_errors_do_not_include_stdout_or_stderr` in `glab.rs`, which this change does not touch. It gives a command two seconds. The same command took 7 to 66 seconds on the PC at that time.

## Line numbers that show the origin (2026-12-23)

With a history to read, one line number of each row in the unified diff is a button, and the row names its line. To find what this adds, copies of 100 rendered rows, as they are now and with the former plain numbers, were shown by turns 90 times in one page (production fixture build, headless Edge, no CPU slowdown). Styling and layout of 100 rows took 27–47 ms before; the median paired difference was 1.1, 2.2, 3.0 and 4.3 ms in four runs. Two copies with plain numbers differed by −0.8 to 0.7 ms.

`npm run perf` against `ea784fc8` did not settle the effect on opening and scrolling the 3,000-line diff: in one of the two comparisons, loading the MR list, which the change does not touch, took 1.46 times as long. Measure on an idle PC before drawing a conclusion from those steps.

## Blame column of 72px (2026-12-23)

The column was narrowed from 120px to 72px when the commit ID moved to its tooltip. In Edge, fixture MR 101-42 in a split diff with wrapping on gave each code column 286px at 960×640 and 368px at 1280×840, which is 48px more than with 120px. Other parts of the screen changed since the table in [Stage 7 field and column sizes](#stage-7-field-and-column-sizes), so its values are not a base for these. The sample authors, of up to five characters, showed in full.

## Order and size of Blame reads (2026-12-25)

Names in the Blame column came late after a scroll. Blame was read 80 lines at a time, 3 reads at once, in the order the lines had come into the page, so the lines scrolled past were read before those on screen. It is now read as [Performance](performance.md#blame-reads) describes.

On a self-managed GitLab, one blame of 80 lines and one of 500 lines were read for each of 14 recently changed files other than lock files. GitLab's own time (`X-Runtime`) had a median of 90 ms for 80 lines and 85 ms for 500, and a maximum of 275 ms and 328 ms. The answers had a median of 7 KB and 57 KB. GitLab.com was not measured.

The two versions of `BlameProvider` were then compared on a virtual clock in jsdom, so the speed of the PC does not count. Each read took 130 ms. The rows, with both sides of each, were scrolled past in one second, and those scrolled past stayed in the page. The time is from the end of the scroll until every line on screen was named.

| Lines scrolled | Before | After | Reads before | Reads after |
| --- | --- | --- | --- | --- |
| 600 | 0 ms | 0 ms | 18 | 4 |
| 3,000 | 2,370 ms | 80 ms | 78 | 14 |
| 6,000 | not finished | 210 ms | not finished | 26 |

The first names after turning Blame on still take one read, 130 ms here, in both versions. These times leave out rendering. Timing the production fixture build in Edge was tried, but the PC was slowed by other work, up to 40 times in a plain loop, so those times are not recorded here.
