# Migrating from MUI to Base UI

This document is the plan for replacing MUI with Base UI and CSS Modules: what is decided, in what order the work goes, how each step is accepted, and how progress is tracked. The list of steps and their state live in `scripts/migration/base-ui-plan.json`. `npm run migration:progress` reports their state by counting the code. This document does not repeat the list.

## Why

The app sets its own look: a 4px grid, its own palette, and rows aligned to the pixel. MUI ships behaviour, DOM structure and a Material look together. The app used the behaviour (focus, keyboard, positioning). It spent about 300 lines of `src/theme.ts` undoing the look and the default sizes. For example, the button line height of 1.75 made a 32.75px button. The layered input needed `ownerState` to size it. With components that have no look and are styled by the app's own CSS, nothing has to be undone. A reader then finds a final value in one CSS file instead of across MUI defaults, theme overrides and `sx`.

Some things do not come from MUI, so they stay hard after the migration: the 0.8px borders at 125% scaling, centring Japanese and Latin text, the grid rules, `edgeRow` and the design guard.

The migration is carried to the end. Stage 0 can change how a part is built, not whether the migration happens. Not chosen: stopping at stage 0 when Base UI cannot build a part. `s0-confirm` (g) decides how such a part is built instead.

## Size at the start

On `main` at `fc48b7b`, the code had 1,308 `sx` props (counted by `node scripts/migration/sx-classify.mjs`). It imported MUI icons 295 times, naming 156 different icons. `src/theme.ts` had 671 lines.

## Decisions

### D1. Base UI with CSS Modules

Base UI covers the hard parts this app needs (Tooltip, Dialog, Menu, Popover, Select, Tabs, Toggle Group) and has no look to undo. The search field with chips is the exception: the Base UI Combobox does not reproduce it, and `s0-confirm` (b) decides how it is built. Vite handles CSS Modules without a new dependency. CSS Modules produce static CSS, so Emotion's runtime style generation goes away.

Not chosen:
- Mantine: static CSS, but it has its own defaults, so the undoing stays.
- React Aria Components: a good second choice, and the fallback for a part Base UI cannot build (`s0-confirm` (g)). Base UI covers the same parts. MUI also puts its own base work into Base UI.
- Staying on MUI: recommended earlier as the cheaper path. The owner decided to migrate so that the look is written once, in the app's CSS.

### D2. The target API comes from the app, not from MUI

Before anything is converted, the components the app needs are defined from how the app uses them. MUI's API is not copied. Stage 0 defined them (`s0-api`).

- No generic box. `Box` and `Stack` become plain elements with CSS Modules, and rows use the existing `Row` and `Bar`.
- Text is named by role (for example the metadata of a row, a section heading), not by Material's type scale (`caption`, `body2`, `h2`, `overline`).
- Overlays follow Base UI's trigger and popup composition. The `anchorEl` state held by the caller is not kept.
- Fields follow Base UI's Field, Label and Input composition. The all-in-one `TextField` with `slotProps` and `helperText` is not kept.
- Buttons are named by role in this app (primary action, quiet action), not by `contained` and `outlined`.
- No component in `src/ui` declares an `sx`, `slots`, `slotProps`, `anchorEl` or `component` prop. `npm run migration:check` rejects these props in `src/ui` when they are optional. The agent finds the others by reading the step's diff before the merge.

Not chosen: a wrapper that accepts MUI's props and only redirects the imports. Such a wrapper is the easiest to automate. But the finished code would be a copy of MUI built on Base UI. MUI's names and structure would stay. The MUI defaults that `src/theme.ts` now undoes would be reproduced in CSS.

### D3. Where components live

- `src/ui` holds the primitives: every component that wraps Base UI, the text components, and the CSS Modules for the style helpers. Only `src/ui` imports Base UI. The package is `@base-ui/react`, pinned to 1.9.0 in `package.json`. Each part is imported from `@base-ui/react/<part>`, for example `@base-ui/react/popover`.
- `src/components` keeps the app's composite patterns (`Row`, `Bar`, `ListRow`, `Pane`, `EmptyState` and so on). They are rebuilt on `src/ui` and stay where they are.

A component goes in `src/ui` if it wraps a library or defines a primitive look. With the primitives in their own folder, one path rule can say which code may touch Base UI. Stage 1 adds an ESLint rule that rejects imports of Base UI outside `src/ui`. Not chosen: putting the primitives into `src/components`, which would need a list of files instead of one folder for that rule.

### D4. Two steps per interactive component

For each interactive component:
1. **Call sites.** The target component is written in `src/ui` with its final API. For now, it uses MUI inside. A codemod under `scripts/migration/codemods/` rewrites the call sites from MUI to that API. What the codemod cannot rewrite is listed and rewritten by hand. The step also adds the component's states to the UI catalog. It rewrites tests that select MUI's DOM or classes so that they find elements by role, label or text. The screens should not change.
2. **Internals.** The inside of the `src/ui` component moves from MUI to Base UI and CSS Modules. Call sites do not change. Tests change only where Base UI's roles or structure differ. Each such change states what the test now checks.

`src/ui` uses MUI for a while only so that "the API changed" and "the look changed" land in separate steps.

`CardActionArea` is an interactive component too, in the actions group.

Layout components, text components and `sx` get no call-site step. Stage 3 converts them directly, one directory at a time. The layout and text components are `Box`, `Stack`, `Typography`, `Paper`, `Divider`, `Card`, `CardContent`, `Avatar`, `Collapse` and `Fade`.

Some files that import MUI are outside the stage 3 directories: `src/theme.ts`, `src/App.tsx`, `src/main.tsx` and their tests. `s4-theme` removes MUI from them.

Stage 3 needs something to convert to. So stage 1 first writes CSS Modules equivalents of two kinds of code: the style helpers that return `sx` objects, and the functions that read the MUI theme.

Not chosen:
- Converting everything at once. It leaves nothing to compare against.
- Swapping internals under MUI-shaped props. D2 rules it out.

### D5. Two kinds of acceptance

- **Values the app's rules define** stay exact: control heights (32px, 28px dense, 24px dense buttons), the 4px grid, icon sizes, row heights, text centring, both themes, focus visibility. The rules in `tests/visual/grid.visual.ts`, `text-centre.visual.ts` and `a11y.visual.ts` do not change.

  Some checks find elements through MUI classes. For example, `src/lib/gridAudit.ts` skips `.MuiInputBase-root`. Stage 1 first moves such a check to a marker of the app's own, such as the data attribute `data-field`. What the check checks does not change.

  The design guard's rules for these values are written for `sx` now. `s1-ui-setup` in stage 1 adds CSS rules that replace them. `s4-build` in stage 4 removes the `sx`-based rules.
- **Details that only came from MUI** may change: inner padding that the rules do not fix, DOM nesting, how the focus ring is drawn. Step 6 of "How a step is done" checks each screenshot difference against these two kinds.

A call-site step (D4 step 1) must not change an existing screenshot. A difference there is a bug in the codemod or the target component. The only new images are those of the catalog sections that the step adds.

The screenshots do not show every call site. So a call-site step is accepted on three things together: the screenshots, the unit tests, and the agent's reading of the codemod's list of rewritten and hand-rewritten places.

The authoritative screenshot comparison is the job "Screenshot comparison" of `.github/workflows/ui-preview.yml`, run on Windows for the pull request. The job "Accessibility and layout checks" of the same workflow runs axe and checks the 4px grid, text centring and scrolling. `ci.yml` runs for the pull request and for a release, and has no Playwright checks. A local `npm run ui:check` renders fonts differently from CI.

### D6. Tokens as CSS custom properties from one source

Colors, typography and the grid stay defined once. The tokens move from `src/theme.ts` to a module that both the MUI theme and the CSS generator read. Stage 1 names the module. A script generates CSS custom properties from the module. An attribute on the root element selects light or dark. While MUI is still in use, the MUI theme reads the same module, so both sides show the same values. In stage 1, `s1-tokens` rewrites the contrast test of `src/theme.test.ts` to test the tokens.

### D7. Icons keep the same glyphs

`@mui/icons-material` depends on `@mui/material`, so `@mui/icons-material` is removed too. A script generates the 156 icons as React components from `@material-design-icons/svg` 0.14.15 into `src/ui/icons`, keeping the MUI names (`s0-confirm` (c)). The stage 1 codemod then changes only the import paths.

### D8. MUI cannot grow during the migration

The plan file keeps two numbers for each counted MUI use: a ceiling and the baseline. A ceiling is the most the code may contain. Ceilings are kept in `ceilings`, one line per module or pattern. The plan file's `baseline` keeps the count at the start.

A key names what is counted, and `@<path>` limits the count to a path. "Tracking progress" lists the keys. A ceiling line has no path limit, with one exception: `pattern:muiShapedProp@src/ui`, which counts the props that D2 forbids in `src/ui`. The `metrics` of a step, by contrast, can be limited to a path.

To ratchet is to lower the ceilings to the current counts, so that a lowered count cannot rise again. A ratchet changes only the ceilings, not `baseline` or the targets of a step.

`npm run migration:check` fails when a counted MUI use goes above its ceiling, or when a `@mui` or `@emotion` module that is not in the plan appears. It runs in `npm run build`, so CI and every branch see it. A branch that has to add MUI raises the ceiling in the plan file (see "Tracking progress"), and the raise shows in its diff.

Without a ratchet after each step, MUI could be added back up to the old ceiling. So step 5 of "How a step is done" ratchets and then runs the check with `--strict`, which also fails when a count is below its ceiling.

CI runs the check without `--strict`. Branches of other work, outside the migration, merge between the migration steps. After such a merge, a count can be lower than either branch counted, and so below its ceiling. A release must not stop for that. When such a branch changed the same line of the plan file, take either value and run `--ratchet` again after the merge. Counts go down unless MUI is added. So such a branch exceeds a ceiling that the migration lowered only if it added MUI.

### D9. Branches and releases

- The work goes in short branches from `main`, each in its own worktree and one pull request, so other work outside the migration can merge in between. What one branch holds in each stage is in "How a step is done". In stage 2 the call-site step and the internals step of a group go in separate pull requests, because the CI of the call-site pull request is what shows that no existing screen changed (D5).
- When a merge to `main` changes files that go into the installer, it publishes a signed release (`scripts/release-main.mjs`). A pull request that changes only tests or screenshot baselines is not released. Intermediate states of the migration are released this way: each pull request is accepted only when its screens are acceptable as they are.
- The version follows AGENTS.md. Each such merge bumps the patch version automatically. When stage 4 finishes with its last step, `s4-release`, the minor version is bumped instead.
- Not chosen: a long-lived integration branch released once at the end. It would keep conflicting with the other work that goes on beside the migration.
- While the migration runs, AGENTS.md allows Base UI next to MUI (the "second component library" rule). AGENTS.md also says that new UI code uses `src/ui`. `docs/ui-design.md` gains a section on writing CSS Modules. The section says where values live, how tokens are used, and that both ways exist until stage 4. Stage 4 removes the MUI wording.

## Stages

Each stage is a group of steps in the plan file, and a stage is finished when every step in it is done ("Tracking progress" describes a step's fields).

| Stage | What it is for |
|---|---|
| 0. Prepare | Check what decides how the parts are built, and record what was decided from the results |
| 1. Foundation | Prepare what stages 2 and 3 convert to |
| 2. Interactive components | Move each group of interactive components through the two steps of D4 |
| 3. Layout, text and `sx` | Convert layout, text and `sx` directly, one directory at a time |
| 4. Removal | Remove MUI, Emotion and what the repository keeps for them |

The checks of stage 0 are in "What stage 0 checks". Stage 1 prepares `src/ui`, the tokens, the CSS Modules equivalents of the style helpers, the icons, the checks and the documents.

Stages 2 and 3 may overlap. A step of stage 3 can start once every call-site step of stage 2 and `s1-style-helpers` are done. The order follows the `after` of each step in the plan file.

Stage 4 removes what MUI and Emotion leave in the repository. The plan file names what each step removes and how it is checked: `s4-build` searches the whole repository for `@mui`, `@emotion`, `Emotion` and `Mui`, `s4-csp` covers both `csp` and `devCsp`, and `s4-docs` covers `README.ja.md` too. `s4-docs` also covers the library list of the render audit. That list is on the branch `feat/diff-navigation` and not yet on `main`. If it is still not on `main`, `s4-docs` skips it and says so in its `done`.

## How a step is done

An agent carries out everything below, from taking a step of the plan to the merge. It does not stop for the owner.

1. `npm run migration:progress -- --next` lists the steps that can start now ("Tracking progress" shows its output).
2. Take one step. Several sessions may run the migration at the same time. Each session works in its own worktree, on one step at a time. Each session takes a step that `--next` listed and that no other session has taken. "Steps in parallel" below gives the rules for sessions that run at the same time, including which steps not to take together.

   Before taking a step, look for a branch `migration/<step id>` or an open pull request from it. If the branch or the pull request exists, run `git worktree list` and look for a worktree on that branch. If a worktree is on the branch, another session is working on the step. Take a different step. If no worktree is on the branch, continue on that branch. If neither the branch nor the pull request exists, create the branch `migration/<step id>` from `main`, with one worktree for it.

   A branch holds one step in stages 1, 2 and 4, and one directory in stage 3. Stage 0 goes in one pull request from the current branch `feat/base-ui-migration`, together with the commits that wrote the versions of this plan.

   Search this document and [Target API of src/ui](base-ui-target-api.md) for the step's id, and do the work they give the step.

   A step that uses a codemod finds it in its `codemod` field. Each call-site step of stage 2 has one codemod for its group. The six steps of stage 3 share one codemod, which the first of them writes. The step that writes a codemod puts it in `scripts/migration/codemods/` and adds the `codemod` field to its step. Adding the field changes the plan file, so the commit message gives the reason. Run the codemod with `node`. It prints the places it rewrote and the places left to rewrite by hand. Rewrite those by hand.
3. Run the quick checks locally: `npm run test:changed`, `npm run test:release` and `npm run build` (which runs `design:guard` and `migration:check`). `test:changed` runs ESLint on the files the branch changed and the Vitest tests related to them.

   In step 6, `ci.yml` runs the whole suite with coverage. The three jobs in `ui-preview.yml` run the Playwright checks from `ui:check`.

   Do not run these checks locally. Running them alongside other sessions can cause timeouts. CI determines the result.
4. Check that the step's counts reach its targets. For a step with `evidence`, write its `done` now, or in step 6 if the step has `"screens": true`.
5. Run `npm run migration:progress -- --ratchet`, then `npm run migration:check -- --strict`, and commit the code and the plan file together.
6. Merge after CI:
   1. Push and open the pull request. Then wait for the checks of `ci.yml` and for all three jobs "Preview screenshots", "Accessibility and layout checks" and "Screenshot comparison" of `ui-preview.yml`. When a check other than the screenshot comparison fails, read its log, fix the step, and push again. Step 6, item 6 covers a failure that the step cannot fix.

      Sometimes the log does not show the cause, and finding it needs code that records what happens in CI. For example, such code is a `console.log`, a Playwright `addInitScript`, a changed `expect.poll`, or a trace in `playwright.config`. The step's branch holds only changes that can be merged, so do not commit that code to the step's branch.

      Instead, create a throwaway branch `diag/<step id>-<n>` from the pull request's head, in a worktree of its own. `<n>` counts the tries from 1. Commit the recording code there, push, and open a draft pull request from the `diag/` branch to `main`. CI runs only for pull requests to `main`. Read the CI results to find the cause. Do not merge the draft pull request.

      After reading the CI results of a try, clean the try up. Close its draft pull request without merging. Remove its worktree with `git worktree remove`. Delete its branch locally and on the remote. When the cause is found, commit only the fix to the step's branch. While the cause is unknown, start another try from the current head of the pull request. When further tries cannot find the cause, step 6, item 6 applies. If recording code was committed to the step's branch, remove it with `git revert`. Do not rewrite the history of the step's branch, because other sessions use it.
   2. When the screenshot comparison fails or the step added catalog sections, run `npm run ui:rebaseline`. This applies whether or not the step has `"screens": true`. It rebuilds the screenshot baselines (the PNGs in `tests/visual/screenshots`) on the CI runner, then commits and lists the changed ones. It pushes nothing.
   3. Compare each listed PNG that had an earlier version with that version (`git show HEAD~1:tests/visual/screenshots/<name>`), and check the difference against D5. Open each new PNG, of an added catalog section, and check it against the values that D5 keeps exact. Read the step's diff for what the checks miss: the places in the codemod's list (D5), whether `className` is used only for layout (`s0-confirm` (a)), and the props that D2 forbids.
   4. For a step with `"screens": true`, write `done` now. Push.
   5. Merge `main` into the branch. Resolve conflicts as "Steps in parallel" says. Run step 5 again, which runs `--ratchet` and `--strict` and commits. Then push. Wait for CI on the last pushed head. When every check passes, merge with `gh pr merge <number> --merge --match-head-commit <head sha>`. The merge can publish a release (D9). Then remove the step's worktree with `git worktree remove`. Do not use `npm run pr:land`. When only the screenshot comparison fails, it rebuilds the baselines and merges. That skips the D5 check and the `done` of this step.
   6. When CI fails in a way the step cannot fix, or a difference goes beyond D5, do not merge. Push `done` with the reason, and leave the pull request open with the reason in its description too. After fixing the step or changing the plan file, go through the steps again from step 3. If the session stops here without fixing the step, it removes the step's worktree with `git worktree remove`. Another session can then take the step.

The agent records what it decides in two places:
- The step's `done`: what its `evidence` asks, and what the agent decided in the step:
  - the screenshot differences and other judgments that D5 allows, and why
  - the choice in `s0-confirm` (b), (e) or (g), and a prop added to the target API
  - why the agent did not merge, also written in the pull request's description
- The commit message: the codemod's printed list, and a change to the plan file itself with its reason. Such a change adds or splits a step, or raises a ceiling.

### Steps in parallel

When more than one session runs steps at the same time, each session follows these rules, so that their branches do not conflict:
- Add a catalog section as a file of its own, `src/pages/catalog/<Name>.section.tsx`. The file exports `id`, `title`, `order` and the component `Samples`. `id` is the part of the section's id after `catalog-`. It also names the section's screenshots. Among the sections in these files, a section with a lower `order` comes first. To add a section, do not edit `src/pages/UiCatalogPage.tsx`. The page collects these files itself.
- Do not take a step that changes a file of `src/ui` that a step in progress changes.
  - Only the step that changes a component's file changes the component's row in [Target API of src/ui](base-ui-target-api.md).
  - A step of stage 2 changes the components its title names. These components are rows of the section "Components" in the target API.
  - A step of stage 1 changes `src/ui` when its title names `src/ui`. It also changes `src/ui` when this document or the target API assigns a part of `src/ui` to its id.
  - A step of stage 3 changes `src/ui` only when it adds a prop to the target API. Before adding one, check that no step in progress changes that component.
  - To see the files that a step in progress has changed, find its worktree with `git worktree list`. Then run `node scripts/test-changed.mjs --list` in that worktree. The list includes uncommitted changes.
  - When a step needs a change to a component that a step in progress changes, take a different step, or wait for that step's merge.
- Put a new CSS class in a CSS Module of its own, next to the component that uses it. Do not add it to the end of a shared module such as `src/ui/place.module.css`. Two steps that add to the end of one file conflict.
- Run `npm run migration:merge-driver` once in the clone. Every worktree of the clone shares the setting. It registers the merge driver that `.gitattributes` names for the plan file. In a merge, the driver takes the lower value of a ceiling that both sides lowered. It merges the rest of the file line by line. Step 6, item 5 then runs `--ratchet`, which lowers the ceilings to the counts of the merged code.
- A branch made from `main` before the driver reached `main` has no `.gitattributes` line for the driver. Its first merge of `main` therefore conflicts in the plan file, as merges did before the driver existed. Resolve that conflict by hand: take the lower value of each ceiling that both sides lowered.
- When step 6, item 5 merges a file that another step also rewrote, the import lines at the top usually conflict. Keep the `src/ui` imports of both sides, and drop each MUI import that either side removed. Then run `npm run test:changed` and `npm run build` again before pushing.
- From the commit that `ui:rebaseline` makes, keep only the images of the step's own catalog sections and of the screens the step changes. Take the other images out of the commit by restoring their earlier versions. The other images differ in their bytes only because rendering differs by a pixel or two between runs.

## Tracking progress

`npm run migration:progress` reads `scripts/migration/base-ui-plan.json`. It counts the metrics in `src/**/*.ts` and `src/**/*.tsx`, including tests. `npm run migration:progress -- --help` lists its options. If the plan file is broken, every command stops and prints what is wrong with the file.

A step in the plan file has these fields besides `id`, `stage` and `title`:
- `after`: the steps it waits for.
- `codemod`: the path of the codemod the step runs, under `scripts/migration/codemods/`.
- `metrics`: counts that must reach a target, keyed as described below.
- `evidence`: what the agent must write into `done`: what was decided or checked, and where the record is.
- `done`: a string the agent adds to a step that has `evidence`, on the step's branch before the merge. So it needs no commit to `main` and no release of its own. For example, `done` of `s0-perf` gives the commit and options measured and where the result is recorded.
- `screens`: `true` when the step can change the app's screens: `s1-global-css`, `s1-icons`, `s1-style-helpers`, every step of stages 2 and 3, and `s4-theme`. A step that changes only sections of the UI catalog has no `screens`. `s0-combobox` is such a step. Its screenshot baselines are still rebuilt in step 6 of "How a step is done".

Every step of stages 2 and 3 has both `metrics` and `evidence`. Here is `s2-actions-calls-button-rest`, with its metrics shortened to two and its evidence to its first part:

```json
{
  "id": "s2-actions-calls-button-rest",
  "stage": "2",
  "title": "Rewrite the remaining call sites of Button, IconButton, Link and CardActionArea to src/ui, except those in the changes tab",
  "after": ["s1-ui-setup", "s1-tokens", "s1-docs", "s1-checks-off-mui"],
  "metrics": {
    "import:@mui/material/Button@!src/ui": 2,
    "import:@mui/material/CardActionArea@!src/ui": 0
  },
  "evidence": "Written on the branch before the merge: the codemod list of rewritten and hand-rewritten places reviewed, the catalog sections added and their images looked at, tests no longer selecting MUI DOM or classes, and no existing screenshot changed (D5)",
  "screens": true
}
```

The target of `Button` is 2, not 0. When the step is done, two places outside `src/ui` still name the module. One is the import in `src/features/mergeRequests/MergeRequestChangesTab.tsx`, which `s2-actions-calls-changes-tab` rewrites. The other is the `declare module` in `src/theme.ts`, which `s4-theme` removes.

`--next` prints the steps that can start now, each with what its evidence must record. After stage 0, the output begins like this:

```
Stage 1. Foundation
  [ ] s1-docs: Update AGENTS.md and docs/ui-design.md for the migration (D9)
      record: The commit: Base UI allowed next to MUI, new UI code in src/ui, and how CSS Modules are written
```

A step with `"screens": true` is marked `(screens)`, and `--next` adds the line `changes the screens: after CI, rebuild the baseline images with npm run ui:rebaseline, check the differences against D5, then write done`.

A metric is named by a key, used in `metrics`, `ceilings` and `baseline` of the plan file:
- `import:<module>` counts every reference that names that module: `import`, `import type`, `export … from`, a side-effect `import '…'`, a dynamic `import('…')` and module augmentation (`declare module '…'`). `vi.mock('…')` and module names inside strings, such as fixture text, are not counted. A name ending in `/` counts every module under it, for example `import:@mui/icons-material/`.
- `pattern:<name>` counts matches of a regular expression defined under `patterns` in the plan file, such as `sx` or `anchorEl`.
- `dep:<package>` is 1 when `package.json` lists the package, otherwise 0.
- A key can be limited to a path: `pattern:sx@src/pages` counts only under `src/pages`, and `import:@mui/material/Tooltip@!src/ui` counts outside `src/ui`.

The `metrics` of a step cannot be marked done by hand. The plan file is edited by hand to add a step or to raise a ceiling, with the reason recorded as "How a step is done" says.

## What stage 0 checks

Each check changes how a later stage goes, except `s0-perf`, which records a reference for later measurements. The checks were made on 2026-12-10. `src` was the same as at `fc48b7b`, apart from the Combobox prototype.

### What was decided in `s0-confirm`

The owner decided the following on 2026-12-10, on the results below, so that agents can run the migration to the end without asking the owner. The agent wrote the decisions into `done` of `s0-confirm` on the stage 0 branch. With them, [Target API of src/ui](base-ui-target-api.md) became authoritative.
- (a) The `src/ui` components accept `className` for layout only, as the target API defines. On Button (70), Alert (17), Chip (16) and ListItemButton (16), `sx` mostly sets position and width. This was judged by reading the props, not by counting them. Without `className`, those call sites would need a wrapping element. No check is added. The agent reads the diff to make sure that `className` is used only for layout (step 6 of "How a step is done").
- (b) The search field with chips (`ConditionSearchField`) is built from a Base UI Menu and an Input (`s0-combobox`). If the Menu fails, this part alone is built with React Aria's `useComboBox`.
- (c) The 156 icons are generated from `@material-design-icons/svg` 0.14.15 (`s0-icons`).
- (d) `style-src 'unsafe-inline'` stays for Mermaid (`s0-inline-styles`). `s4-csp` writes the reason into AGENTS.md. The need of tiptap and KaTeX for `'unsafe-inline'` may be removed, for example with tiptap's `injectCSS: false`. The CSP keeps `'unsafe-inline'` all the same.
- (e) `s2-inputs-internals` prototypes the five Autocomplete fields. The agent chooses one of two and records why: the Base UI Combobox, accepting that it hides the rest of the page and adds the English "Dismiss" buttons, or React Aria's `useComboBox`.
- (f) Screenshot differences follow D5: a detail that came from MUI may change as long as the app's rules hold.
- (g) When another part cannot be built with Base UI, the agent composes it from Base UI parts, or else builds it with React Aria, and records the choice. When a component needs a prop that the target API lacks, the agent changes the target API and records why. React Aria is added only when (b), (e) or (g) chooses it, and AGENTS.md is not changed for it.
- (h) A ceiling may be raised, with the reason recorded as "How a step is done" says.
- (i) The agent pushes, opens the pull request, runs `npm run ui:rebaseline` and merges, as "How a step is done" describes. It does not merge when CI fails or a difference goes beyond D5.

### How much of `sx` a codemod can convert (`s0-sx-classify`)

The answer sets the size of stage 3, because what the codemod cannot convert is rewritten by hand.

A codemod can convert 84% of the `sx` props, and 207 props are rewritten by hand. `node scripts/migration/sx-classify.mjs` sorts the `sx` props in `src` into four classes. The comment at the top of the script defines them.

| Class | What the codemod does | Props | Share |
|---|---|---|---|
| static | Copies the literal values into a CSS Module | 457 | 35% |
| token | Copies the values through a table from MUI theme keys to the token custom properties (D6) | 577 | 44% |
| helper | Rewrites the style helper calls to the helpers' CSS Modules from stage 1 | 67 | 5% |
| dynamic | Nothing. The prop is rewritten by hand with CSS custom properties or data attributes | 207 | 16% |

So the stage 3 codemod needs the table from theme keys to token custom properties, and the helpers' CSS Modules of `s1-style-helpers`. Of the 207 dynamic props, 115 are in `src/features/mergeRequests`, which is the largest hand-written part of stage 3.

### Whether the Base UI Combobox reproduces the search field with chips (`s0-combobox`)

The Base UI Combobox reproduces the sizes of the search field, but not all of its behaviour, so the field is built as described at the end of this check.

The prototype was `src/ui/prototype/ConditionSearchCombobox.tsx`, with its CSS Module and tests. The UI catalog showed it under the current field in the "Search field" section. The catalog passed the MUI theme's colors to the prototype as CSS custom properties, in the first `useEffect` of `UiCatalogPage` in `src/pages/UiCatalogPage.tsx`, marked `s0-combobox`. So the design guard passed, and both themes matched the MUI field.

The prototype's 20 tests and the 3 tests of `ConditionSearchField` passed. The sample made the section taller, so the catalog's `search-field` screenshots changed in both themes, and changed back when `s3-prototype` removed it.

`s3-prototype` removed `src/ui/prototype`, its catalog sample and those colors. `s2-inputs-internals` had built the real search field, but could not change `src/pages`, which `s3-pages` was rewriting at the same time.

Sizes, measured in the browser at 125% in CSS px:

| Measure | MUI | Prototype |
|---|---|---|
| Field height | 32 | 32 |
| Chip height, and its top from the field's top | 20, at 6 | 20, at 6 |
| Chip width (one sample chip) | 90.5 | 88.9 |
| Popup | 4 below the field, 104 high | 4 below the field, 104 high |
| Option row | 32 | 32 |
| Field 300 px wide, chips wrapped | 60 | 96 |

MUI draws a 0.8 px border on each side of the chip, while the prototype draws an inset outline. So the prototype's chip is 1.6 px narrower. The grid audit found nothing in three states: both fields closed at 1280×840, the prototype's popup open at 1280×840 and at 960×640, and both fields wrapped at 960×640. 100% scaling was not checked.

Four things differ from the current field:

1. After a search word has been typed, Down on the closed field opens it but highlights nothing. A second Down is needed. Base UI turns off the highlight on open once the word has changed, and no public prop changes this. `autoHighlight` would highlight it, but then Enter after a click picks an option instead of submitting the search word.
2. While the popup is open, Base UI sets `aria-hidden="true"` on the rest of the page. It also adds two invisible buttons named "Dismiss" in English, and no prop renames them. `modal={false}` does not stop this. Base UI treats the popup as modal whenever the input is outside the popup. So if the five Autocomplete fields become Base UI Combobox, the same happens in them.
3. The input sits in the same container as the chips, because Base UI's Backspace and ← work only there. When the chips wrap, MUI puts the chips on one row and the input on the next. The prototype gives every row 32 px, so the field takes three rows at 300 px. Moving the chips out of that container restores MUI's shape, but then Backspace and ← stop working.
4. Base UI adds keys the current field does not have: Backspace on an empty input removes the last chip, ← moves to the chips, and Backspace or Delete on a chip removes it. ← and the chip keys were read from the source, not tried.

The first two come from what a combobox assumes: the word filters the options, and the chosen option becomes the value. The search field's options are a menu that adds a condition, and the word is the search.

The field will be built from a Base UI Menu with an Input (`s0-confirm` (b)). This way has not been tried yet. The field is the app's own frame with the search icon, chips as buttons, a Base UI `Input` and the submit button. The input keeps `role="combobox"`, `aria-haspopup="menu"`, `aria-expanded` and `aria-controls`, as now.

`Menu.Root` is opened through its `open` prop, and `Menu.Positioner` gets the field as its `anchor`. Down opens the menu and moves the focus to the first item. Escape returns to the input. Building it must check four things:
- `modal={false}` leaves the rest of the page without `aria-hidden`.
- The menu opens through `open` and `anchor` alone, without a Trigger.
- The first item takes the focus on open (`Menu.Popup` `initialFocus`).
- The menu adds no invisible English buttons.

React Aria's `useComboBox` is the other way in (b). With `menuTrigger="manual"` and `allowsEmptyCollection`, typing does not open its popup. Down opens it with the first item highlighted. This way adds a dependency. Whether `useComboBox` hides the rest of the page was not checked.

Not checked on the prototype: Enter with a real Japanese IME, the browser submitting the form on Enter when no option is highlighted, and the Tab order of the buttons inside chips.

### Whether a package with the same Material Icons glyphs and no MUI dependency exists (`s0-icons`)

A script generates the 156 React components from `@material-design-icons/svg` 0.14.15 (Apache-2.0), as D7 describes. The package holds the Material Icons as SVG files in `filled`, `outlined` and `round` folders, and has no dependencies. The generated components depend on nothing at run time. All 156 glyphs draw the same as MUI's: every path of both was drawn at 240 px on a Chromium canvas, and for all 156, not one filled pixel (alpha 128 or more) differed. The path strings differ, because the package writes arcs where MUI writes curves.

To map a MUI name to a file, drop the final `Rounded` or `Outlined`, and write the rest in snake_case with `_` before a digit. Take the file from `round/` for `Rounded`, `outlined/` for `Outlined`, and `filled/` otherwise. For example, `Inventory2Outlined` is `outlined/inventory_2.svg`. The source is pinned to the npm tarball of 0.14.15.

Of the other candidates compared, these were not taken:
- `@react-md/material-icons` (MIT) has all 156 with the same glyphs, but brings `@react-md/core` with it.
- `react-icons` has no Rounded style, and 85 of the 156 icons are Rounded.
- Material Symbols' `refresh` is a different glyph from MUI's.

Not checked yet: how the app uses the props of MUI's `SvgIcon` (`fontSize`, `sx`, `color`). The generated components need a shared `Icon` that covers them.

### Whether React `style` attributes and the other libraries need `style-src 'unsafe-inline'` under this CSP (`s0-inline-styles`)

Without Emotion, Mermaid still needs it (`s0-confirm` (d)). tiptap needs it until it uses `injectCSS: false` with its base CSS in a static file. KaTeX needs it for the `\fcolorbox` borders and `\pmb` shadows. `devCsp` probably keeps it, because Vite's dev server adds `<style>` elements for CSS hot reload. This was not checked.

React, react-markdown, ProseMirror, tiptap, Mermaid and KaTeX were checked in Chromium (the Browser pane). The page was served with a CSP that had no `'unsafe-inline'`, and the CSP violations were counted. WebView2 in the product was not used.

| Library | Needs `'unsafe-inline'` | What happens without it |
|---|---|---|
| React `style` prop | No | React sets styles through the CSSOM, which the CSP does not block |
| react-markdown | No | Its style strings become React style objects |
| ProseMirror and the tiptap extensions | No | They set styles through the CSSOM |
| lowlight, highlight.js | No | They use classes only (read from the code, not run) |
| emojibase-data, diff, intl-messageformat, @tanstack/react-query, @tauri-apps/* | No | They write no styles (judged from what each package does) |
| tiptap core | Yes, as configured now | It adds a `<style>` to `<head>`, so `.ProseMirror` loses its base CSS (`white-space` became `normal`) |
| Mermaid | Yes | It puts a `<style>` and style attributes into the live page while drawing |
| KaTeX | Only for two commands | The border of `\fcolorbox` and the shadow of `\pmb` are not drawn |

For tiptap, `injectCSS: false` and the base CSS in a static CSS file remove the need, with no violation. For Mermaid, without its styles the text is measured without the theme's font, and the viewBox grew about 5% wider (663.7 to 696.6). How this looks was not checked.

Tauri does not solve Mermaid. It adds a nonce only to the `<style>` elements written in the HTML at build time, not to those created at run time. Mermaid's `<style>` changes with every diagram, so a hash cannot be fixed either.

Base UI does not stand in the way. In 1.9.0, the Select's Popup and ScrollArea write a `<style>` that hides scrollbars (`node_modules/@base-ui/react/utils/styles.js`). `disableStyleElements` on `CSPProvider` stops them. The same CSS then goes into the app's static CSS.

### The target API, and Base UI's built-in texts for the 10 locales (`s0-api`)

The components, their props and the role names for text and buttons are in [Target API of src/ui](base-ui-target-api.md).

Base UI 1.9.0 has no locale provider. In its source, three components set fixed English labels. Only files that contain `aria-label` were searched, so others may exist.

| Component | Label | Can the app replace it | Effect on the app |
|---|---|---|---|
| Toast viewport | `Notifications` | Yes, an `aria-label` passed in wins | `ToastViewport` always passes a label from the app's messages |
| Combobox | `Dismiss`, on two invisible buttons | No | See the Combobox check |
| Number Field | `Increase`, `Decrease` | Not checked | None. The app has no number field |

The texts that MUI's locale gave the app moved to the app's messages, as "Texts from the app's messages" in the target API describes.

### The screen performance at the start (`s0-perf`)

The numbers of `npm run perf` at `fc48b7b` are in "Screen performance at the start of the Base UI migration" in [Validation results](validation.md). Compare only targets measured in the same `npm run perf` ([Measuring screen performance](performance.md)). So `s4-perf` measures `fc48b7b` again in one run with the later commit: `npm run perf -- --target fc48b7b --target <later commit>`.
