# Validation results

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

## Validation of v0.15.5 to v0.15.7 and the next version (2026-10-27)

- Automated tests: 88 frontend files with 699 tests, 12 release configuration tests and 145 Rust tests passed (7 tests that depend on a real device or the distributed build were excluded). Lint (0 warnings), design guard, TypeScript, the production build (no chunk over 500 kB), and Rust fmt and clippy passed.
- Coverage (shipped code only, excluding `src/mock` and `src/pages`): 84.9% instructions, 80.3% branches, 84.1% functions, 88.8% lines. CI runs with thresholds slightly below these.
- Accessibility: axe (WCAG 2.1 A/AA) checked the merge request list, overview, discussion and changes with fixed data, plus projects, code and settings, in both light and dark themes, with 0 violations. Before the fixes there were violations in list structure, accessible names with no visible text, the contrast of diff line numbers, and the ARIA attributes of the search field.
- Screen comparison: screens were compared in CI against baseline images made in CI (windows-latest), and 20 screens of the UI catalog and the real app matched ([PR #14](https://github.com/ota-takeru/gitlab-desktop/pull/14); the baseline images were made in [run 40463456826](https://github.com/ota-takeru/gitlab-desktop/actions/runs/40463456826)). Local runs compare against per-machine baselines.
- Release: the signed releases of [v0.15.5](https://github.com/ota-takeru/gitlab-desktop/actions/runs/40441915628), [v0.15.6](https://github.com/ota-takeru/gitlab-desktop/actions/runs/40458949427) and [v0.15.7](https://github.com/ota-takeru/gitlab-desktop/actions/runs/40464380803) succeeded.
- Checked visually in the fixed-data preview: the display path of repository images, automatic matching of comments on an older version and the warning color, a merge request with the Overview tab first, the colors of the navigation location (light and dark), and the color and animation of the completion notice on approval.
- Not verified: repository images, relative links and matching of renamed files on a real GitLab; the `gitlab-desktop://` registration after installation and handing the URL to a running window; the automatic update to v0.15.7. These need credentials and a real device.

## Hardening of input protection and product quality (v0.2.0 / 2026-10-04)

- `npm run check` passed: 162 frontend tests, 3 release configuration tests and 54 Rust tests, 219 regular tests in total. Lint, design guard, TypeScript, production build, Rust fmt and clippy passed. The 6 existing Fast Refresh warnings and the JS size warning remain.
- `npm audit --omit=dev` reported 0 known vulnerabilities in the production JavaScript dependencies. It does not guarantee the safety of Rust or of all dependencies.
- Fixtures covered the migration from schema 1 to 2, leaving files unchanged under a future schema, per-account unsent comments and unknown-result records, restoring after a restart, saving before posting, atomic deletion of the body and record on success, races between cancellation and connection switching, and stale responses, UUIDs and double confirmation.
- Tests used a 2,001-line full text, 101 discussions and 200 notes per discussion. They checked two things: the number of DOM items rendered at once, and that the last page is reached. Later changes: the 101-discussion test was removed in v0.3.0, when discussions stopped being split into pages, and a test with a 1,500-line diff, added on 2026-11-05, checks that every line is rendered without paging. None of these tests cover network performance or a p95 on a real device.
- A real request to the GitLab.com public project search succeeded. Fetching a public MR anonymously failed with 401 `AUTH_REQUIRED`, so it is not counted as a successful fetch or as a completed authenticated review.
- An explicit test that temporarily stored, read and deleted a dedicated fictitious value in the Windows credential store passed. The glab authentication check rejected an expired OAuth token without printing the secret. A real request with valid GitLab.com authentication is not verified.
- A local signed NSIS build succeeded. The installer is 4,531,229 bytes, SHA256 `55ABE5128D76ECA9C9E52748AD79B42D6BF7C778E0828AE5E74D65DF217641CA`. Rust confirmed that the signature matches the public key and that changing one byte of the content is rejected. This records a local build, separate from the public CI artifact.
- [Windows CI](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37203184795) and the [signed release](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37203184764) succeeded. The tag `v0.2.0` points to source `398862fbd013e789da19766b42865ce6a170af5d`. The distribution step finished in 9 minutes 26 seconds.
- The public [installer](https://github.com/ota-takeru/gitlab-desktop/releases/download/v0.2.0/GitLab.Desktop_0.2.0_x64-setup.exe) was downloaded anonymously: 4,538,262 bytes, SHA256 `16A8E1C002DBED15505BED69A7CBD550EA382FE0483495F391237AD16FDE36BB`. Rust verified the matching 444-byte signature, and the rejection of a one-byte change also succeeded.
- `latest.json` (1,429 bytes) from the public latest endpoint returned version `0.2.0`, and for both `windows-x86_64` and `windows-x86_64-nsis` the installer URL and signature matched the above. The local bundle after publishing was verified again with the CI distribution file placed in it, so the hash of the file there is the same as the public one.
- Computer Use was not used. New real screens, native exit events, and installing and updating from an older version with a restart are not verified. The items checked and the remaining items are summarized in [Product quality validation status](product-readiness.md).

## Importing glab saved credentials (v0.1.2 / 2026-10-04)

Windows x64 / glab 1.107.0. A path was added that imports a PAT or an OAuth access token in Rust from an explicit action on the connection screen.

- `npm run check` passed. `npm run native:check` also passed after the final fix. These include 101 frontend tests, 3 release script tests and 34 Rust tests, lint, design guard, TypeScript/Vite, and fmt / Clippy.
- UI tests confirmed that IPC sends only the URL, import success and failure, returning to manual PAT entry, and that the button is disabled in the browser preview.
- Rust tests confirmed selecting only the target host, refusing fallback to the root or another host, matching HTTPS, port and subpaths including case, and rejecting expired or invalid OAuth settings. The refresh token is not used as an access token.
- The configuration file is limited to 1 MiB, depth 32 and 10,000 events, and YAML duplicate keys, aliases, anchors and tags are rejected. The temporary keyring configuration stores only metadata of the target host and is deleted on exit.
- Confirmed: the fixed command, isolation of environment variables, the limit and timeout on child process output, errors that contain no secrets, the sensitive attribute on the Bearer header, and compatibility with existing PAT connection metadata.
- The keyring path of the real glab 1.107.0 was checked with an isolated fixture. A fake token was registered in the Windows credential store for a unique `.invalid` host, and the matching value was obtained through a temporary configuration for the target host only and the fixed CLI. The fixture credential was deleted and its absence confirmed. The temporary helper and configuration were deleted, and the real authentication and real configuration were not changed.
- The old-format `api_host: host/subpath` can be matched only when the separate `subfolder` is empty. A relative `GLAB_CONFIG_DIR` is rejected, and relative XDG paths are dropped from the candidates.
- The saved OAuth token on this PC has expired. Before the fix, reading succeeded but the identity API returned 401. In the explicit test after the fix, the expired token was rejected before sending, and the app told the user to refresh authentication in glab. The real token was not displayed or saved.
- Local signed NSIS generation, signature verification and the tamper rejection test succeeded. [GitHub CI](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37199393484) and the [automatic release](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37199393466) also succeeded and automatically created the v0.1.2 tag and the [public release](https://github.com/ota-takeru/gitlab-desktop/releases/tag/v0.1.2).
- The public site was accessed without authentication, and the NSIS (4,449,910 bytes), the signature and the latest `latest.json` were obtained. The URL, signature and version matched for both Windows x64 platforms, and signature verification and tamper rejection of the public NSIS were confirmed. SHA-256: `3204491d67f1621fa4ea46eb27c9d215f03035b280452b1b5a6c9f18faae905c`.

The initial JS is 858.11 kB (gzip 264.45 kB). The existing Vite size warning and the 6 Fast Refresh lint warnings remain. Computer Use was not used, and the button added this time was not checked visually or in a real window. Identity checks on GitLab.com with a valid real token, a real Self-Managed instance, and automatic OAuth refresh are not treated as verified.

## Validation of real connection and distribution (2026-10-04)

Windows x64. Separate from the records of the initial foundation and mock below, the Rust GitLab API client, credentials, the persistent cache and signed updates were implemented.

- `npm run check` passed. It includes 98 frontend tests, 3 release script tests and 21 Rust tests, lint, design guard, TypeScript/Vite, and Rust fmt / Clippy.
- UI tests confirmed restoring a connection, clearing the PAT, separating authentication expiry from stale session responses, applying and restoring search conditions, editing and deleting your own replies, showing the cache first, preventing a 403 refetch loop, and rejecting late responses after a screen is closed.
- Confirmed: automatic updates keep running when the unsent body is hidden; pending writes and unknown-result states are kept after navigating away; double posting is suppressed; per-account bodies are separated and deleted; and signed updates can be confirmed, wait, be postponed and be rechecked manually. Protection of actions while an update is applied, continued protection when authentication expires, and returning to normal operation after a failure were also confirmed.
- The 21 regular Rust tests passed. fmt / Clippy (all targets, warnings as errors) also passed.
- 3 explicitly run external tests passed: the GitLab.com public project API, saving, reading and deleting in the Windows credential store, and signature verification of the generated NSIS with rejection of a 1-byte change.
- HTTP fixtures confirmed the queries for title and description search; MR number search within a project; for groups and global scope, finding the number through the search API and applying the list conditions; MRs within a project, subpaths and file paths, paging, 401/429, the retry limit for GET, single-send writes, and rejection of a head change beside and after fetching an MR diff (the check after the read decides whether the page is saved).
- Confirmed: account separation of the cache, eviction by retention period and capacity, preventing cache revival by late responses after logout, the limit on and cancellation of queued work, and rejection of a future DB schema.
- A signed Windows NSIS was generated locally. The update signing key is managed outside the source, and the GitHub repository secret is set. It is not an Authenticode signature.
- [GitHub CI](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37191999302) and the [automatic release](https://github.com/ota-takeru/gitlab-desktop/actions/runs/37191999309) succeeded. The version change on main automatically created the v0.1.1 tag and the [public release](https://github.com/ota-takeru/gitlab-desktop/releases/tag/v0.1.1).
- The NSIS (4,330,370 bytes), the signature and latest.json were obtained from the public site without authentication. The URL and signature for Windows x64 matched, the SHA-256 was checked, and the signature verification and tamper rejection test of the public installer also passed.

The initial JS is 857.45 kB (gzip 264.32 kB). The Vite chunk size warning and the lint warnings about Fast Refresh in development remain, but the build and type check have no errors. This figure is not a measurement of startup time or of rendering performance with real data.

This work followed the instruction not to use Computer Use, so the real connection screen was not checked visually or by keyboard operation. Authenticated fetching and real posting on GitLab.com, a real Self-Managed instance, an internal CA and proxy, performance when fetching large amounts of real data, and a real install and restart through automatic update are not verified. The success of the API fixtures and the public API does not imply success of these.

## Initial foundation

2026-09-30 / Windows x64. This record covers the 0.1.0 foundation, which is not connected to GitLab.

| Item | Result |
| --- | --- |
| Tauri environment diagnosis | WebView2, MSVC, Rust and Node were detected. The requirements are met |
| Development start | `npm run desktop:dev` started Vite and the Rust app. Rust build output was excluded from Vite's watch, which resolved EBUSY on Windows |
| Full check | `npm run check` passed. HTTP 200 was kept while it ran alongside the development server |
| ESLint | Passed |
| Frontend tests | 7 passed. Preview, navigation, IPC success/failure/waiting, and others |
| Design constraint check | Passed |
| TypeScript / Vite | Passed |
| Rust fmt / Clippy | Passed. Clippy was run with warnings as errors |
| Rust test | 1 IPC JSON contract test passed |
| npm dependency audit | 0 reported vulnerabilities (the npm audit result of that day; not a guarantee of the safety of all dependencies) |
| Tauri release build | `npm run desktop:build -- --no-bundle` passed |
| Windows executable | 8,678,400 bytes. It does not include the runtime such as WebView2 |
| IPC on the production screen | runtime_info returned appVersion=0.1.0, os=windows, arch=x86_64 |
| Permission restriction | `plugin:app\|name`, which is not allowed, is rejected by the ACL |
| Lazy loading in production | The split JS of the UI catalog is loaded and can be shown |
| Production console | 0 errors/warnings in the final start, screen navigation and IPC check |

Playwright drove the browser preview and the WebView2 of the generated executable. It confirmed navigation across Overview, merge requests, Issues, Pipelines and the UI catalog, light and dark themes, focus with Tab, and changing the theme with Enter. The browser display at 1280×840 and 960×640 was checked visually. In the native WebView at 1008×662 there was no horizontal overflow.

The initial JS is 456.73 kB (gzip 145.71 kB), and the lazily loaded catalog is 65.80 kB (gzip 20.23 kB). There is no Vite size warning. These are build artifact sizes, not proof of startup time, memory use, or being faster than the GitLab web UI.

The validation images are saved in `output/playwright/`, which is not under Git management. `final-native.png` is the final release-build screen that confirms the Rust connection. The WebView2 debug connection enabled temporarily for validation stops when the process exits and was not added to the app settings.

Not verified: a real GitLab connection, PAT/OAuth, an internal CA/proxy, performance with fetched data, signing and installers, and operating systems other than Windows. See the [feasibility study](feasibility.md) for the next decision material.

## Validation of the interactive UI mock

Added 2026-09-30. A browser preview using the fictitious data of `#mock` was validated. This is not validation of the real API, authentication or persistent cache.

- `npm run check` passed. 14 frontend tests, 1 Rust test, ESLint, design guard, TypeScript/Vite, and fmt/Clippy passed. Lint and build were checked again after the last adjustment of the input field layout.
- Light and dark themes were shown at 1280×840 and 960×640, and there was no horizontal page overflow. Long code lines scroll horizontally inside the diff area.
- With Playwright, title/description search, the Merged filter for past MRs, project search and favorites, and moving among the list, detail and catalog were exercised.
- Confirmed: keeping a draft per MR, replying to a new comment, resolve/reopen, approve/revoke, and returning to the list at a narrow width. The simulated post with Ctrl+Enter and the focus outline on Tab were also checked.
- The browser console of the final preview had 0 errors/warnings. Data, drafts and posts exist only in memory and reset on reload.
- Images for visual checking are saved in `output/playwright/mock-review-dark.png`, `mock-review-light.png`, `mock-small-light.png`, `mock-catalog-dark.png` and others (not under Git management).

The features of this mock are for confirming the UI direction. They do not guarantee rendering of large amounts of real data, virtualization performance, posting consistency with GitLab, or permission control.

## Extending the project screen, commit diffs and overview

Added 2026-09-30. Additional validation of the mock above.

- `npm run check` passed. 20 frontend tests, 1 Rust test, ESLint, design guard, TypeScript/Vite, and fmt/Clippy passed.
- Confirmed: title/description search within a project, switching Open/Merged, and opening a past MR from a Data Catalog with 0 Open. In the browser, the search term and the Merged filter were kept when returning from an MR.
- Switching between the entire MR and a single commit was confirmed, including different patches of the same file, the parent SHA, and resetting the file selection. Line comments of the entire MR are not overlaid on a commit diff, and another MR returns to the entire view.
- The overview shows existing comments and reply bodies. The reply button moves focus to the input field, and the view stays on the Overview tab after a simulated post. The extra information can be opened and closed with the Enter key.
- Light and dark themes and the displays at 1280×840 and 960×640 were checked visually. Even at 960×640 the body of the first comment in the overview is readable on the initial display, and there is no horizontal scroll on the whole page.
- The UI catalog uses the same MockProjectPage and MockReviewPane as the app. Project search and commit switching in the catalog were also exercised.
- Images are `output/playwright/v2-project-dark.png`, `v2-project-light-960.png`, `v2-overview-dark.png`, `v2-overview-light-960.png`, `v2-commit-dark.png`, `v2-commit-light-960.png` and `v2-catalog-dark.png` (not under Git management).

This is still a UI mock with fictitious data. A real GitLab connection, the persistent cache, and performance as the number of reviews grows are not verified. This addition was validated in the browser, and the Windows release executable was not regenerated.

## Tidying the screen frame for daily use

Added 2026-09-30. The logo, subtitle and duplicate header were removed, and the screen was changed to a one-line navigation with collapsing and a bottom status bar.

- `npm run lint`, `npm test -- --run src/pages/MockApp.test.tsx` (11 tests) and `npm run build` passed. Design guard and TypeScript also passed.
- In the browser, the following were confirmed: keeping the search conditions and the selected MR before and after collapsing, moving to Projects/Search/Review from the icons, changing the theme, and the always-visible mock label.
- The focus outline with Tab/Shift+Tab and expanding with Enter were confirmed. Both themes at 1280×840 and 960×640 were checked visually; the bottom controls are not cut off even at a narrow width, and the page has no horizontal overflow.
- The MR detail area at 1280×840 was 790×798px (top at 42px) before the change and 814×816px (top at 0px) after it. With the navigation collapsed it is 918×816px. The three navigation rows are 36px high each. These are measured layout values, not measurements of processing performance.
- The console after the final reload had 0 errors/warnings. The validation images are `output/playwright/shell-overview-dark.png`, `shell-overview-collapsed-dark.png`, `shell-expanded-light.png`, `shell-small-light.png`, `shell-small-dark.png` and `shell-keyboard-focus.png`.

## Commit timeline

Added 2026-09-30. The selection UI at the top of the Changes tab was changed to a horizontal timeline that places the entire MR first.

- The 3 related MockReviewPane tests, lint, TypeScript, design guard and Vite build passed. Lint and build were checked again after the final adjustment of the connection line position and the sample date and time.
- In the browser, the sequence entire MR, first commit, last commit, entire MR was exercised, and the patch content of the same file, the line comment markers and the file selection were confirmed to switch according to the comparison target.
- Selection with the left/right keys, Home and End, and horizontal scrolling with the step buttons in a catalog example of 12 commits were confirmed. The horizontal scroll stays inside the strip, and the width of the whole page does not increase.
- Light and dark themes at 1280×840 and 960×640 were checked visually. The timeline itself is 66px high and keeps the horizontal width of the diff. Long subjects are truncated, and the full text is included in the tooltip and the accessible name.
- The console after the final reload had 0 errors/warnings. Images are `output/playwright/timeline-commit-dark.png`, `timeline-light.png`, `timeline-small-light.png`, `timeline-small-dark.png` and `timeline-many-dark.png`.

## Showing the whole file

Added 2026-09-30. "Diff / Whole file" was added to the heading of each changed file.

- `npm run lint`, `npm test` (27 tests) and `npm run build` passed. Design guard and TypeScript also passed.
- Fictitious sources for all 8 paths were prepared, and tests confirmed that the new line numbers and bodies of the diff match the full snapshots of the entire MR and of each commit. The full-text match between the entire MR and the latest commit, and the difference from an older commit, were also confirmed.
- In the browser, the following were confirmed: scrolling to the end of the full text, the full text including unchanged parts, keeping the display mode when switching commits and files, and resetting in another MR. The full text does not mix in deleted lines or line comment markers, and the markers appear when returning to the diff.
- A component test confirmed the distinction between content not yet fetched and an empty file. The UI catalog can exercise the same full-text view.
- The displays at 1280×840 and 960×640 in both themes were checked visually. There is no horizontal overflow on the whole page. Tab moves to the selection group, the left/right keys and Enter switch the view, and a 2px focus outline was confirmed.
- The browser console after the final reload had 0 errors/warnings. Images are `output/playwright/full-file-dark.png`, `full-file-light.png`, `full-file-small-light.png`, `full-file-small-dark.png` and `full-file-end-dark.png`.

This was checked with a UI mock using fictitious data. Fetching files from a real GitLab and rendering performance for large files are not implemented or not verified. The Rust code was not changed, and the Windows release executable was not regenerated.

## MR detail that starts from the discussion

Added 2026-09-30. The tabs were changed to "Discussion → Changes → Overview", and the initial view was unified to Discussion.

- `npm test` (29 tests), `npm run lint` and `npm run build` passed. Design guard and TypeScript also passed.
- In the browser, the initial view, navigation from project and past MR search, and tab switching in the catalog were confirmed.
- The overview shows the full description and short extra information, and does not duplicate the discussion list or the input fields. Going back and forth with the overview keeps the new comment and reply drafts, and the reply focus and the simulated post were confirmed to work.
- Commit switching and the full-file view on the Changes tab were also exercised. Both themes at 1280×840 and 960×640 were checked visually. At a narrow width the first comment body and the reply are shown, and the page has no horizontal overflow.
- Moving among Discussion, Changes and Overview with the arrow keys and Enter was confirmed. The final browser console had 0 errors/warnings.
- Images: `output/playwright/discussion-first-dark.png`, `discussion-first-light.png`, `discussion-first-small-dark.png`, `discussion-first-small-light.png` and `overview-reference-dark.png`.

This is still a UI mock with sample data. The real API, Rust and the Windows release executable are unchanged.

## GitLab-style comment and review actions

Added 2026-09-30. Regular comments/threads, replies, comments on old/new lines and files, Markdown rendering, editing and deleting your own posts, and checking, publishing and discarding a pending review were added to the mock.

- Integrated validation: `npm test` (10 files, 57 tests), `npm run lint` and `npm run build` passed. TypeScript and design guard are included.
- In the browser, adding and editing a regular comment, making a thread with a reply, and keeping replies after the parent body is deleted were confirmed.
- In a pending review, counts and resolved states do not change, and on submit the replies, resolutions and overview are reflected. Lines on the old side, lines in a full commit text, and whole-file comment targets are also kept.
- Editing a pending body, blocking submit while an edit is unsaved, optional approval, canceling and confirming a discard, and the reset of the overview and approval check after a discard were exercised. Pending reviews across MRs and the separation of inputs by line position were confirmed by integration tests.
- Adding to the review with Ctrl+Enter and an immediate comment with Ctrl+Shift+Enter were confirmed. Showing the line comment button and a 2px focus outline with Tab/Shift+Tab were confirmed.
- Light and dark themes at 1280×840 / 960×640 were checked visually. The input field, the Markdown preview, and the submit confirmation dialog at a narrow width were checked, and the whole page has no horizontal overflow. Input in the catalog can also lead to the pending review confirmation.
- The console after the final reload had no warnings or errors. It was checked separately from old logs caused by intermediate HMR and pre-fix styles.
- Images: `output/playwright/comments-dark-1280.png`, `comments-light-1280.png`, `comments-dark-960.png`, `comments-light-960.png` and `comments-light-dialog-960.png`.

The scope is sample operations in memory. Posting to a real GitLab, server drafts, attachments, suggestions and permission checks are not implemented. See the [parity plan](comment-review-parity.md) for details. Rust and the Windows release executable were not changed this time.

## Screen transitions as data grows

The cause of transitions getting slower as stored data grows was measured with data filled to the limit, and fixed. It is not measured on a real GitLab connection or on WebView2, and the numbers are from the development environment.

| Target | Condition | Before | After | Environment |
| --- | --- | --- | --- | --- |
| Reading the read records | The limit of 16,000 entries (535 KB), unread counts for 50 MR list rows | 282 ms | 1 ms | Browser preview (development build) |
| One read of the local cache | 600 entries × 200 KB (about 120 MB) | 9 to 14 ms | 0.4 to 0.8 ms | `cargo test --release` |
| One write of the local cache | Same | 19 ms | 4 ms | Same |
| Re-rendering 600 comment bodies | No change in content | 653 ms | 9 ms | Vitest (jsdom) |
| Re-showing 600 comment bodies | Reopening the same MR | 1,112 ms | 225 ms | Same |

The read records were parsed in full on every render, so they are now parsed only when the stored content changes. Updating the read records on the MR screen also runs only when the discussions change, not on every render. The cache counted the total size of all entries on every read, so expired entries are now excluded by a read condition, and capacity cleanup is done on write using only the index. Rendered Markdown is reused for up to 2,000 comment bodies. Re-rendering the whole list of 60 discussions and 180 comments still takes about 360 to 420 ms in jsdom, and this remains.

## Reading a saved answer from the cache

Added 2026-11-05. A saved answer is a GitLab response stored as JSON text in the SQLite cache.

**Result:** Rust no longer rebuilds the JSON on a cache read, and the store's lock is held for less time. A whole read of a string-heavy 3.83 MB answer showed no clear gain. The step timings suggest a larger gain for answers made of many small fields, but no whole read of such an answer was measured. Neither was the wait for the lock.

### What changed

All cache work goes through one SQLite connection behind one lock.

| Operation | Before | After |
| --- | --- | --- |
| Cache-only read | Under the lock: read the row and parse it. Then write it out as JSON again | Under the lock: read the row. Outside it: check the text and send it unchanged |
| Saving an answer | Under the lock: write out the JSON and store the row | Outside the lock: write out the JSON. Under the lock: store the row |
| A network read that reuses an identical read's saved answer | Under the lock: read the row and parse it | Under the lock: read the row. Outside it: parse it. It is still written out as JSON afterwards |

The code is `saved_answer` and `query` in `native.rs`, and `check_snapshot` in `storage.rs`.

`check_snapshot` still reads the whole text, so it takes longer on larger answers. A row fails as a storage error if its JSON is malformed, a required field is missing, or a field has the wrong type. `nextPage` and `totalPages` may be absent. Inside `data` only the syntax is read, so out-of-range numbers, very deep nesting and lone surrogates now pass on a cache-only read. The app does not write such values, and `JSON.parse` accepts them. The reuse path in the table still parses the row, so it still fails on them.

The `source` field says where an answer came from, and the saved text keeps the value it was saved with. Rust used to set it to `cache` on a cache-only read. `query_gitlab` now returns `network` there, and `queryGitLab` in `src/lib/gitlab.ts` marks the answer as `cache`. Code that calls `query_gitlab` directly cannot rely on `source`.

### Timings

These are medians on a development PC running Windows 11, using synthetic data. Nothing here was measured on a real GitLab connection. The scripts were not kept in the repository. The sizes of real answers were not examined; 8 MB is the largest answer the cache saves.

The steps were timed in standalone programs, on items of about 900 bytes each, so these answers have many small fields. Ranges are the medians of two runs. The `IgnoredAny`, SQLite and `JSON.parse` rows are from one run.

| Step | 200 KB | 8 MB | Measured with |
| --- | --- | --- | --- |
| Read the row from SQLite | 0.2 ms | Not measured | Python `sqlite3`, 600 rows of 200 KB, OS file cache warm |
| Parse into a JSON value | 0.8 to 1.1 ms | 27 to 38 ms | Release build of `serde_json` |
| Write the value as JSON | 0.4 to 0.5 ms | 15 to 20 ms | Same |
| Read the whole text without building values | 0.2 ms | 7.5 ms | Same, with `IgnoredAny`, standing in for `check_snapshot` |
| `JSON.parse` | 0.6 ms | 24 ms | Node.js 24, not WebView2 |

The whole read was timed from `invoke` to the parsed answer in WebView2, in release builds, one read at a time. The answer was 3.83 MB: 100 items with a 40,000-character description each, so most of it is long strings and there is less to parse than in the table above. Each run made 40 reads.

| Read path | Median of each run |
| --- | --- |
| Before, reproduced | 41, 46, 58 ms |
| After | 37, 39, 89 ms |
| After, three runs on earlier test builds | 43, 48, 50 ms |

These runs cannot show whether reads got faster:

- The ranges overlap.
- The order was fixed: the runs on earlier test builds came first, then the three "after" runs, then the three "before" runs. The earlier test builds had the same read path. The 89 ms run was the first after a build, and its cause is unknown.
- The "before" build is not the old code. It added the old conversion after the new check, outside the lock, so it includes extra work and has different locking.

All of these runs predate the final `check_snapshot`, which also checks the types of `source`, `completeness`, `nextPage` and `totalPages`. They were not repeated with it.

The app runs `quick_check` over the whole database file at every start, before any saved answer can be read. Opening the 117 MB file of 600 rows and running it took 113 and 180 ms: one run on each of two files, with a warm OS file cache, in Python `sqlite3`.

### What was tried and left alone

Moving `fetched` ahead of the `snapshot` column was timed once on 200 KB rows, and so was setting `mmap_size` to 256 MB and `cache_size` to 32 MB. Reads took 0.16 to 0.38 ms with no consistent direction, in the same Python `sqlite3` setup. The differences are a fraction of a millisecond per row, so these settings were not changed. Larger rows were not tried.

### Behaviour checked in the app

A test build with its own data folder ran against a local fake GitLab server. It allowed plain HTTP, which released builds do not. A script drove it over the WebView2 debug port and passed in three runs of the "after" build:

- An answer, a cache miss and an error each reached WebView2 in the expected form.
- With the server stopped and the app restarted, the screen drew the saved answer and labelled it as saved.

That build predates the final `check_snapshot`, whose added type checks are covered by unit tests only.

### Not measured

- The wait for the lock when several screens read or save at once.
- A whole read of an answer made of many small fields, such as a list or a discussion.
- A real GitLab connection, and the sizes of real answers.
- The transfer from Rust to WebView2 on its own.
- Reading an 8 MB row from SQLite.
- Rendering after the read.
- Reads and `quick_check` with a cold OS file cache.



## Start-up code and tab switching

The code loaded before the first screen was halved, and a click on an MR tab no longer waits for the tab to render. The figures are build artifact sizes, not start-up or transition times on WebView2 or with real GitLab data: the machine was shared with other heavy jobs during this work, and timings in the browser preview varied by up to five times between identical runs, so none are recorded.

| Target | Condition | Before | After | Environment |
| --- | --- | --- | --- | --- |
| JS loaded before the first screen | Entry script and its preloaded chunks | 2,211.9 kB (gzip 674.9 kB), 8 files | 1,116.2 kB (gzip 336.2 kB), 5 files | Production build |

The editor's chunk group took React's JSX runtime as a dependency, so every chunk imported the editor and it loaded at start with ProseMirror. The vendor groups now claim what the first screen needs first. The MR detail and code screens, the local clone settings and a README's plain file view load on demand, and the first two are loaded while the app is idle after start. The language files start loading before the other modules evaluate.

The tab strip follows a click at once; the tab renders in the background and another click can interrupt it; N / P do nothing until it has rendered. The click itself still renders the tab being left once more, and a switch renders the MR detail several times as the new tab's reads settle, with the active tab each time; this remains. Keeping the tab being left as it was rendered was tried and dropped: its menus and pickers live outside it and would have stayed usable with outdated handlers.

The watched MRs' activity no longer reruns, with every other watched MR, each time the workspace changes, and the MR screen records read state without rerunning on its own writes. Files without a review mark are no longer hashed. In Rust, a read releases its HTTP slot once GitLab has answered (a failure keeps it until its cooldown is recorded), the response is no longer copied before it is saved, and the duplicate-request check skips an older saved answer in SQL instead of parsing it.

## Clicks during tab switching and rapid clicks

A click on an MR tab, a sidebar tab or an MR row no longer renders the whole workspace before the frame. Measured with the fixture client in a production build in headless Microsoft Edge (Playwright) at 1280×840 with the CPU throttled 4×, two runs each, alternating with the build before the change (d97d003); medians of the steps of each scenario. Not measured on WebView2 or with real GitLab data, and the machine was shared with other work.

| Target | Before: click to next paint | After | Before: longest frame | After |
| --- | --- | --- | --- | --- |
| MR tab (7 switches) | 312 ms | 64 ms | 360 ms | 130 ms |
| Sidebar tab between 4 open MRs (6 switches) | 448 ms | 64 ms | 390 ms | 150 ms |
| 16 MR tab clicks 60 ms apart | 704 ms | 128 ms | 701 ms | 861 ms |
| 12 sidebar tab clicks 80 ms apart | 2,504 ms | 256 ms | 2,471 ms | 863 ms |
| Opening an MR from the list | 560 ms | 40 ms | 781 ms | 341 ms |

Long tasks in the two rapid-click scenarios fell from 5.8 s and 8.0 s to 2.7 s and 2.0 s.

The location was read with useSyncExternalStore, which React always renders at once, so every click rendered the whole workspace (about 1,100 to 1,250 components) inside the click. The screens now follow the location in a transition, which a later click interrupts; the MR tab strip moves to the clicked tab at once by itself. GitLab answers (useGitLabQuery), loaded discussion and diff pages, activity, notifications and the personal workspace also render in transitions. Showing an MR recorded it as recently viewed, and the record rendered every screen that reads the workspace; the visit records (`recent`, `shown`), which no screen shows, no longer do. A composer starting to hold back updates rendered the whole workspace for the update button; only the update controls render now. Moving the pointer onto the expanded sidebar rendered the navigation.

What remains: the commit of a transition (DOM changes, and the effects of the screen being hidden and the one being shown) runs in one task, so a long frame still appears once when a switch finishes and when a new MR mounts; the MUI tab strip renders twice more after a click to place its indicator.

## Opening a long discussion

Added 2026-11-05. Before this change, opening the Discussion tab mounted every thread together: `content-visibility: auto` skips layout and paint, but not React's render and mount of threads out of view. How threads mount now is described under "Long discussions" in the [UI design](ui-design.md). Section 14 of [Architecture](architecture.md) sets no number for opening a discussion.

Measured on 2026-11-06 with the fixture client (the client's screens on fixed data with no GitLab connection, `?fixture=ready`). The answer was synthetic: 60 threads with 3 comments each (140 KB), arriving at once and opening at the newest thread, on a first open of the discussion with every comment unread. The build used production React without minifying and ran in headless Microsoft Edge (Playwright) at 1280×840. "Off" is the same code with deferred mounting switched off; "on" has it on. They were alternated, and the table gives medians of 5 pairs at normal CPU speed and 2 pairs with the CPU slowed 4×. Each run lasted from the click on the tab until every thread had mounted and no long task had started for 1.5 s. Long tasks were read with a `PerformanceObserver`. The scripts are not in the repository.

| Target | Normal CPU: off | On | Slowed 4×: off | On |
| --- | --- | --- | --- | --- |
| Click to the first comment | 1,602 ms | 680 ms | 9,628 ms | 4,040 ms |
| Longest task | 514 ms | 243 ms | 3,102 ms | 1,080 ms |
| All long tasks added up | 749 ms | 321 ms | 8,025 ms | 12,714 ms |
| Click to every thread mounted | 1,736 ms | 2,283 ms | 9,800 ms | 25,574 ms |

Other jobs were running on the PC and their load was not recorded. With deferred mounting off at normal speed, the first comment took 1,420 to 2,356 ms, so use the table for direction and rough size only.

What can be said:

- The first comment appeared sooner and the longest task was shorter in all 7 pairs. At normal speed the medians are about 2.4 times sooner and 2.1 times shorter.
- Every thread took longer to mount in 3 of the 5 pairs at normal speed and in both pairs with the CPU slowed 4×, where the median is about 2.6 times as long.
- Whether the total work fell cannot be told. The added-up long tasks fell at normal speed and rose with the CPU slowed 4×, and they also depend on how the work was split into tasks.

Checked in the same browser and build at normal CPU speed:

| Check | Result |
| --- | --- |
| The discussion ends up at the newest thread once all threads have mounted | In 5 of 5 runs, the last thread was where it is with deferred mounting off (top 188 px, `scrollTop` 45,532) |
| N (next unresolved thread), pressed with 55 of 60 threads waiting | In 3 of 3 runs, the first comment of the first thread had the focus; that thread was waiting, far from where the discussion opens |
| Scrolling up 20 wheel steps of 900 px during mounting | An empty box was on screen in 29 of 180 frames, at most 3 at once |
| Returning to a Discussion tab built again under memory pressure | The same thread at the same offset (`scrollTop` 9,000) |

Not checked:

- WebView2, which is what the product runs on, and a real GitLab connection.
- A PC with less other work.
- That the opening position does not move on screen during mounting. Only its place after mounting was compared.
- A discussion opening at an unread comment in the middle. A unit test covers only that its thread mounts at once.
- A comment being edited or a reply being written while threads wait, which has no test either.
- Moving with N, P or the thread outline to a folded thread that is waiting. N was checked only on a thread that is open.
- Where the reader's place goes when threads above mount after the reader has scrolled.
- How long a tab built again under memory pressure takes, as it mounts all its threads together.
- How a tab built again under memory pressure behaves now that it first waits out of sight until its saved data is read. The checks above were made when such a tab showed at once. It still mounts its threads the same way.
- Other numbers of threads. The values in [Long discussion rendering](performance.md#long-discussion-rendering) (12 threads, 4 on each side, 110 px per row, 1,000 px from the view) were not derived from measurements.
- What the remaining longest task consists of.

## MR tabs kept under memory pressure

Added 2026-11-13. Under memory pressure, an MR keeps only the tab on view. The [UI design](ui-design.md) describes this under "Long discussions". For a time, an MR also kept the tab shown before. This section gives the measurements that led back to keeping one tab.

Measured on 2026-11-12 and 2026-11-13 with the fixture client (`?fixture=ready`). Memory pressure was simulated with `&lowMemory`, so memory pressure was already on when the app started. Every MR had generated files. One file had 3,000 lines and rendered as 3,600 diff rows. Three production builds were compared:

- f290a5c: the rules for memory pressure before 5fc71a4. Only the tab on view was kept. No MR was kept under the list. A new screen showed at once instead of waiting out of sight. The colors of a diff were not kept.
- 5120616: The tab shown before was kept too. The MR shown last stayed under the list. A new screen waited out of sight. It also contains the changes to the diff view made after f290a5c. One of them keeps the colors of the 4 files colored last.
- e4a8bfb: as 5120616, but only the tab on view is kept. It also contains one commit that changes the Changes tab (the range arrows) and one that changes the sidebar.

Each run used a new browser context in headless Microsoft Edge (Playwright) at 1280×840. The CPU was slowed 4× unless noted. The order of the builds changed from round to round. The tables give medians of 5 rounds. Rows measured at normal CPU speed give medians of 3 rounds.

"First rows" is the time from the click on the Changes tab until its rows show. Long tasks were read with a `PerformanceObserver`. Memory was read after a forced garbage collection.

The PC had other work running, so compare the builds with each other, not with other sections. The scripts are not in the repository.

Returning to the Changes tab from the Discussion tab, under memory pressure:

| Target | f290a5c | 5120616 | e4a8bfb |
| --- | --- | --- | --- |
| First rows | 1,479 ms | 2,860 ms | 1,411 ms |
| Every row of the first file colored | 4,859 ms | 2,860 ms | 2,840 ms |
| All long tasks added up | 2,575 ms | 2,725 ms | 901 ms |
| First rows, normal CPU speed | 401 ms | 953 ms | 310 ms |

Opening the same MR again from the list, under memory pressure:

| Target | f290a5c | 5120616 | e4a8bfb |
| --- | --- | --- | --- |
| MR on screen | 904 ms | 307 ms | 294 ms |
| Until 500 ms pass with no long task | 2,288 ms | 396 ms | 420 ms |

Memory under memory pressure, read 35 seconds after returning to the list. Before returning, each of 3 MRs was opened and its 4 tabs were shown one after another:

| Target | f290a5c | 5120616 | e4a8bfb |
| --- | --- | --- | --- |
| JavaScript heap | 19.3 MB | 27.9 MB (largest run 85.1 MB) | 26.2 MB (largest run 26.5 MB) |
| DOM nodes | 636 | 1,502 (largest run 176,924) | 1,042 (largest run 1,042) |

What can be said:

- With the tab shown before kept, the first rows of a returning Changes tab showed about twice as late as with one tab kept. The long tasks added up to about 3 times as much.
- In 5120616, one run in 5 ended with 176,924 DOM nodes and 85 MB of heap on the page, against about 1,500 nodes and 28 MB in the others. In an earlier round of the same measurement, one run in 5 ended with 114 MB on the page.
- A hidden screen had stayed in those runs, but which one was not recorded. By the rule of 5120616, the Changes tab was not among the tabs kept at that point. The large diff therefore does not explain the hidden screen, and the cause is not known. e4a8bfb did not show this in 5 runs, which does not prove that the cause is gone.
- Opening the MR shown last again is faster in 5120616 and e4a8bfb. e4a8bfb held about 7 MB and 400 DOM nodes more than f290a5c. The difference includes the MR kept under the list and the other changes between the builds. How much each part holds was not measured.
- Without memory pressure, returning to the Changes tab did not differ beyond the noise. Opening the Changes tab the first time and switching to the Discussion tab were slower in e4a8bfb than in f290a5c. The first rows of the Changes tab showed at 1,950 ms in e4a8bfb against 1,556 ms in f290a5c. These steps and opening an MR were measured again on ab491b1 against f290a5c at normal CPU speed, over 20 pairs in a balanced order. In the CPU time of the page's main thread, only opening the Changes tab the first time differed (8% more, medians of the per-pair ratios; more in 13 of 20 pairs). In elapsed time until settled, every step was a little longer in ab491b1 (ratios 1.05 for opening an MR, 1.11 for opening the Changes tab, 1.04 for switching to the Discussion tab and 1.06 for returning to the Changes tab). In 5 pairs, the medians of the elements whose style was computed again and of the DOM nodes were the same within 1% on every step, and the medians of the React commits differed by at most one. The PC was 31% to 86% busy, and the cause of the longer times was not separated.

Not checked:

- WebView2 and real memory pressure from the system.
- A switch from normal to memory pressure while the app is running.

## Returning to the Changes tab

Added 2026-12-10. Returning to a kept Changes tab rendered every diff row again. A diff renders its rows in groups of 50, and a group renders again when one of its props is a new object. One of them is the folds: the runs of deeper-indented lines, or the sections under a Markdown heading, that a reader can collapse as in an editor. The MR screen passes new thread handlers (reply, resolve, open a discussion) to the diff with every render. The folds and the marks beside the scrollbar were made from the object that holds those handlers, so every render of the MR screen gave every group new folds. They are now made from the threads, drafts and line comment editor alone. In a profile of one run before the change, returning to the Changes tab rendered all 72 groups of the first file's 3,600 rows, and the folds were the only prop of theirs that changed. A unit test checks that new thread handlers alone no longer render the rows again.

Two smaller changes came with it:

- A diff left before it was colored goes on coloring from where it stopped when its tab shows again. Before, it started over.
- A diff does not note the line at its top while another tab fades in over it. Before, the scroll of the tab fading in made the diff measure its rows, which laid out every row in the middle of the switch.

Measured on 2026-12-10 with `npm run perf -- --runs 10`, without `--low-memory`, the CPU slowed 4× and the default data: a 3,000-line first file shown as 3,600 rows, 40 more files and 60 threads. The base was 6cc8299, the code just before the change. The target was the same code with this change, before it was committed. The PC was 13–38% busy (median 19%). No run failed. On 6cc8299, no step began with the speed check over 1.5 times its median for that step. With the change, 3 steps did: scrollDiff (9.1×) and discussion (1.7×) in one round, and returnChanges (53.8×, 2,162 ms against about 40 ms) in another. A slow page makes a step longer, so they do not make the change look faster.

Returning to the Changes tab from the Discussion tab (`returnChanges`):

| Number | 6cc8299 | With the change | Ratio (lower/higher/pairs) |
| --- | --- | --- | --- |
| settled | 9,109 ms | 2,839 ms | 0.28 (10/0/10) |
| cond1 (first rows) | 6,911 ms | 2,491 ms | 0.32 (10/0/10) |
| long tasks, total | 4,396 ms | 1,769 ms | 0.34 (10/0/10) |
| main thread busy | 9,590 ms | 3,906 ms | 0.40 (10/0/10) |
| script | 8,172 ms | 2,543 ms | 0.31 (10/0/10) |

At `end`, the JavaScript heap was 106 MB with the change against 139 MB on 6cc8299 (0.77, 10/0/10). The DOM nodes did not differ.

What can be said:

- Returning to the Changes tab took about a third of the time in the medians, and it was shorter in all 10 rounds. Per round, settled took 0.19 to 0.53 of the time on 6cc8299.
- Opening an MR, opening the Changes tab the first time, switching to the Discussion tab and the two scrolling steps did not differ by the rule in [Measuring screen performance](performance.md).
- An earlier comparison of 5 rounds, on the same code and a busier PC (17–58%), gave a cond0 ratio of 1.45 (1/4/5) for opening an MR. By the rule this is not a difference. In 2 of the 4 rounds where the change was slower, the speed check took 3.2 and 2.2 times its median. The 10 rounds above did not show it, so no slowdown of opening an MR is claimed.
- Why the heap at `end` is smaller was not looked into.

Not checked:

- WebView2 and a real GitLab connection.
- Returning under memory pressure, where the Changes tab is built again rather than kept.
- Which of the three changes gives how much of the difference. The steps also do not measure coloring after a return: `returnChanges` has no cond2.
- Renders of the MR screen while the Changes tab is on view, such as those 自動更新 (auto refresh) brings every 60 s and when the window gets focus. `npm run perf` switches 自動更新 off. Before this change, such renders rendered every row too, so they may gain as well.

## Rendering only the diff rows near the view

The measurements of this design were made before two adjustments described in [Diff rendering](performance.md#diff-rendering). One is that every scroll restarts the 0.4 s wait. The other is that a piece that holds the focus or a selection is not emptied. Three steps took less time than in v0.36.0, which rendered every row. They are returning to the Changes tab from another tab, returning to it a second time, and going back to the MR list. Scrolling the diff took more main thread CPU, as rows are made when their piece comes near the visible part. The runs below include the results of a shorter run of the code with those adjustments.

Added 2026-12-10. After v0.36.0, switching tabs and MRs was slow, and so was showing a screen kept from before.

The cause was the size of the Changes tab. It rendered every row of the diff, about 178,000 DOM nodes for the default data. It kept those nodes while the tab was hidden. Each time a kept screen was shown or hidden, the browser recalculated the style of all those nodes. Traces of v0.36.0 were taken on 2026-12-10 with `--trace` at CPU 1×. In the steps that switch tabs and MRs, this style recalculation (`UpdateLayoutTree`) took 200–330 ms per switch.

The diff now renders only the pieces of 50 rows near the view. A piece starts rendering within 1,000 px of the view. Once the view has stayed still for 400 ms, the diff empties the pieces more than 2,500 px from the view. It empties them 2 at a time, while the browser is idle. An empty piece keeps the height its rows took, so the page keeps its length.

Some pieces always render. [Diff rendering](performance.md#diff-rendering) lists them, in the sentence that begins "Some pieces always render". For a line inside an empty piece, the marks beside the scrollbar work out its place from the height of the piece.

Measured on 2026-12-10 with `npm run perf -- --target HEAD --target worktree --runs 5 --cpu 1 --high-priority`. The data was the default: a 3,000-line first file shown as 3,600 rows, 40 more files and 60 threads. HEAD was 57e6c48 (v0.36.0 and the docs commits after it). The target was the same code with this change, before it was committed. The PC was 37–65% busy (median 44%), because other work could not be stopped. No run failed.

Before 22 steps, the speed check took over 1.5 times its median for that step. Among the steps compared below, these were:

- `changes`, `discussion` and `scrollDiff`: none.
- `changesAgain` and `backToList`: only on the change's side, in 2 rounds of `changesAgain` and 1 round of `backToList`. A slow speed check on that side makes the change look slower, not faster.
- `returnChanges`: on 57e6c48's side, in 3 rounds. In the other 2 rounds too, the change took less time: 867 ms where 57e6c48 took 4,644 ms, and 664 ms where it took 901 ms.
- `switchOtherMr`, `switchMr` and `switchMrAgain`: on both sides.
- `openMr`: on the change's side, in 1 round. This makes the change look slower, not faster.

Rows that show a difference by the rule in [Measuring screen performance](performance.md):

| Step | Number | 57e6c48 | With the change | Ratio (lower/higher/pairs) |
| --- | --- | --- | --- | --- |
| `discussion` | settled | 7,040 ms | 5,195 ms | 0.61 (5/0/5) |
| `returnChanges` | settled | 4,632 ms | 2,387 ms | 0.74 (5/0/5) |
| `changesAgain` | settled | 4,879 ms | 2,059 ms | 0.38 (5/0/5) |
| `backToList` | settled | 2,384 ms | 704 ms | 0.32 (5/0/5) |
| `switchOtherMr` | longest frame | 382 ms | 301 ms | 0.51 (5/0/5) |
| `end` | DOM nodes | 186,679 | 19,515 | 0.10 (5/0/5) |
| `end` | JS heap | 145 MB | 67.2 MB | 0.46 (5/0/5) |

The run above measured the code before two later changes. With the first, every scroll in the page restarts the 0.4 s wait. With the second, a piece that holds the focus or part of a text selection is not emptied. The code with these changes was measured on 2026-12-10 with `npm run perf -- --target HEAD --target worktree --runs 3 --cpu 1 --high-priority`. The PC was 24–45% busy, with a median of 37.5%. No run failed. Among the settled times and the `end` rows, these were lower with the change in all 3 rounds (3/0/3): the settled of `discussion` 0.43, `returnChanges` 0.48, `switchOtherMr` 0.31 and `switchMrAgain` 0.72, and at `end` the DOM nodes 0.10 and the JS heap 0.45 (148 MB and 66 MB). Of all the rows, these were higher with the change in all 3 rounds (0/3/3): the script of `scrollDiff` 13.30 and its longest frame 1.03, the cond0 of `changes` 1.09 and its dropped frames 1.13, and the layout of `openOtherMr` 1.18 and of `switchMr` 3.24. The frame p95 and the main thread CPU of `scrollDiff` did not go the same way in every round. Each was lower with the change in 1 round and higher in 2 (1/2/3), and their ratios were 3.25 and 1.81. In the first 2 rounds of `scrollDiff`, the speed check was about 150 ms on the change's side, and 25 ms and 22 ms on HEAD's side. So the page was not equally fast on both sides. In the third round, the speed check was about 150 ms on both sides, and the change was faster. Frame p95 was 94 ms with the change and 374 ms on HEAD. Main thread CPU was 1,382 ms with the change and 3,281 ms on HEAD. Three rounds are too few for the rule in [Measuring screen performance](performance.md), so no row of this run is claimed as a difference.

Two earlier runs measured the change before pieces were emptied 2 at a time. Nothing else differed.

- A run of 5 rounds at 1× (PC 35–59% busy). When a row in this section went the other way in this run, the row also gives this run's value. The row does the same when it is a difference in one run but not in the other. For `switchMr` and `switchMrAgain`, the values are under "Not checked".
- A run with `--cpu 4 --runs 3` (PC 28–41% busy). `backToList` was shorter in all 3 rounds, at 0.10 (3/0/3). `switchMr` was also shorter in all 3 rounds; its values are under "Not checked". Before some of its steps, the speed check was 1.5 to 22.6 times its median. Before 5 of them, it was 9.9 times or more. So its other rows are not used.

Rows that are not a difference in the run above, but went the same way in the earlier 1× run:

| Step | Number | Run above | Earlier 1× run |
| --- | --- | --- | --- |
| `changes` | settled | 0.56 (4/1/5) | 0.51 (5/0/5) |
| `changes` | main thread CPU | 0.61 (4/1/5) | 0.55 (5/0/5) |
| `returnChanges` | longest frame | 0.53 (4/1/5) | 0.50 (4/1/5) |
| `scrollDiff` | main thread CPU | 1.30 (1/4/5) | 1.15 (0/5/5) |

What can be said:

- Returning to the Changes tab, going to it once more and going back to the MR list were shorter in every round. With the change, these steps took about a third to three quarters of the time they took on 57e6c48. In the earlier 1× run, returning to the Changes tab was shorter in 4 of 5 rounds, 0.43 (4/1/5).
- Opening the Discussion tab was shorter in every round. In the earlier 1× run, it was shorter in 3 of 5 rounds, 0.75 (3/2/5).
- The longest frame of `switchOtherMr` was shorter in every round. In the earlier 1× run, it was shorter in 3 of 5 rounds, 0.42 (3/2/5).
- The settled of `changes` is not used here as the time to open the Changes tab. With the change, it waits for the coloring of the rendered rows only, not of all 3,600 rows. So the two settled times do not measure the same work. For reference, it was shorter in 4 of 5 rounds in the run above, and in all 5 rounds in the earlier 1× run.
- From `changes` on, the page with the change held 0.06 to 0.21 times as many DOM nodes as on 57e6c48. At `end`, it held 0.10 times as many, and about half the JavaScript heap.
- Scrolling the diff took more main thread CPU in 4 of 5 rounds in the run above, and in all 5 rounds in the earlier 1× run. Rows are made as they come into view, while 57e6c48 made them all when the Changes tab opened. Opening the tab and scrolling together took 9.3 s of main thread CPU with the change and 11.2 s on 57e6c48.
- The frame p95 of the scroll went different ways in the two runs: 0.83 (3/2/5) in the run above, and 1.34 (1/4/5) in the earlier 1× run. The longest frame did not differ.
- `switchMr` and `switchMrAgain`: settled and the conditions did not differ in the run above. Their pairs split. Style recalculation was lower in every round: 0.21 (5/0/5) for `switchMr` and 0.56 (5/0/5) for `switchMrAgain`. Layout of `switchMr` was higher in every round, 1.52 (0/5/5).
- `openMr` was slower in all 5 rounds: settled 1.11 (0/5/5), so by the rule in [Measuring screen performance](performance.md) it is a difference. The medians differ by 2% (2,708 ms and 2,769 ms). The change's speed check was also higher in all 5 rounds, 2.75 (0/5/5). A slower page during the change's steps makes the change look slower, not faster. In the earlier 1× run the ratio was 1.07 (1/4/5), which is not a difference.
- The only part of this change that runs when an MR opens is the emoji picker's background layout. In the `openMr` traces, the change spent about 140 ms more in React rendering than 57e6c48. The reason was not found.
- cond1 of `changes`, when the first rows show, was 1.14 (1/4/5) in the run above and 1.04 (2/3/5) in the earlier 1× run. No difference is claimed.

Other changes that came with it:

- The rows of a piece are wrapped in one element, so emptying a piece removes one node from the page rather than every row.
- Pieces coming into view are rendered in a transition, so making their rows does not hold up the frames of a scroll.
- The emoji picker lays its glyphs out in the background only after the reader has not scrolled, typed or clicked for 1 s. The box it measures them in has `contain: strict`.
- `npm run perf` got the steps from `returnDiscussion` to `switchMrAgain`, and the options `--trace`, `--high-priority` and `--no-switch`. Its report got the main thread CPU and renderer CPU numbers. `scripts/perf/trace-summary.mjs` was added to summarize traces. See [Measuring screen performance](performance.md).

Not checked:

- WebView2 and a real GitLab connection. The runs were in headless Edge with web accessibility on, on a busy PC.
- The discussion. It mounts every thread and was not changed. Opening it added about 7,000 DOM nodes on both targets. Showing a kept Discussion tab still runs the effects of every thread again.
- Why `switchMr` was faster in both earlier runs but not in the run above. In the earlier 1× run, the settled of `switchMr` was 0.50 (5/0/5), its cond1 0.51 (5/0/5) and its layout 1.76 (1/4/5). In the same run, the settled of `switchMrAgain` was 0.66 (4/1/5) and its cond1 0.58 (4/1/5). In the 4× run, the settled of `switchMr` was 0.58 (3/0/3). Those runs did not empty pieces 2 at a time. Whether that caused the difference was not checked.
- Scrolling at the speed of a reader. `scrollDiff` scrolls much faster, as given in the steps of [Measuring screen performance](performance.md).
- Making the steps of coloring the diff smaller. The change did not touch the coloring. Each step colors 50,000 characters. In the trace of `changes` with the change, each step took 60–90 ms, but tracing slowed them. The steps run the same way before and after the change. See "Coloring the diff in a worker" below.

## Coloring the diff in a worker

Added 2026-12-11. Before this change, when the Changes tab opened, its first render colored the top 50,000 characters on each side of the first file. That coloring took 273 ms before the first rows showed. It was measured on a trace of e412a88 on 2026-12-11, with the default data and the CPU at 1×. The rest of the file was then colored on the page in tasks of about 35 to 150 ms. A click or a key press during the coloring waited for the task.

The diff is now colored in a Web Worker, as described in [Syntax highlighting](performance.md#syntax-highlighting), from the sentence that begins "Where a Web Worker can run". The page asks for the next coloring run while it puts the colors of the run that just came back into the rows. The worker starts when the review screen loads, so that it has loaded highlight.js before the first diff needs it.

Two smaller changes came with it:

- The diff measures the width of a character once for each font. Before, each time the Changes tab showed again or the view changed size, the diff added a probe to the rows. The rows were then laid out again.
- The overview ruler measures the lines on screen in the next frame after it mounts, not during the commit.

Two targets were measured on 2026-12-11 with the default data. One is the base e412a88, the code just before the change. The other is the same code with this change, before it was committed. The command was `npm run perf -- --target e412a88 --target worktree --runs 5 --high-priority`. It ran once with `--cpu 4`, while the PC was 9–18% busy, and once with `--cpu 1`, while the PC was 9–26% busy. The ratio is the median of the per-round ratios, as in [the performance guide](performance.md). It can differ from the ratio of the two medians shown. "5/0" means lower on this change in 5 rounds and higher in none.

The numbers below moved in the same direction in all 5 rounds, by more than 10%. They were taken from the settled times, the conditions, long tasks, dropped frames and main thread CPU.

| Step | Number | CPU | e412a88 | This change | Ratio |
| --- | --- | --- | --- | --- | --- |
| `changes` | settled | 4× | 3,821 ms | 2,943 ms | 0.76 (5/0) |
| `changes` | long tasks, total | 4× | 2,985 ms | 1,735 ms | 0.60 (5/0) |
| `changes` | main thread CPU | 4× | 1,021 ms | 823 ms | 0.78 (5/0) |
| `changes` | dropped frames | 4× | 81.8% | 67.5% | 0.83 (5/0) |
| `switchOtherMr` | long tasks, total | 4× | 553 ms | 407 ms | 0.83 (5/0) |
| `changes` | cond1 | 1× | 315 ms | 264 ms | 0.79 (5/0) |
| `changes` | long tasks, total | 1× | 284 ms | 182 ms | 0.64 (5/0) |
| `changes` | dropped frames | 1× | 57.9% | 38.1% | 0.69 (5/0) |
| `returnChanges` | long tasks, total | 1× | 206 ms | 118 ms | 0.57 (5/0) |
| `backToList` | main thread CPU | 1× | 569 ms | 116 ms | 0.33 (5/0) |
| `backToList` | cond0 | 1× | 125 ms | 94.7 ms | 0.85 (5/0) |
| `openOtherMr` | cond0 | 1× | 161 ms | 141 ms | 0.89 (5/0) |

In one of the two runs or both, the numbers below were worse on this change in all 5 rounds, by more than 10%. This table looks at every number in the report, not only the kinds chosen for the table above.

| Step | Number | CPU | e412a88 | This change | Ratio |
| --- | --- | --- | --- | --- | --- |
| `changes` | cond2 | 4× | 1,561 ms | 2,943 ms | 1.86 (0/5) |
| `changes` | cond2 | 1× | 315 ms | 601 ms | 1.79 (0/5) |
| `changes` | layout | 1× | 135 ms | 333 ms | 2.54 (0/5) |
| `changes` | renderer CPU | 1× | 1,639 ms | 2,050 ms | 1.27 (0/5) |
| `returnDiscussion` | settled | 4× | 2,247 ms | 3,139 ms | 1.29 (0/5) |
| `returnDiscussion` | long tasks, total | 4× | 1,185 ms | 1,927 ms | 1.31 (0/5) |
| `returnDiscussion` | main thread CPU | 4× | 662 ms | 862 ms | 1.26 (0/5) |
| `returnDiscussion` | main thread busy | 4× | 2,763 ms | 3,688 ms | 1.29 (0/5) |
| `returnDiscussion` | renderer CPU | 4× | 3,526 ms | 4,961 ms | 1.16 (0/5) |

What is known about them:

- `changes` cond2 is later because the rendered rows below the first 10,000 characters wait for the first coloring run to come back from the worker. Before this change, the first render colored them. With the default data, the rows on screen at 1280×840 fall in the first 10,000 characters. On both e412a88 and this change, the first render colors them. Rows on screen can fall below the first 10,000 characters with longer lines, in side-by-side, or in a taller window. Those rows show plain until the first coloring run comes back. Those cases were not measured.
- `changes` layout is higher because the emoji picker lays out its glyphs while the page is idle. With the coloring moved to the worker, the page becomes idle earlier. In a traced 4× round, this change ran 9 layouts in `changes`, all in idle callbacks. Each laid out 2 objects, the picker's hidden box, and together they took 163 ms. e412a88 ran none of these layouts in `changes`. It ran 8 of them in `scrollDiff`, which took 127 ms. At 1×, `backToList` layout fell from 377 ms to 18 ms. This fall also lowered the main thread CPU of `backToList` in the first table. The cause of this fall was not shown. In the traced 4× round, both targets ran the picker's layouts during `backToList`, 12 on e412a88 and 13 on this change. No 1× round was traced.
- `changes` renderer CPU counts every thread of the page's process, the worker included. The worker loads highlight.js a second time and colors the file there.
- In this 4× run, `returnDiscussion` counts as a difference by the rule. It was not seen in the other runs. In a 4× run of the code before the overview ruler change, with the PC 10–20% busy, `returnDiscussion` settled split between the rounds. It also split in a 4× run of this code with the PC 27–62% busy. In the 1× run above, it was 0.93 (5/0). In a traced 4× round of this code, `returnDiscussion` took 833 ms of main thread CPU against 1,446 ms on e412a88. No cause was found. The rule gives a run with `--runs 10` as the next step, and that run was not made.

At 1×, `changes` settled was 0.95 and split between the rounds (3/2). An earlier 1× run of this change was made before the overview ruler change. In that run, `changes` settled was 1.05. It was higher in all 5 rounds, but by less than 10%.

Not checked: whether input waits less during the coloring. The runs above count long tasks and dropped frames, not the delay of a click or key press. Also not checked: the time until a long file is colored on the real WebView2, and how long the top of a long file shows its partial colors there. The worker's memory was not measured. The JS heap in the report counts the page alone. At the end of the 1× run, it was 66.0 MB on e412a88 and 66.6 MB on this change.

## Screen performance at the start of the Base UI migration

Added 2026-12-10. These numbers record the screens before the [migration from MUI to Base UI](base-ui-migration.md) (step `s0-perf`), so that the same measurement can be repeated after it.

Measured on 2026-12-10 with `npm run perf` at its defaults, as described in [Measuring screen performance](performance.md). One target, `fc48b7b`, was measured, in 5 runs with the CPU slowed 4×. The fixture client used generated data: a first file of 3,000 lines, 40 more files and 60 threads. Auto refresh was off, and `--low-memory` was not used. The tables give medians of the 5 runs.

Clicks:

| Step | Until settled | Until the first condition shows | Longest frame | Dropped frames |
| --- | --- | --- | --- | --- |
| Page load | 13,366 ms | MR list: 9,489 ms | – | – |
| Opening the MR from the list | 6,406 ms | Its title: 5,877 ms | 2,771 ms | 70.6% |
| Changes tab | 27,698 ms | First rows: 5,972 ms | 4,872 ms | 78.6% |
| Discussion tab | 15,332 ms | Its content: 12,917 ms | 5,653 ms | 69.9% |
| Back to the Changes tab | 12,201 ms | First rows: 12,062 ms | 4,793 ms | 75.8% |

Scrolling, 20 steps of 900 px every 50 ms:

| Step | Frame p95 | Frame p99 | Longest frame | Dropped frames |
| --- | --- | --- | --- | --- |
| The diff, down | 100 ms | 276 ms | 1,031 ms | 58.1% |
| The discussion, up | 80.1 ms | 150 ms | 450 ms | 44.2% |

After a forced garbage collection at the end, the page held 183,876 DOM nodes and 134 MB of JavaScript heap.

The PC was 25% to 59% busy (median 43%). No run failed. Four steps began while the page ran more than 1.5× slower than usual for that step:
- the Discussion tab in the first run (2.3×) and in the second run (1.7×)
- scrolling the discussion in the first run (2.2×) and in the third run (1.9×)

Edge's web accessibility was off before the runs and on after them, so for at least part of the time the numbers include updating the accessibility tree. Edge can switch it on without being asked. Why and when it does so is not known ([Measuring screen performance](performance.md)). This is one reason to compare only targets measured in the same `npm run perf`.

What can be said is only that these are the numbers of `fc48b7b` on this PC on this day. Nothing was measured beside them, so they show no difference.

What cannot be said:

- Whether the migration makes the screens faster or slower. The [migration plan](base-ui-migration.md) (`s0-perf`) says how that comparison is made.
- How the screens perform on WebView2 or with a real GitLab connection.

## Screen performance after the Base UI migration

Added 2026-12-12. This is step `s4-perf` of the [migration plan](base-ui-migration.md). It compares the screens at `03a5d73`, after the migration, with the screens at `fc48b7b`, the start that `s0-perf` measured.

In short: every click step settled sooner on `03a5d73` than on `fc48b7b`, most of them 2.5 to 12 times sooner. The page also held about a tenth of the DOM nodes. Most of this came before the migration's main work, from two changes made for performance.

The migration itself, from `b0fc5af` to `03a5d73`, made the Discussion tab show its content sooner. Opening the second MR settled sooner in run 2. Run 3 did not measure this step. Other settled times showed no clear difference. The migration also made layout longer while scrolling the discussion and in two clicks. This step records these layout increases and does not fix them. "Why layout rose, and the scenario fixed" at the end of this section later found that these increases came from flaws in the scenario, not from the migration.

### How it was measured

Three runs of `npm run perf` were made on 2026-12-12. Unless noted, they used the defaults in [Measuring screen performance](performance.md): CPU slowed 4×, a first file of 3,000 lines, 40 more files and 60 threads, auto refresh off, and neither `--low-memory` nor `--high-priority`. Edge's web accessibility was on before and after every run.

| Run | Targets | Rounds | PC busy | Report |
| --- | --- | --- | --- | --- |
| 1 | `fc48b7b`, `03a5d73` | 5 | 10–34% (median 11%) | `output/perf/s4-perf` |
| 2 | `b0fc5af`, `03a5d73` | 5 | 9–13% (median 10%) | `output/perf/s4-perf-b0fc5af` |
| 3 | `b0fc5af`, `03a5d73` | 10, with `--no-switch` | 9–14% (median 10%) | `output/perf/s4-perf-b0fc5af-10` |

The reports are not in the repository.

- Run 1 is the comparison that the migration plan asks for. It measures the start again in the same `npm run perf` as the later commit.
- `b0fc5af` is `main` on 2026-12-11. It includes two changes for performance outside the migration, both described in sections above: "Rendering only the diff rows near the view" (`e412a88`) and "Coloring the diff in a worker" (`1d31525`). At `b0fc5af`, 162 files in `src` still import `@mui/material`. After it, `main` received only migration steps, two small fixes and a docs change. So runs 2 and 3 show the effect of the migration without those two changes.
- Some rows of run 2 split between the rounds. The performance guide says to repeat the run with more rounds in that case, so run 3 repeats run 2 with 10 rounds. `--no-switch` leaves out the steps after `returnChanges`.
- This checkout no longer has MUI in `node_modules`, so `fc48b7b` and `b0fc5af` cannot be built here as "How a target is built" in the performance guide describes. `fc48b7b` reused its build from `s0-perf`. `b0fc5af` was built in a temporary checkout with its own `npm ci`. Both builds used `scripts/perf/vite.perf.config.mjs`. Since `fc48b7b`, that file has changed only for `--render-audit`, which was not used.
- No run failed. In runs 1 and 2, every step ran in every round on every target, including `switchMr`, `switchOtherMr` and `switchMrAgain`. Run 3 left out the steps after `returnChanges`. The `s0-perf` section above has no numbers for the steps after `returnChanges`, because `s0-perf` did not have those steps.
- In round 3 of run 1, another worktree ran `npm run build`. The PC was 34% busy during the `fc48b7b` run of that round and 25% during the `03a5d73` run. Leaving round 3 out does not change the direction of any run 1 row listed under "What is higher on `03a5d73`, and where it came from" below.

The tables give medians. Ratios and `lower/higher/pairs` are read as in the performance guide. "Lower" means lower on `03a5d73`.

### Run 1: the start against the end

Page load and clicks:

| Step | Settled, `fc48b7b` | Settled, `03a5d73` | Ratio | Main thread busy, ratio | DOM nodes, `fc48b7b` → `03a5d73` |
| --- | --- | --- | --- | --- | --- |
| Page load | 4,465 ms | 3,062 ms | 0.67 (5/0/5) | 0.75 (5/0/5) | 628 → 638 |
| Opening the MR from the list | 2,361 ms | 2,009 ms | 0.85 (4/1/5) | 0.82 (4/1/5) | 855 → 866 |
| Changes tab | 7,391 ms | 3,998 ms | 0.35 (5/0/5) | 0.40 (5/0/5) | 178,242 → 7,869 |
| Discussion tab | 8,928 ms | 3,540 ms | 0.40 (5/0/5) | 0.44 (5/0/5) | 185,237 → 33,040 |
| Back to the Changes tab | 7,640 ms | 1,705 ms | 0.19 (5/0/5) | 0.23 (5/0/5) | 187,767 → 29,985 |
| Back to the Discussion tab | 7,269 ms | 1,306 ms | 0.19 (5/0/5) | 0.17 (5/0/5) | 188,691 → 25,689 |
| The Changes tab once more | 6,168 ms | 1,654 ms | 0.27 (5/0/5) | 0.33 (5/0/5) | 189,376 → 21,767 |
| Back to the list | 2,090 ms | 640 ms | 0.28 (5/0/5) | 0.35 (5/0/5) | 189,386 → 21,802 |
| Opening the second MR from the list | 1,492 ms | 780 ms | 0.58 (5/0/5) | 0.66 (5/0/5) | 189,656 → 22,098 |
| `switchMr` | 6,582 ms | 1,385 ms | 0.21 (5/0/5) | 0.25 (5/0/5) | 189,965 → 22,419 |
| `switchOtherMr` | 7,230 ms | 891 ms | 0.08 (5/0/5) | 0.12 (5/0/5) | 186,200 → 20,990 |
| `switchMrAgain` | 4,773 ms | 1,004 ms | 0.16 (5/0/5) | 0.23 (5/0/5) | 185,875 → 19,966 |

Scrolling, 20 steps of 900 px every 50 ms:

| Step | Frame p95, `fc48b7b` | Frame p95, `03a5d73` | Ratio | Longest frame, ratio | Dropped frames, ratio |
| --- | --- | --- | --- | --- | --- |
| The diff, down | 306 ms | 362 ms | 1.28 (1/4/5) | 0.89 (4/1/5) | 1.01 (2/3/5) |
| The discussion, up | 59.4 ms | 203 ms | 2.75 (0/5/5) | 0.99 (4/1/5) | 1.19 (0/5/5) |

After a forced garbage collection at the end, the page held 185,431 DOM nodes and 147 MB of JavaScript heap on `fc48b7b`, and 19,566 nodes and 60.5 MB on `03a5d73`. Both are lower in 5 of 5 rounds.

Two rows above split between the rounds, so the rule does not count them as a difference. They are opening the MR from the list, 0.85 (4/1/5), and frame p95 of scrolling the diff, 1.28 (1/4/5). They were not measured again with `--runs 10` against `fc48b7b`.

### Runs 2 and 3: the migration alone

Run 3 ran the steps up to `returnChanges`. In it, no step's settled time differed by the rule. In run 2, opening the second MR settled sooner, 1,148 ms → 878 ms, 0.76 (5/0/5).

The table gives the rows that differ by the rule in run 3, except LoAF blocking of scrolling the discussion, which is in the list below. LoAF blocking is the report's row for the time that long animation frames blocked the page. For comparison, the table also gives two rows that do not differ by the rule, marked "split", and the JS heap of run 2:

| Row | `b0fc5af` | `03a5d73` | Ratio, run 3 | Ratio, run 2 |
| --- | --- | --- | --- | --- |
| Discussion tab, settled (split) | 7,012 ms | 3,891 ms | 0.68 (9/1/10) | 0.87 (5/0/5) |
| Discussion tab, cond0 | 5,913 ms | 2,693 ms | 0.65 (10/0/10) | 0.80 (5/0/5) |
| Discussion tab, longest frame | 2,572 ms | 1,318 ms | 0.59 (10/0/10) | – |
| Discussion tab, LoAF blocking | 3,194 ms | 1,447 ms | 0.51 (10/0/10) | – |
| Discussion tab, `script` | 4,005 ms | 2,157 ms | 0.58 (10/0/10) | 0.63 (5/0/5) |
| Scrolling the discussion, `layout` | 167 ms | 571 ms | 3.51 (0/10/10) | 3.35 (1/4/5) |
| Scrolling the discussion, frame p95 (split) | 67.8 ms | 64.9 ms | 1.31 (3/7/10) | 2.32 (1/4/5) |
| Back to the Changes tab, `layout` | 368 ms | 587 ms | 1.28 (0/10/10) | 2.01 (0/5/5) |
| JS heap at the end (run 2) | 68.5 MB | 59 MB | – | 0.88 (5/0/5) |

The values are those of run 3, except the JS heap. For frame p95, the medians are lower on `03a5d73` but the ratio is above 1, because the ratio is the median of the per-round ratios. Run 3 used `--no-switch`, so its heap at the end is not comparable with the other runs.

In run 2, `script` was lower on `03a5d73` in 10 of the 11 click steps, with ratios from 0.39 to 0.68 (5/0/5).

### What is higher on `03a5d73`, and where it came from

These rows are higher on `03a5d73` by the rule in run 1 or run 3. "From the migration" means the row is also higher against `b0fc5af`. "Before the migration" means `b0fc5af` was already as high. Run 1 and runs 2 and 3 are not compared directly. A row is said to come before the migration when two things hold. Its ratio of `03a5d73` against `b0fc5af` is near 1 in run 2 or 3. Its ratio of `03a5d73` against `fc48b7b` is far from 1 in run 1.

- `layout` while scrolling the discussion. From the migration. In run 3, it rose from 167 ms to 571 ms, 3.51 (0/10/10). LoAF blocking rose from 1.6 ms to 46.2 ms, 2.27 (0/7/10). In run 1 it split, 3.38 (1/4/5). In run 1, frame p95 of the same scrolling rose from 59.4 ms to 203 ms, 2.75 (0/5/5). Frame p99 was 1.14 and dropped frames 1.19, both (0/5/5). Against `b0fc5af` frame p95 split, 1.31 (3/7/10). First step: trace the scrolling on `b0fc5af` and on `03a5d73` (`--trace`) and see which elements the added layouts lay out.
- `layout` of going back to the Changes tab. From the migration: 368 ms → 587 ms in run 3, 1.28 (0/10/10). In run 1 it split, 196 ms → 486 ms, 2.87 (1/4/5). First step: the same trace, of this click.
- `layout` of going back to the list. Partly from the migration. Against `fc48b7b` in run 1, it rose from 129 ms to 488 ms, 5.21 (0/5/5). Against `b0fc5af` in run 2, it rose from 282 ms to 506 ms, 1.79 (0/5/5). First step: the same trace, of this click.
- `style` of opening the second MR, 102 ms → 127 ms in run 1 (0/5/5). From the migration: 71.3 ms → 115 ms in run 2, 1.59 (0/5/5). The increase is under 50 ms and the step settled sooner, so it was not looked into.
- `layout` of opening the second MR, 56 ms → 528 ms, and of `switchOtherMr`, 12.9 ms → 424 ms, both (0/5/5) in run 1. Before the migration. Against `b0fc5af` in run 2, both split, 1.06 (2/3/5) and 1.22 (1/4/5). In run 1, against `fc48b7b`, the ratios were 9.43 and 32.97. Both steps still settled sooner, so they were not looked into here.
- `layout` of the Discussion tab, 416 ms → 516 ms in run 1 (0/5/5). Not clear whether from the migration: against `b0fc5af` it was 1.25 (0/5/5) in run 2 but split in run 3, 1.01 (4/6/10). The tab settled sooner, so it was not looked into.
- Dropped frames of `switchMr`, 61.1% → 88.2% in run 1 (0/5/5). Before the migration: against `b0fc5af` in run 2, 1.02 (2/3/5). The step settled 5 times sooner on `03a5d73`, so the dropped-frame share is taken over fewer frames. Whether this explains the rise was not checked. The row was not looked into.
- `script` while scrolling the diff, 92 ms → 656 ms in run 1 (0/5/5). Before the migration: against `b0fc5af` in run 3, 1.04 (5/5/10). A guess, not checked: the diff now renders rows as they come near the view, which `fc48b7b` did not do while scrolling. It was not looked into.

Rows higher only in run 2, in steps that run 3 left out:

- `style` of going back to the Discussion tab: 338 ms to 431 ms, 1.15 (0/5/5).
- `style` of `switchMr`: 147 ms to 226 ms, 1.29 (0/5/5).
- Dropped frames of `switchMrAgain`: 76.1% to 88.6%, 1.12 (0/5/5).

In run 1, these steps settled 4 to 6 times sooner on `03a5d73` than on `fc48b7b`. They were not measured again with more rounds, and not looked into.

What can be said:

- On this PC, on this day, `03a5d73` settled sooner than `fc48b7b` in page load and in every click step. For opening the MR from the list, only 4 rounds of 5 were sooner. At the end the page held about a tenth of the DOM nodes and less JavaScript heap.
- The migration itself made the Discussion tab show its content sooner. In most clicks, less script ran after the migration. Opening the second MR settled sooner in run 2, which was not measured again. It also lengthened the layouts that the list above marks as from the migration.
- The fall in DOM nodes, and most of the fall in settled times, came before `b0fc5af`, where two changes outside the migration landed. Against `b0fc5af`, DOM nodes at the end were the same, 1.00 (1/4/5). No settled time differed by the rule except opening the second MR, 0.76 (5/0/5). Against `fc48b7b`, every click step settled sooner, 0.08 to 0.85.

What cannot be said:

- Why less script runs after the migration. A guess, not checked: Emotion computed the styles of `sx` while rendering, and CSS Modules do not.
- Why layout is longer while scrolling the discussion. A guess, not checked: the Base UI components or the CSS Modules of the discussion's rows lay out more when rows mount. No trace was taken.
- Why the layout of the clicks after the Changes tab rose before `b0fc5af`. A guess, not checked: "Coloring the diff in a worker" above found that the page becomes idle sooner and the emoji picker then lays out its glyphs in idle callbacks.
- Whether frame p95 of scrolling the discussion is higher because of the migration. It was higher than on `fc48b7b` in run 1, but split between the rounds against `b0fc5af` in run 3.
- How these numbers compare with `s0-perf`. The PC was 25% to 59% busy then, so they are not compared.
- How the screens perform on WebView2 or with a real GitLab connection.

### Why layout rose, and the scenario fixed

Added 2026-12-12, after the runs above. The layout that rose in `scrollDiscussion`, `returnChanges` and `backToList` was not caused by the migrated screens. It was the emoji picker's glyph warm-up, described below, which ran while the page was idle and fell inside those steps. Two flaws in the scenario let it in. Both are fixed in `scripts/perf/inpage.js` and `scripts/perf/run.mjs`. [Measuring screen performance](performance.md) describes the scenario as it is now. The app is unchanged. After the fix, in runs 4 and 5 below, these three rows no longer rose. Only the layout of going back to the Discussion tab was still higher, and the warm-up is the likely cause.

What was found, on the builds of `b0fc5af` and `03a5d73` used above:

- `scrollDiscussion` did not scroll. The Discussion tab opens at its top, and the step scrolled up. In a check of one round on each build, the scrolled element was at 0 px before and after the step. So the step measured about 2 s of a page left to itself.
- In that time the emoji picker warms its glyphs. When an emoji picker first mounts with the emoji list loaded, `warmGlyphs` in `src/components/EmojiPicker.tsx` starts. The Discussion tab mounts one for reactions and in comment editors. `warmGlyphs` keeps a hidden element on the page, called the box below. In idle callbacks, it puts the next 4 emoji in it and reads its `offsetHeight`, which forces a layout. Below, a change of the box means one such put-and-read.
- Layout in the step followed the warm-up. In 3 rounds of each build, the box changed 0, 61 and 1 times during the step on `03a5d73`, with layout of 220, 1,225 and 171 ms. In the round with 61 changes, the step had 66 layouts, about 19 ms each with the CPU slowed 4×. On `b0fc5af` the box changed 21, 0 and 0 times, with layout of 477, 168 and 257 ms. With the box removed from the page before the step, layout was 164 ms on `b0fc5af` and 175 ms on `03a5d73`, the medians of 3 rounds. How much of the 19 ms is loading glyphs, and how much is the rest of the page still to be laid out, was not separated.
- In the scenario, nothing paused the warm-up. It pauses after a reader's wheel, scroll, click or key, as performance.md describes. The scroll did not move, and the clicks were `element.click()`, which sends no pointer events.
- It reached the steps more often after the migration because the page became idle sooner. The Discussion tab mounts its threads a few at a time. In one round each, 500 ms after the tab settled, 31 threads were not yet mounted on `b0fc5af` and 9 on `03a5d73`. In 7 rounds each, `scrollDiscussion` ran a median of 1.32 s of script on `b0fc5af` and 0.54 s on `03a5d73`. Whether the warm-up runs in a step depends on these timings, so the layout of the step varied from round to round.
- A run with the old scenario showed no rise from the migration when the box was removed. For this check only, the measuring script removed the box from the page as soon as `warmGlyphs` added it. It was 5 rounds of `b0fc5af` against `03a5d73`, with the PC 9–12% busy (median 11%). `scrollDiscussion` layout was 221 ms → 265 ms, which split, 1.75 (2/3/5). `returnChanges` layout fell, 289 ms → 176 ms, 0.53 (5/0/5). `backToList` layout fell, 110 ms → 91 ms, 0.89 (5/0/5).

What was changed in the scenario: `scrollDiscussion` scrolls down, each scroll follows a wheel event, and each click follows a `pointerdown` event, as performance.md describes. Without the wheel event, the Discussion tab kept moving the view back to the comment it opened at while threads mounted. It does so until the reader scrolls with a wheel, touch, pointer or key. In 6 rounds with the step scrolling down but no wheel event, the view ended between 0 px and 1,800 px, of the 18,000 px that 20 scrolls of 900 px would move.

The runs after the change used the same builds and the defaults, with Edge's web accessibility on before and after:

| Run | Rounds | PC busy |
| --- | --- | --- |
| 4 | 5 | 9–23% (median 14%) |
| 5 | 10, with `--no-switch` | 9–17% (median 10%) |

Run 5 does not measure the steps after `returnChanges`, so the last two rows below come from run 4.

| Row | `b0fc5af` | `03a5d73` | Ratio | Run |
| --- | --- | --- | --- | --- |
| Scrolling the discussion, `layout` | 182 ms | 150 ms | 0.88 (6/4/10) | 5 |
| Scrolling the discussion, frame p95 | 221 ms | 143 ms | 0.73 (8/2/10) | 5 |
| Scrolling the discussion, LoAF blocking | 1,384 ms | 134 ms | 0.11 (10/0/10) | 5 |
| Back to the Changes tab, `layout` | 449 ms | 357 ms | 0.64 (8/2/10) | 5 |
| Back to the list, `layout` | 205 ms | 138 ms | 1.03 (2/3/5) | 4 |
| Back to the Discussion tab, `layout` | 345 ms | 497 ms | 1.44 (0/5/5) | 4 |

Before the change, the layout of scrolling the discussion was 167 ms → 571 ms, 3.51 (0/10/10), in run 3. Going back to the Changes tab was 1.28 (0/10/10) in run 3, and going back to the list 1.79 (0/5/5) in run 2. None of the three rises in runs 4 and 5. In run 4, the first two split: scrolling the discussion 171 ms → 189 ms, 1.27 (1/4/5), and going back to the Changes tab 1.03 (2/3/5). Run 5 measured them again with 10 rounds, as the table gives.

Apart from the table, the rows higher by the rule in runs 4 and 5 were these. Run 4: the number of layouts and style recalculations of page load, 1.11 and 1.18 (0/4/5); the number of layouts of going back to the Discussion tab, 2.38 (0/4/5); frame p95 of the two Discussion tab clicks; frame p50 of both scrolling steps; the number of long tasks of scrolling the diff, 1.11 (0/4/5); dropped frames of the Discussion tab click, 1.10 (0/5/5); the number of frames of going back to the list, 1.25 (0/3/5); and `style` of scrolling the discussion, 1.59 (0/5/5). Run 5: frame p95 of the Discussion tab click, 2.36 (0/10/10). Performance.md reads frame times and dropped frames for the scrolling steps only. The rows of run 4 only were not measured again.

What is still open:

- Layout of going back to the Discussion tab is higher on `03a5d73` in run 4, 1.44 (0/5/5). [The emoji warm-up, measured and changed](#the-emoji-warm-up-measured-and-changed) below checks it. The step settled sooner, 5,900 ms → 1,708 ms, 0.28 (5/0/5). The click pauses the warm-up for 1 s, but the step takes 1.7 s, so the warm-up can run again in the rest of it. A reader's click leaves the same gap, so the scenario does not close it. In the run with the box removed, this layout fell, 0.38 (5/0/5). So the warm-up is the likely cause, but the box was not counted in the new scenario. Neither the app nor the scenario was changed for this row.
- Whether the warm-up delays a reader's frames was not measured. One idle callback of the warm-up can run past its deadline by one forced layout, about 19 ms with the CPU slowed 4×.

### The emoji warm-up, measured and changed

Added 2026-12-12. This section answers the first item of "What is still open" above: whether the warm-up raised the layout of going back to the Discussion tab. It also measures the change that followed. The second item, whether the warm-up delays a reader's frames, was not measured for the new warm-up either.

The change: `warmGlyphs` loads each glyph by measuring the emoji with `measureText` on an `OffscreenCanvas`, one emoji per call and as many as fit in each idle callback, on the main thread. Before, it put 4 emoji at a time into a hidden box and read its `offsetHeight`, which laid the page out. A canvas that is not in the page lays nothing on the page out, and `OffscreenCanvas` needs no element at all. The pause after a wheel, scroll, pointer or key event stays: in a one-off check with the CPU slowed 4× on the busy PC, measuring one emoji whose glyph was not yet loaded took a median of 102 ms and 168 ms on a canvas in 2 rounds, about as long as laying it out (116 ms and 130 ms). These include loading the glyph, which the 19 ms above per forced layout did not separate, and the busy PC. So one call can run past an idle callback's deadline.

A canvas loads the same glyphs that layout then uses. In that one-off check (its scripts were not kept) (headless Edge, CPU slowed 4×, a fresh context per case, 2 rounds), 72 emoji were laid out after each preparation. Measuring 72 other emoji first is the control: it shows whether the canvas warms each glyph or only the font as a whole.

| Before the layout | Layout of the 72 emoji |
| --- | --- |
| nothing | 24,139 ms, 4,511 ms |
| the old warm-up of the same 72 | 66 ms, 167 ms |
| `measureText` of the same 72 | 54 ms, 466 ms |
| `measureText` of 72 other emoji | 8,647 ms, 6,587 ms |

So the canvas warms glyph by glyph. With 2 rounds this far apart, it does not say whether the canvas warms as well as the box did.

The builds compared:

| Build | What it is |
| --- | --- |
| `e869d65` | main before the change, 0.37.0, which includes `03a5d73` above |
| `022b42b` | `e869d65` with `warmGlyphs` returning at its first line. It was not pushed; the same one-line change remakes it |
| `18f53f1` | the change |
| `b0fc5af` | before the migration, run A only, as a reference |

With the CPU slowed 4×, page load timed out on this PC, which other work kept busy. So the two runs, A and B, used `--runs 5 --cpu 1 --high-priority`, with the other options at their defaults. The PC was 18–90% busy (median 78.5%) in run A and 19–89% (median 76.5%) in run B, and the speed check flagged many steps as begun while the page ran over 1.5× slower than usual. Because of the CPU setting and the busy PC, these numbers cannot be compared with runs 4 and 5 above. Ratios are against `e869d65`.

The table gives the `layout` of the steps from scrolling the discussion to going back to the list: the three that rose before the scenario was fixed, the one still higher after it, and `changesAgain` between them.

| Step | Run | `e869d65` | `022b42b` (warm-up off) | `18f53f1` (the change) |
| --- | --- | --- | --- | --- |
| `scrollDiscussion` | A | 289 ms | 235 ms, 0.78 (3/2/5) | 200 ms, 0.71 (3/2/5) |
| `scrollDiscussion` | B | 239 ms | 255 ms, 0.96 (3/2/5) | 262 ms, 0.95 (3/2/5) |
| `returnChanges` | A | 727 ms | 284 ms, 0.78 (5/0/5) | 470 ms, 0.87 (4/1/5) |
| `returnChanges` | B | 3,421 ms | 328 ms, 0.08 (4/1/5) | 377 ms, 0.09 (5/0/5) |
| `returnDiscussion` | A | 831 ms | 163 ms, 0.26 (5/0/5) | 649 ms, 0.96 (3/2/5) |
| `returnDiscussion` | B | 841 ms | 224 ms, 0.27 (5/0/5) | 209 ms, 0.25 (3/2/5) |
| `changesAgain` | A | 370 ms | 323 ms, 0.80 (4/1/5) | 294 ms, 0.84 (4/1/5) |
| `changesAgain` | B | 827 ms | 266 ms, 0.33 (5/0/5) | 284 ms, 0.34 (5/0/5) |
| `backToList` | A | 629 ms | 235 ms, 0.29 (5/0/5) | 212 ms, 0.34 (5/0/5) |
| `backToList` | B | 1,130 ms | 217 ms, 0.19 (5/0/5) | 185 ms, 0.21 (5/0/5) |

In run A, `returnDiscussion` took 542 ms of layout on `b0fc5af`, 0.83 (4/1/5).

What can be said:

- On this busy PC, the warm-up caused the higher layout of `returnDiscussion`. With it off, that layout was lower in every pair of both runs, 0.26 and 0.27. In run A it was also below `b0fc5af`.
- With the change, layout was lower by the rule in 4 of the 10 rows, and lower in the median in 9. In run B, `18f53f1` was close to the build with the warm-up off in every row.

What cannot:

- Whether the change fixes `returnDiscussion`. It split in both runs, (3/2/5). In run A its median, 649 ms, was well above the build with the warm-up off. Performance.md says to measure a split row again with `--runs 10`; that was not done, because the PC stayed busy.
- That the difference holds on a quiet PC. In the rounds of run A where the PC was 18–21% busy, `returnDiscussion` took 42–57 ms on every build, `e869d65` included. The differences came from the busy rounds, where steps took longer. That the warm-up ran after its 1 s pause in them is likely but was not counted, and the build with the warm-up off also took 951 ms in one round at 76%. For `18f53f1`, it was 50 ms and 60 ms in the rounds at 19% and 45%, and 649–984 ms in the three at 81–87%.
- How much of the remaining layout comes from fonts. In a separate check, App Sans SC, TC and KR, the Chinese and Korean fonts, loaded within 3 s of opening the Discussion tab in 7 of 8 openings: both of `e869d65`, all 4 of `18f53f1`, and 1 of the 2 of `022b42b`. Their faces in `public/boot.css` give no `unicode-range`, so a character that the faces before them lack makes the browser load them. As this happened with the warm-up off too, it can come from the page as well as from the warm-up. Whether such a load lays the page out again was not measured.

What would settle these: `npm run perf` with the defaults (`--cpu 4`) and `--runs 10`, on a quiet PC, with `e869d65`, `022b42b` and `18f53f1`. If `returnDiscussion` of `18f53f1` is then lower than `e869d65` by the rule, the change fixes the row. If no build differs, the row rises only on a busy PC, and the quiet rounds above point that way. Whether one call of the new warm-up delays a reader's frames needs its own check, such as the long tasks of idle callbacks while the Discussion tab is open.

### The emoji warm-up, measured again

Added 2026-12-13, from runs on 2026-12-12 and 2026-12-13. This section measures the three things that the section above left open. In short:

- `returnDiscussion`: on main, turning the warm-up off makes no step differ by the rule. So the warm-up no longer raises this row, and nothing more is needed for it. It is still not settled whether `18f53f1` lowered it against `e869d65`, because by the rule the difference is still a split.
- Input: with the emoji picker open, the warm-up delayed a key press by 23 ms at most. Each of its long idle callbacks is one `measureText` call. Measuring fewer emoji per callback would not shorten them. The app was left as it is. Key presses were not measured while the MR and its Discussion tab opened, before step 3 below. The first emoji takes 80–128 ms in that time.
- The Chinese and Korean fonts: opening the Discussion tab no longer loads them. Pull request #129 made two changes that could each have done this. It gave each font a `unicode-range`, which changes no font choice. It also made closed pickers warm 8 emoji instead of about 1,600. With the warm-up on, they still load once the picker is open.

At the start of this work, other work on this PC, which could not be stopped, kept it 88–91% busy. During the runs below it was 7–36% busy. Each round took one measurement per target. Of these 64 measurements, 60 were at 20% busy or less. A quiet PC did not make the steps steady, though. Page load runs the same code in all three builds of run C below. Even so, its main thread busy ranged from 2.2 s to 21.4 s across rounds.

#### Going back to the Discussion tab

Run C compared the three builds of the section above with `--runs 10 --high-priority`. The other options were left at their defaults, so the CPU was slowed 4×. Page load did not time out this time. The build with the warm-up off is `8aed8c7`. It is `e869d65` with `warmGlyphs` returning at its first line, the same change as in `022b42b`. It was not pushed. Ratios are against `e869d65`.

The table gives the `layout` of the same five steps as the table above.

| Step | `e869d65` | `8aed8c7` (warm-up off) | `18f53f1` (the change) |
| --- | --- | --- | --- |
| `scrollDiscussion` | 128 ms | 174 ms, 1.39 (4/6/10) | 151 ms, 1.17 (4/6/10) |
| `returnChanges` | 451 ms | 177 ms, 0.39 (8/2/10) | 168 ms, 0.35 (8/2/10) |
| `returnDiscussion` | 442 ms | 140 ms, 0.35 (9/1/10) | 122 ms, 0.41 (8/2/10) |
| `changesAgain` | 582 ms | 172 ms, 0.50 (9/1/10) | 163 ms, 0.33 (8/2/10) |
| `backToList` | 142 ms | 98.5 ms, 0.61 (9/1/10) | 112 ms, 0.61 (7/3/10) |

The PC was 8–36% busy (median 13.5%). Only the last two rounds went above 20%.

These rows differed by the rule on at least one build. Every difference was lower than `e869d65`. The other cells are given for comparison.

| Step | Number | `8aed8c7` (warm-up off) | `18f53f1` (the change) |
| --- | --- | --- | --- |
| `openOtherMr` | layout | 0.23 (10/0/10) | 0.19 (9/1/10) |
| `switchOtherMr` | layout | 0.04 (10/0/10) | 0.06 (10/0/10) |
| `switchOtherMr` | main thread busy | 0.55 (10/0/10) | 1.36 (4/6/10) |
| `switchOtherMr` | main thread CPU | 0.60 (10/0/10) | 1.25 (4/6/10) |
| `switchMrAgain` | layout | 0.57 (10/0/10) | 0.63 (9/1/10) |

What can be said:

- The old warm-up raised the layout of switching MRs as well. With it off, layout was lower in every pair of `openOtherMr`, `switchOtherMr` and `switchMrAgain`. With the change, `switchOtherMr` was lower in every pair too.
- No row of any step was higher on `18f53f1` than on `e869d65` by the rule. Some were higher in the median only. Main thread busy was 1.74 (2/8/10) for page load. It was 1.14 (3/7/10) for `switchMr`, 1.36 (4/6/10) for `switchOtherMr` and 1.53 (3/7/10) for `switchMrAgain`. The higher page load cannot come from the change. `18f53f1` changes only `EmojiPicker.tsx`, and no emoji picker is mounted before an MR opens. So on this PC, a split as uneven as 2/8 can come from noise alone.

What cannot:

- Whether `18f53f1` lowered `returnDiscussion`. Its layout was lower in 8 of 10 pairs. By the rule in performance.md, that is still reported as a split. The two higher pairs were 1,831 ms in round 0, at 13% busy, and 5,867 ms in round 9, at 36%. So the higher pairs also happen on a quiet PC. Over the 8 rounds at 20% busy or less, the ratio was 0.41 (7/1/8), still a split.

`18f53f1` is no longer what main runs, though. Its closed pickers warmed every tab's emoji, about 1,600. Since pull request #129, a closed picker warms only the recent tab, 8 emoji in the fixture. So main was measured as well.

Run D compared main at `eeda10c` with `19e87f9`. `19e87f9` is `eeda10c` with the same one-line change, and it was not pushed. The options were those of run C. The PC was 9–19% busy (median 12%). No row of any step differed by the rule. For `returnDiscussion`, layout was 130 ms on main and 116 ms with the warm-up off, 1.01 (5/5/10).

#### Input while the warm-up runs

A separate script measured how long a key press waited before its first listener ran. Before the app loaded, it added a `keydown` listener on `window` in the capture phase. The listener took the time from the event's `timeStamp` to the moment it ran. It also wrapped `requestIdleCallback`, to time each callback against the `timeRemaining()` it started with. It wrapped `measureText` of `OffscreenCanvasRenderingContext2D` too, to time each call. The script was not kept. These steps, with the wrapping above, are enough to remake it:

1. It opened the fixture build of `18290fd` that `npm run perf` makes, with the default data sizes. It ran in headless Edge with the CPU slowed 4×. `18290fd` was main then, and its warm-up is the same as in `eeda10c`.
2. It opened MR 101-42 and its Discussion tab.
3. It pressed Shift every 1.1–1.6 s for 12 s. A key press pauses the warm-up for 1 s, so the gaps let it run between presses.
4. It opened the emoji picker of a comment, which makes the warm-up measure every tab's emoji. After 1 s, it pressed Shift the same way for 30 s.

There were 9 rounds with the warm-up and 5 with it off, at 7–16% busy. For the rounds with the warm-up off, the script removed `OffscreenCanvas` from the page. Without `OffscreenCanvas`, `warmGlyphs` returns at once.

- The closed pickers measured their 8 emoji before step 3, while steps 1 and 2 ran; the script did not record in which step. In the 12 s of step 3, the warm-up did not run.
- In step 4, the warm-up ran 4,681 idle callbacks. 753 of them ran past their deadline, 25 by more than 16 ms, and 7 by more than 45 ms. The 7 were in 5 of the 9 rounds. In 30 s it measured 248–1,182 of about 1,600 emoji, so it had not finished.
- In each callback that ran past its deadline, only one `measureText` call ran past it. The loop measures only while more than 4 ms remain, and it stops after the call that runs past. In the 4 rounds that logged every call over 16 ms, the slow calls in step 4 were single emoji taking 17–139 ms. So measuring fewer emoji per callback would not shorten them.
- The first emoji of all, 👍, took 80–128 ms in each of the same 4 rounds. It was measured before step 3, when no keys were pressed. Loading the emoji font for the first emoji may be the cause; this was not checked.
- In step 4, 81 key presses arrived while a warm-up callback ran. They waited a median of 4.3 ms, and at most 22.7 ms. Over all key presses in step 4 with the warm-up, the wait was a median of 2.1 ms and at most 83.9 ms. Without the warm-up, it was a median of 0.8 ms and at most 50.7 ms. The longest waits did not fall in warm-up callbacks. What made the other waits longer with the warm-up was not checked.

What cannot be said: how long a key press waits if it arrives while 👍 is measured. It would wait for the rest of that call, up to the 80–128 ms above, but no key was pressed then. Nor how a reader who types without a pause of 1 s fares, as the warm-up then stays paused. Nor can the wait be said for the first 1 s after the picker opened, when the warm-up measured 2–93 emoji. The same holds for the rest of the warm-up after the 30 s.

#### The Chinese and Korean fonts

Pull request #129 gave each App Sans face in `public/boot.css` a `unicode-range`. `python scripts/build-fonts.py --ranges` makes the ranges from the characters each committed font has. It prints the same ranges as `public/boot.css` for all four fonts. So each range lists the characters its font has, with gaps of up to 64 code points joined.

The range changes no font choice, and so no glyph shape. Of the four App Sans fonts, the one for the locale still comes first in the stack in `src/ui/tokens.css`. For Japanese, that is App Sans JP. The browser still passes over a font for a character the font lacks. The range only lets the browser pass over it without downloading the font first. A character in a joined gap still makes the browser download the font, find no glyph, and go on, as before.

No screen changes, so D5 of [the Base UI migration](base-ui-migration.md) has nothing to check.

In the input check above, App Sans SC, TC and KR loaded when the picker opened, and not before:

- With the warm-up off, they did not load in any of the 5 rounds, picker included. The picker's recent tab needs none of them.
- With the warm-up on, they loaded in all 9 rounds, 24–48 s after the page opened. The script did not record when the picker opened. But before it opened, the warm-up had measured only the closed pickers' 8 emoji. In the 4 rounds that logged every call over 16 ms, the fonts began to load 18–20 s after those 8 emoji. That gap is longer than the 12 s of step 3 between them. So the warm-up made them load as it measured the emoji of the other tabs, which include characters in their ranges.

So opening the Discussion tab no longer loads them, where it did in 7 of 8 openings above. Pull request #129 made two changes that could each explain this: the `unicode-range`, and the closed pickers warming 8 emoji instead of about 1,600. Which of them did it was not separated. With the warm-up off, they loaded in 1 of 2 openings above and in 0 of 5 here. For what the page itself loaded, this points to the `unicode-range`, but these counts are small. Whether their loading after the picker opens lays the page out again was not measured.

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
