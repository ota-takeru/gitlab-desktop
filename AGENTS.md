# GitLab Desktop development rules

## Responsibility

- The main agent owns requirements, architecture, risk decisions and final review.
- Delegate bounded implementation and local validation to `worker` (Luna Max). Escalate specific unresolved correctness issues to `sol_worker` after a focused correction attempt.
- Keep authentication, permissions, migrations and concurrency design with the main agent until the plan is clear. Tiny edits may be handled directly.

## Product scope

- A personal Windows-first GitLab API client: Tauri 2 + Rust + React + TypeScript + MUI. The UI is moving to Base UI with CSS Modules, as the [migration plan](docs/base-ui-migration.md) describes.
- Support GitLab.com and Self-Managed GitLab; current live validation targets GitLab.com because no internal instance is available. Project discovery and historical MR search are first-class requirements alongside MR review. Follow `docs/architecture.md` and `docs/ui-design.md`; distinguish plans from implemented functionality.
- MR search covers titles and descriptions. The initial usable release includes comments, line comments, replies, own-comment edits/deletion, resolve/reopen, drafts and approve/unapprove where supported. Read-only delivery is an intermediate checkpoint.
- Do not use glab for normal authentication, HTTP, login, refresh, or global configuration changes; connect directly to GitLab APIs from Rust over the internal network. The explicit user action "Connect with glab credentials" is the only exception: Rust may perform the bounded, host-matched import described in `docs/architecture.md`, then stores the verified PAT/OAuth access token in the Windows credential store and uses Rust HTTP thereafter.
- Persist fetched metadata, discussions and diffs with bounded retention by default. Prioritize responsiveness with many MRs, diff lines and discussions; measure network, cache and rendering costs separately.
- Do not embed the GitLab website. Do not describe the application as fully native rendering or automatically faster.
- The current milestone is product hardening of the implemented client, review writes and signed distribution. Use `docs/product-readiness.md` for evidence and remaining verification. Label disconnected, loading, failed, empty and successful states truthfully; never substitute fabricated GitLab data.
- Preserve local input across recovery and preserve ambiguous-write receipts across restart. Never retry writes automatically or erase receipts when merely clearing fetched cache or local draft text.

## UI consistency contract

- Centralize colors, typography and the grid in `src/tokens.ts`. Centralize spacing, radii and MUI component defaults in `src/theme.ts`, which reads the tokens from `src/tokens.ts`. After changing a token, run `npm run tokens:css`. Reuse `src/components` before inventing page-specific patterns.
- Use semantic palette values. Do not put raw colors, gradients, arbitrary fonts or decorative styles in feature files.
- Use `sx` for layout and semantic theme references, not a parallel design system. Keep one primary action per section and consistent dense desktop spacing.
- While the migration runs, Base UI sits next to MUI. New primitives, a component that wraps Base UI or sets a basic look, go in `src/ui` and are styled with CSS Modules as [UI design](docs/ui-design.md) describes. Composed patterns stay in `src/components`. D3 of the migration plan decides which is which. Only `src/ui` imports Base UI. Screens keep MUI until a step of the plan replaces it.
- `npm run migration:check` runs in the build and fails when MUI imports or `sx` props go past their maximum counts (ceilings) in the plan. Do not add either past its ceiling.
- Any new shared visual pattern must appear in the UI catalog. Review both themes, keyboard focus and 960×640 / 1280×840 layouts.
- Distinguish initial loading, background refresh, empty, error and stale data when data fetching is introduced.
- Run lint/design checks, type checking and relevant behavior tests. For visual changes, inspect the rendered page; screenshots alone do not prove behavior.
- Do not add a second component library, paid MUI X dependency or icon font without an explicit architectural reason. Base UI replaces MUI. React Aria is used only where the migration plan builds a part with React Aria.

## Boundaries and security

- Frontend calls typed wrappers in `src/lib`; GitLab HTTP and credentials belong to Rust. No credentials in localStorage, browser state persistence, logs, `.env` committed to Git, or frontend bundles.
- Keep Tauri capabilities minimal and local. Add each custom command to the application manifest and its explicit permission; never enable arbitrary shell/filesystem/HTTP capabilities as a shortcut.
- Keep CSP enabled. `style-src 'unsafe-inline'` stays in `csp` and `devCsp` (`src-tauri/tauri.conf.json`) for Mermaid, which inserts a `<style>` and style attributes while it draws a diagram. A nonce or a hash cannot cover them: Tauri adds nonces only to the styles in the built HTML, and the style changes with each diagram. Without `'unsafe-inline'`, Mermaid measures its text without the theme's font. Emotion also needed it, and was removed with MUI. TipTap and Base UI can stop needing it, but neither is set to yet: TipTap with `injectCSS: false` and its base CSS in a static file, Base UI with `disableStyleElements` on `CSPProvider`. KaTeX needs it only for `\fcolorbox` and `\pmb`. Do not write an inline `<style>` or `<script>` in `index.html`: Tauri would hash it into the CSP, and a hash turns `'unsafe-inline'` off (`npm run design:guard` rejects it). Inline styles do not justify inline scripts in production.
- Future authentication: least-privilege access, OS credential storage, validated instance origin, HTTPS verification and redacted errors. Never turn off certificate checks to fix a Self-Managed connection.
- Future caches must be separated by instance and account, have bounded retention, and clear private data on logout. No unbounded parallel requests or whole-instance polling.

## Versioning and release

- Every push to `main` that changes more than documentation (`docs/`, `*.md`) publishes a signed release. If the push leaves the version unchanged, Actions bumps the patch version, commits `Release v<version>` to `main` and publishes it; run `git pull --ff-only` before the next local commit.
- Before pushing to `main`, decide the version yourself: `npm run version:bump -- minor` for new user-visible features or changed behaviour, `major` only when the user asks, and leave fixes and small UI adjustments to the automatic patch bump. Commit the bump with the change it releases.
- Do not bump for documentation-only pushes; they are not released.

## Reproducibility

- Use npm with `package-lock.json`, commit Cargo.lock, and use the project-pinned Rust toolchain.
- Do not change the user's global Rust toolchain, install system software, publish or create remote repositories as an incidental implementation step.
- Consult README.md and docs/feasibility.md before widening scope. Record measured performance separately from targets or hypotheses.
