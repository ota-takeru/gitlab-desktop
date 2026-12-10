# Migrating from MUI to Base UI

This document is the plan for replacing MUI with Base UI and CSS Modules: what is decided, in what order the work goes, how each step is accepted, and how progress is tracked. The list of steps and their state live in `scripts/migration/base-ui-plan.json`, and `npm run migration:progress` reports them from the code. This document does not repeat the list.

## Why

The app sets its own look: a 4px grid, its own palette, and rows aligned to the pixel. MUI ships behaviour, DOM structure and a Material look together. The app uses the behaviour (focus, keyboard, positioning) and spends about 300 lines of `src/theme.ts` undoing the look and the default sizes, for example the button line height of 1.75 that makes a 32.75px button and the layered input that needs `ownerState` to size it. A component without a look, styled by the app's own CSS, removes that undoing and lets a reader find a final value in one CSS file instead of across MUI defaults, theme overrides and `sx`.

What stays hard after the migration: the 0.8px borders at 125% scaling, centring Japanese and Latin text, the grid rules, `edgeRow` and the design guard. These do not come from MUI.

The migration is carried to the end. Stage 0 can change how a part is built, not whether the migration happens.

## Size at the start

Counted by `npm run migration:progress` on `main` at `fc48b7b`, over `src/**/*.ts` and `src/**/*.tsx` including tests (see "Tracking progress" for what is counted):

| Item | Count |
|---|---|
| MUI imports | 1,026, of which 295 are icons (157 kinds) and 54 are `@mui/material/styles` |
| MUI modules from `@mui/material` | 55 |
| `sx={` | 1,309 |
| `anchorEl` / `slotProps` | 31 / 48 |
| `.Mui*` class references | 84 |
| `src/theme.ts` | 671 lines |

The plan file stores the count of every metric at the start.

## Decisions

### D1. Base UI with CSS Modules

Base UI covers the hard parts this app needs (Tooltip, Dialog, Menu, Popover, Select, Tabs, Toggle Group, and a Combobox with multiple selection for the search field with chips) and has no look to undo. CSS Modules are handled by Vite without a new dependency, produce static CSS, and remove Emotion's runtime style generation.

Not chosen:
- Mantine: static CSS, but it has its own defaults, so the undoing stays.
- React Aria Components: a good second choice, and the fallback for a part Base UI cannot build (see stage 0). Base UI covers the same parts and is where MUI concentrates its own base work.
- Staying on MUI: recommended earlier as the cheaper path. The owner decided to migrate so that the look is written once, in the app's CSS.

### D2. The target API comes from the app, not from MUI

Before converting anything, the components the app needs are defined from how the app uses them. MUI's API is not copied.

- No generic box. `Box` and `Stack` become plain elements with CSS Modules, and rows use the existing `Row` and `Bar`.
- Text is named by role (for example the metadata of a row, a section heading), not by Material's type scale (`caption`, `body2`, `h2`, `overline`).
- Overlays follow Base UI's trigger and popup composition. The `anchorEl` state held by the caller is not kept.
- Fields follow Base UI's Field, Label and Input composition. The all-in-one `TextField` with `slotProps` and `helperText` is not kept.
- Buttons are named by role in this app (primary action, quiet action), not by `contained` and `outlined`.
- No component in `src/ui` declares an `sx`, `slots`, `slotProps`, `anchorEl` or `component` prop. `npm run migration:check` rejects such optional props in `src/ui`; review covers the rest.

Not chosen: a wrapper that accepts MUI's props and only redirects the imports. It is the easiest to automate, but the finished code would be a copy of MUI built on Base UI, with MUI's names and structure and its undone defaults reproduced in CSS.

### D3. Where components live

- `src/ui` holds the primitives: every component that wraps Base UI, the text components, and the CSS Modules for the style helpers. Only `src/ui` imports `@base-ui-components/*` (or whatever the package is called at stage 1).
- `src/components` keeps the app's composite patterns (`Row`, `Bar`, `ListRow`, `PillSelect`, `StatusPill`, `Pane`, `EmptyState` and so on). They are rebuilt on `src/ui` and stay where they are.

The line is "does it wrap a library or define a primitive look". Keeping primitives in their own folder lets a path rule say which code may touch Base UI: stage 1 adds an ESLint rule that rejects imports of Base UI outside `src/ui`. Not chosen: putting the primitives into `src/components`, which would need a list of files instead of one folder for that rule.

### D4. Two steps per interactive component

For each interactive component:
1. **Call sites.** The target component is written in `src/ui` with its final API, and inside it uses MUI for now. A codemod under `scripts/migration/codemods/` rewrites the call sites from MUI to that API; what the codemod cannot rewrite is listed and rewritten by hand. The step also adds the component's states to the UI catalog, and rewrites tests that select MUI's DOM or classes so that they find elements by role, label or text. The screens should not change.
2. **Internals.** The inside of the `src/ui` component moves from MUI to Base UI and CSS Modules. Call sites do not change. Tests change only where Base UI's roles or structure differ, and each such change says what it checks now.

The temporary use of MUI inside `src/ui` exists only to separate "the API changed" from "the look changed". A simple component may take both steps in one commit when the screens show no difference after the first.

`CardActionArea` is an interactive component too, in the actions group. Layout and text (`Box`, `Stack`, `Typography`, `Paper`, `Divider`, `Card`, `CardContent`, `Avatar`, `Collapse`, `Fade`) and `sx` have no adapter: they are converted directly, one directory at a time. The style helpers that return `sx` objects (`hairline()`, `frame()`, `panelFrame()`, `edgeRow`, `firstLine()`, `markdownBodySx`, `paneSx`) and the functions that read the MUI theme get CSS Modules equivalents in stage 1, so that stage 3 has something to convert to. `useMediaQuery` is replaced by a `matchMedia` hook in `src/ui` in stage 1. The old helpers go in stage 4.

Not chosen: converting everything at once, which leaves nothing to compare against; and swapping internals under MUI-shaped props, which D2 rules out.

### D5. Two kinds of acceptance

- **Values the app's rules define** stay exact: control heights (32px, 28px dense, 24px dense buttons), the 4px grid, icon sizes, row heights, text centring, both themes, focus visibility. The rules in `tests/visual/grid.visual.ts`, `text-centre.visual.ts` and `a11y.visual.ts` do not change. Where a check finds elements through MUI classes (for example `src/lib/gridAudit.ts` skips `.MuiInputBase-root`), stage 1 moves it to a marker of the app's own first, without changing what it checks.
- **Details that only came from MUI** may change: inner padding that the rules do not fix, DOM nesting, how the focus ring is drawn. Screenshot differences of this kind are reviewed by eye and the baselines rebuilt (see "How a step is done"). The commit names the step and says why the difference is acceptable.

A call-site step (D4 step 1) must not change an existing screenshot. A difference there is a bug in the codemod or the adapter. The only new images are those of the catalog sections the step adds, which the owner looks at and commits with `npm run ui:rebaseline`.

The screenshots do not show every call site. So a call-site step is accepted on three things together: the screenshots, the unit tests, and a review of the codemod's list of rewritten and hand-rewritten places.

The authoritative screenshot comparison is the Windows job of `.github/workflows/ui-preview.yml` on the pull request: `ci.yml`, which releases run, has no Playwright checks, and a local `npm run ui:check` renders fonts differently from CI. A migration pull request is not merged until that job passes.

### D6. Tokens as CSS custom properties from one source

Colors, typography and the grid stay defined once. A script generates CSS custom properties from that definition, with light and dark selected by an attribute on the root element. While MUI is still in use, the MUI theme reads the same definition, so both sides show the same values.

### D7. Icons keep the same glyphs

`@mui/icons-material` depends on `@mui/material`, so it goes too. Stage 0 looks for a package with the same Material Icons glyphs as SVG React components and no MUI dependency, and stage 1 rewrites the imports with a codemod. If no package fits, a script generates the 157 components from the Material Icons SVG sources (Apache 2.0) into `src/ui/icons`. If a candidate's glyphs differ, the difference is reviewed as in D5 before choosing it.

### D8. MUI cannot grow during the migration

`npm run migration:check` fails when a counted MUI use goes above its ceiling in the plan file, or when a `@mui` or `@emotion` module that is not in the plan appears. It runs in `npm run build`, so CI and every branch see it. A branch that has to add MUI raises the ceiling in the plan file, and the raise shows in its diff.

After a step lowers a count, `npm run migration:progress -- --ratchet` lowers the ceilings to the new counts. A forgotten ratchet would leave room to add MUI back, so the gates of a step run `npm run migration:check -- --strict`, which also fails on a count below its ceiling. CI runs the check without `--strict`, because two merged branches can leave a count below a ceiling that neither of them saw, and that must not stop a release. Ceilings are kept one line per module or pattern. Two branches that lower the same line conflict in the plan file; resolve it by taking either value and running `--ratchet` again after the merge. Since counts only go down, a merged branch cannot exceed a ceiling the other branch lowered unless it added MUI.

### D9. Branches, releases and approvals

- Each wave or directory is a branch from `main` in its own worktree and one pull request, so other branches can merge in between.
- Every merge to `main` that changes more than documentation publishes a signed release (AGENTS.md). Intermediate states of the migration are released this way: each pull request is accepted only when its screens are acceptable as they are. The version follows AGENTS.md: the automatic patch bump for each wave, and `minor` when stage 4 finishes (the last step, `s4-release`).
- An agent may do everything up to a local commit: codemods, hand rewrites, the gates, the plan file. Pushing, `npm run ui:rebaseline` (it starts a GitHub workflow and commits images), looking at changed screenshots, and merging wait for the owner.
- `npm run pr:land` is not used for a migration pull request when screenshots differ, because it rebuilds and merges images no one has seen. Run `npm run ui:rebaseline`, look at the images, then merge.
- While the migration runs, AGENTS.md allows Base UI next to MUI (the "second component library" rule) and says that new UI code uses `src/ui`, and `docs/ui-design.md` gains a section on writing CSS Modules: where values live, how tokens are used, and that both ways exist until stage 4. Stage 4 removes the MUI wording.

## Stages

Each stage is a group of steps in the plan file. A step lists the steps it waits for, a measured target (counts that must reach a value), the evidence to record, or both. A step of stage 2 or 3 has both: its counts show the conversion, and its evidence records the acceptance of D5. The steps whose acceptance includes looking at screenshots (every step of stages 2 and 3), and `s0-confirm` and `s4-release`, are the owner's to mark done.

| Stage | What it does | Finished when |
|---|---|---|
| 0. Prepare | Record `npm run perf` at the start; classify `sx` (static, token-only, dynamic); define the target API (D2) and check Base UI's built-in texts for the 10 locales; prototype the search field with the Base UI Combobox; find the icon package (D7); list the libraries other than MUI that need inline styles (Mermaid, KaTeX, TipTap and others); the owner confirms the approach | Every item is recorded. For a part the prototype shows Base UI cannot build, the fallback is chosen (Base UI parts composed by the app, or React Aria for that part) |
| 1. Foundation | AGENTS.md and `docs/ui-design.md` for the migration (D9); `src/ui`, CSS Modules conventions and the design guard for CSS; the token CSS (D6); CSS Modules equivalents of the style helpers and a `matchMedia` hook (D4); checks and tests moved off MUI classes (D5); global styles in place of `CssBaseline`; the icon swap (D7) | No icon import from MUI, no `CssBaseline` and no `useMediaQuery` is left, and `src/ui` builds with the guard |
| 2. Interactive components | D4 for each group: actions, feedback, overlays, lists, navigation, inputs | No `@mui/material` import of these components is left anywhere |
| 3. Layout, text and `sx` | Direct conversion per directory, including `src/pages/UiCatalogPage.tsx` | No MUI import, `sx`, `slotProps` or `.Mui*` class is left in the directory |
| 4. Removal | See below | No MUI dependency is left and the documents describe the new stack |

Stages 2 and 3 may overlap: a directory in stage 3 can start once the interactive components it uses have finished their call-site step.

Stage 4 removes everything a search for `@mui`, `@emotion` and `Mui` finds:
- the MUI theme in `src/theme.ts` and `src/theme.test.ts`, the old style helpers, and the files outside the stage 3 directories: `src/App.tsx` (its `sx` and the MUI locale texts), `src/main.tsx` (the `ThemeProvider`) and `src/App.test.tsx`
- the `mui` chunk in `vite.config.ts`
- the MUI rules in `scripts/design-guard.mjs` (such as the `MuiButton-size` rule and the handling of `theme.ts`)
- the `@mui/*` and `@emotion/*` dependencies
- `style-src 'unsafe-inline'` in the CSP of `src-tauri/tauri.conf.json`, if stage 0 found no other library that needs it and React's `style` attributes work without it; otherwise it stays, with the reason in AGENTS.md
- the MUI wording in AGENTS.md (including "Emotion currently requires inline styles"), `docs/` and README
- MUI's names in the render audit's list of library components, if the render audit has landed on `main`
- a `npm run perf` comparison with the result recorded in stage 0

## How a step is done

1. `npm run migration:progress -- --next` lists the steps whose prerequisites are done.
2. Take one step. If `scripts/migration/codemods/<step id>.mjs` exists, `--next` shows it: run it, then rewrite what it listed. A codemod for a step is named after the step.
3. Run the gates locally: `npm run design:guard`, `npm run lint`, `npm run test`, `npm run build` and `npm run ui:check`.
4. For a measured step, `npm run migration:progress` shows it done once its counts reach the targets. For an evidence step, write the evidence (what was decided or checked, and where the record is) into its `done` field. A step marked `(owner)` is marked done only by the owner: an agent still does its work and runs the gates, then leaves `done` empty and hands over. For `s0-confirm` and `s4-release`, the work itself is the owner's.
5. Run `npm run migration:progress -- --ratchet`, then `npm run migration:check -- --strict`, and commit the code and the plan file together.
6. The owner pushes, opens the pull request, waits for the `ui-preview` job, and where D5 allows a screenshot difference runs `npm run ui:rebaseline`, looks at the images, writes the evidence into the step's `done` field on the same branch, pushes it, and merges. The evidence is written before the merge, so recording it needs no commit to `main` of its own, and no release of its own.

Steps 1 to 5 are what an agent runs on its own; step 6 waits for the owner (D9).

## Tracking progress

`scripts/migration/base-ui-progress.mjs` reads `scripts/migration/base-ui-plan.json` and scans `src/**/*.ts` and `src/**/*.tsx`, tests included, except `.d.ts` files.

What it counts:
- `import:<module>`: statements that name that module, in every form TypeScript's own scanner reports: `import`, `import type`, `export … from`, a bare `import '…'`, a dynamic `import('…')` and module augmentation (`declare module '…'`). Module names inside strings, such as fixture text, are not counted. A name ending in `/` counts every module under it, for example `import:@mui/icons-material/`. `vi.mock('…')` is not counted; it fails on its own once the package is removed.
- `pattern:<name>`: matches of a regular expression named in the plan file, such as `sx` or `anchorEl`.
- `dep:<package>`: 1 when `package.json` lists the package, otherwise 0.

A count can be limited to a path: `pattern:sx@src/pages` counts only under `src/pages`, and `import:@mui/material/Tooltip@!src/ui` counts outside `src/ui`.

What it reports:
- With no option: each stage and step with its state (done, in progress, can start, waiting) and, for a step that is not done, the counts from the start to the target.
- `--next`: the steps that can start now, with what an evidence step must record.
- `--check`: fails on a count above its ceiling, a `@mui` or `@emotion` module missing from the plan, an evidence-only step marked done before its prerequisites, or a broken plan file (duplicate ids, unknown prerequisites, cycles, undefined patterns, `done` or `owner` on a step that asks for no evidence). With `--strict` it also fails on a count below its ceiling.
- `--ratchet`: lowers each ceiling to its current count. It never raises one.
- `--baseline`: records the count at the start for metrics that have none, such as those of a step added later. It never overwrites one.
- `--json`: the same report as JSON, for an agent.

A step is done when its counts reach the targets and, if it asks for evidence, its `done` field holds the evidence. Counts cannot be marked done by hand. A step with `"owner": true` is the owner's to mark done; the report shows it with `(owner)`, and `--next` says that an agent does the work and leaves `done` to the owner.

The plan file was written once at the start, with the ceilings and the baseline of every metric counted on `fc48b7b`. From then on it is edited by hand (new steps, a raised ceiling with its reason in the commit) and by `--ratchet` and `--baseline`. `npm run migration:progress` and `npm run migration:check` are listed in the README's table of commands.

## Not yet verified

- How much of `sx` a codemod can convert. Stage 0 measures it, and the size of stage 3 depends on it.
- Whether the Base UI Combobox reproduces the search field with chips and its keyboard behaviour. Stage 0 prototypes it before anything else is converted.
- Whether a package with the same Material Icons glyphs and no MUI dependency exists. Stage 0 looks; D7 has the fallback.
- Whether React `style` attributes and the other libraries need `style-src 'unsafe-inline'` under this CSP. Stages 0 and 4 measure it.
- How the 10 locales are served by Base UI's built-in texts, if it has any. Stage 0 checks it with the API list.
