# GitLab Desktop development rules

## Responsibility

- The main agent owns requirements, architecture, risk decisions and final review.
- Delegate bounded implementation and local validation to `worker` (Luna Max). Escalate specific unresolved correctness issues to `sol_worker` after a focused correction attempt.
- Keep authentication, permissions, migrations and concurrency design with the main agent until the plan is clear. Tiny edits may be handled directly.

## Product scope

- A personal Windows-first GitLab API client: Tauri 2 + Rust + React + TypeScript + Base UI. The UI moved from MUI to Base UI with CSS Modules, as the [migration plan](docs/base-ui-migration.md) describes.
- Support GitLab.com and Self-Managed GitLab; current live validation targets GitLab.com because no internal instance is available. Project discovery and historical MR search are first-class requirements alongside MR review. Follow `docs/architecture.md` and `docs/ui-design.md`; distinguish plans from implemented functionality.
- MR search covers titles and descriptions. The initial usable release includes comments, line comments, replies, own-comment edits/deletion, resolve/reopen, drafts and approve/unapprove where supported. Read-only delivery is an intermediate checkpoint.
- Do not use glab for normal authentication, HTTP, login, refresh, or global configuration changes; connect directly to GitLab APIs from Rust over the internal network. The explicit user action "Connect with glab credentials" is the only exception: Rust may perform the bounded, host-matched import described in `docs/architecture.md`, then stores the verified PAT/OAuth access token in the Windows credential store and uses Rust HTTP thereafter.
- Persist fetched metadata, discussions and diffs with bounded retention by default. Prioritize responsiveness with many MRs, diff lines and discussions; measure network, cache and rendering costs separately.
- Do not embed the GitLab website. Do not describe the application as fully native rendering or automatically faster.
- The current milestone is product hardening of the implemented client, review writes and signed distribution. Use `docs/product-readiness.md` for evidence and remaining verification. Label disconnected, loading, failed, empty and successful states truthfully; never substitute fabricated GitLab data.
- Preserve local input across recovery and preserve ambiguous-write receipts across restart. Never retry writes automatically or erase receipts when merely clearing fetched cache or local draft text.

## UI consistency contract

- Check the stage status in [UI foundation](docs/ui-foundation.md#order-of-work) before using a planned API. Screen behaviour belongs in [UI design](docs/ui-design.md), implementation limits in [Performance](docs/performance.md#ui-implementation-limits) and measurements in [Validation](docs/validation.md).
- Route navigation and focus through src/app/router and keep screens in ScreenStack. Only src/app/screens.tsx imports features from the app layer. Use src/app/preferences for persisted display choices and src/app/commands for shortcuts and dismissal. Leave composition keys to the IME.
- Use AppFrame, Screen and TopBar from src/app/shell. Keep headers outside the scrolling body. Each tab has its own Scroll from src/ui/Scroll. Read its element through a ref or useScrollElement. Use the shell’s useMaximize for diffs.
- Use `scrollController(host)` from `src/ui/scrollController.ts` for item jumps and saved positions. Give windowed rows stable logical IDs and use `src/components/WindowedList.tsx`. A split row can have IDs for both sides. Read shared diff choices from `DiffSession` and use `CodeGrid` for code rows.
- Use Row, Bar and Media from src/ui/Row, and Stack, Surface and Divider from src/ui/Surface. Keep CSS borders and low-level line helpers in src/ui. Use token values for motion, stacking and radii. Verify the behaviour protected by a local handler before replacing it.

- Centralize colors, typography and the grid in `src/tokens.ts`. The CSS Modules of `src/ui` read the tokens from `src/ui/tokens.css`, and set spacing and radii on the 4px grid, which `npm run design:guard` checks. After changing a token, run `npm run tokens:css`. Reuse `src/components` before inventing page-specific patterns.
- Use semantic palette values. Do not put raw colors, gradients, arbitrary fonts or decorative styles in feature files.
- A caller's `className` sets layout only, as the [target API](docs/base-ui-target-api.md) allows. Keep one primary action per section and consistent dense desktop spacing.
- Primitives, a component that wraps Base UI or sets a basic look, go in `src/ui` and are styled with CSS Modules as [UI design](docs/ui-design.md) describes. Composed patterns stay in `src/components`. D3 of the migration plan decides which is which. Only `src/ui` imports Base UI.
- `npm run migration:check` runs in the build and fails when MUI imports or `sx` props go past their maximum counts (ceilings) in the plan. The ceilings are 0 now, so do not add either.
- Any new shared visual pattern must appear in the UI catalog. Review both themes, keyboard focus and 960×640 / 1280×840 layouts.
- Distinguish initial loading, background refresh, empty, error and stale data when data fetching is introduced.
- Run lint/design checks, type checking and relevant behavior tests. For visual changes, inspect the rendered page; screenshots alone do not prove behavior.
- Do not add a second component library or icon font without an explicit architectural reason. Base UI replaced MUI. React Aria is used only where the migration plan builds a part with React Aria.

## Boundaries and security

- Frontend calls typed wrappers in `src/lib`; GitLab HTTP and credentials belong to Rust. No credentials in localStorage, browser state persistence, logs, `.env` committed to Git, or frontend bundles.
- Keep Tauri capabilities minimal and local. Add each custom command to the application manifest and its explicit permission; never enable arbitrary shell/filesystem/HTTP capabilities as a shortcut.
- Keep CSP enabled. `style-src 'unsafe-inline'` stays in `csp` and `devCsp` (`src-tauri/tauri.conf.json`) for Mermaid, which inserts a `<style>` and style attributes while it draws a diagram. A nonce or a hash cannot cover them: Tauri adds nonces only to the styles in the built HTML, and the style changes with each diagram. Without `'unsafe-inline'`, Mermaid measures its text without the theme's font. KaTeX needs `'unsafe-inline'` only for `\fcolorbox` and `\pmb`. Inline styles do not justify inline scripts in production.
- A new TipTap editor takes `injectCSS: false` in its editor options, and a new React root that renders Base UI goes inside `NoStyleElements` (`src/ui`). Otherwise they insert `<style>` elements, and `'unsafe-inline'` could not be dropped even if Mermaid stopped needing it. The current ones already do this: the TipTap editors (`MarkdownEditor` and the converter in `src/lib/richMarkdown.ts`) take `injectCSS: false`, with TipTap's base CSS in `src/components/proseMirror.css`, and `NoStyleElements` around the app in `src/main.tsx` sets `disableStyleElements` on `CSPProvider`, with Base UI's one rule (`.base-ui-disable-scrollbar`) in `src/ui/global.css`.
- Do not write an inline `<style>` or `<script>` in `index.html`: Tauri would hash it into the CSP, and a hash turns `'unsafe-inline'` off (`npm run design:guard` rejects it).
- Future authentication: least-privilege access, OS credential storage, validated instance origin, HTTPS verification and redacted errors. Never turn off certificate checks to fix a Self-Managed connection.
- Future caches must be separated by instance and account, have bounded retention, and clear private data on logout. No unbounded parallel requests or whole-instance polling.

## Before pushing

CI runs every check again, but a failure there shows up much later. Run the ones the change needs:

1. Always: `npm run test:changed`. It runs ESLint on the files the branch changed and the frontend tests related to them. For a change in `scripts/`, add `npm run test:release`. For a change in Rust, add `npm run native:check`.
2. After a visual change: `npm run ui:check`. The screens you meant to change fail against the committed baselines. Fix every other failure.
3. When only the intended screenshots differ: push the branch, then `npm run ui:rebaseline` rebuilds the committed baselines on CI. `npm run pr:land` does this by itself. The order of steps is in [README](README.md#after-a-visual-change).
4. When `src/features/renderBudget.test.tsx` fails: find the new renders first. Record new numbers with `RENDER_BUDGET_UPDATE` only when the change needs those renders ([Performance](docs/performance.md#recording-the-numbers)).

`npm test` runs the whole suite with two workers, because other sessions often run tests on the same PC. With nothing else running, six are faster: `$env:VITEST_MAX_WORKERS=6; npm test; Remove-Item Env:VITEST_MAX_WORKERS`.

## Versioning and release

- A push to `main` publishes a signed release once the checks pass. The pushed commit is compared with the last `v*` tag, so changes of earlier pushes that were not released count too. A changed version is released unless its tag already exists. With the version unchanged, the push is not released if every file changed since that tag is outside the app: documentation (`docs/`, `*.md`), tests and their baselines, test and lint settings, `.github/` and a few local scripts (the full list is in docs/distribution.md, "Release steps"). Dependencies and build settings are part of the app. Otherwise Actions bumps the patch version, commits `Release v<version>` to `main` and publishes it; run `git pull --ff-only` before the next local commit.
- Before pushing to `main`, decide the version yourself: `npm run version:bump -- minor` for new user-visible features or changed behaviour, `major` only when the user asks, and leave fixes and small UI adjustments to the automatic patch bump. Commit the bump with the change it releases. Before pushing a raised version, check that its tag does not exist yet: with an existing tag, nothing is published and the run does not fail (docs/distribution.md, "Release steps").
- If every file changed since the last `v*` tag is outside the app, do not bump: a bumped version is released even then.
- Write the subject of every commit that changes the app, those inside a pull request included, as a user-facing description of the change: each becomes a line of the release notes (docs/distribution.md, "Release steps").

## Reproducibility

- Use npm with `package-lock.json`, commit Cargo.lock, and use the project-pinned Rust toolchain.
- Do not change the user's global Rust toolchain, install system software, publish or create remote repositories as an incidental implementation step.
- Consult README.md and docs/feasibility.md before widening scope. Record measured performance separately from targets or hypotheses.
