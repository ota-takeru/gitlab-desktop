# Migrating from MUI to Base UI

This document is the plan for replacing MUI with Base UI and CSS Modules: what is decided, in what order the work goes, how each step is accepted, and how progress is tracked. The list of steps and their state live in `scripts/migration/base-ui-plan.json`. `npm run migration:progress` reports them from the code. This document does not repeat the list.

## Why

The app sets its own look: a 4px grid, its own palette, and rows aligned to the pixel. MUI ships behaviour, DOM structure and a Material look together. The app uses the behaviour (focus, keyboard, positioning). It spends about 300 lines of `src/theme.ts` undoing the look and the default sizes. For example, the button line height of 1.75 makes a 32.75px button, and the layered input needs `ownerState` to size it. With components that have no look and are styled by the app's own CSS, nothing has to be undone. A reader then finds a final value in one CSS file instead of across MUI defaults, theme overrides and `sx`.

Some things do not come from MUI, so they stay hard after the migration: the 0.8px borders at 125% scaling, centring Japanese and Latin text, the grid rules, `edgeRow` and the design guard.

The migration is carried to the end. Stage 0 can change how a part is built, not whether the migration happens. Not chosen: stopping at stage 0 when Base UI cannot build a part. How such a part is built instead is in "What stage 0 checks".

## Size at the start

On `main` at `fc48b7b`, the code had 1,309 occurrences of `sx={`. It imported MUI icons 295 times, naming 156 different icons. `src/theme.ts` had 671 lines. The plan file's `baseline` holds the count of every metric at the start.

## Decisions

### D1. Base UI with CSS Modules

Base UI covers the hard parts this app needs (Tooltip, Dialog, Menu, Popover, Select, Tabs, Toggle Group, and a Combobox with multiple selection for the search field with chips) and has no look to undo. Vite handles CSS Modules without a new dependency. CSS Modules produce static CSS, so Emotion's runtime style generation goes away.

Not chosen:
- Mantine: static CSS, but it has its own defaults, so the undoing stays.
- React Aria Components: a good second choice, and the fallback for a part Base UI cannot build (see "What stage 0 checks"). Base UI covers the same parts. MUI also puts its own base work into Base UI.
- Staying on MUI: recommended earlier as the cheaper path. The owner decided to migrate so that the look is written once, in the app's CSS.

### D2. The target API comes from the app, not from MUI

Before anything is converted, the components the app needs are defined from how the app uses them. MUI's API is not copied.

- No generic box. `Box` and `Stack` become plain elements with CSS Modules, and rows use the existing `Row` and `Bar`.
- Text is named by role (for example the metadata of a row, a section heading), not by Material's type scale (`caption`, `body2`, `h2`, `overline`).
- Overlays follow Base UI's trigger and popup composition. The `anchorEl` state held by the caller is not kept.
- Fields follow Base UI's Field, Label and Input composition. The all-in-one `TextField` with `slotProps` and `helperText` is not kept.
- Buttons are named by role in this app (primary action, quiet action), not by `contained` and `outlined`.
- No component in `src/ui` declares an `sx`, `slots`, `slotProps`, `anchorEl` or `component` prop. `npm run migration:check` rejects these props in `src/ui` when they are optional. Review catches the ones the check does not.

Not chosen: a wrapper that accepts MUI's props and only redirects the imports. Such a wrapper is the easiest to automate. But the finished code would be a copy of MUI built on Base UI. MUI's names and structure would stay, and its undone defaults would be reproduced in CSS.

### D3. Where components live

- `src/ui` holds the primitives: every component that wraps Base UI, the text components, and the CSS Modules for the style helpers. Only `src/ui` imports Base UI. The package is expected under `@base-ui-components/*`, and `s1-ui-setup` in stage 1 confirms the name.
- `src/components` keeps the app's composite patterns (`Row`, `Bar`, `ListRow`, `PillSelect`, `StatusPill`, `Pane`, `EmptyState` and so on). They are rebuilt on `src/ui` and stay where they are.

A component goes in `src/ui` if it wraps a library or defines a primitive look. With the primitives in their own folder, one path rule can say which code may touch Base UI. Stage 1 adds an ESLint rule that rejects imports of Base UI outside `src/ui`. Not chosen: putting the primitives into `src/components`, which would need a list of files instead of one folder for that rule.

### D4. Two steps per interactive component

For each interactive component:
1. **Call sites.** The target component is written in `src/ui` with its final API, and inside it uses MUI for now. A codemod under `scripts/migration/codemods/` rewrites the call sites from MUI to that API. What the codemod cannot rewrite is listed and rewritten by hand. The step also adds the component's states to the UI catalog. It rewrites tests that select MUI's DOM or classes so that they find elements by role, label or text. The screens should not change.
2. **Internals.** The inside of the `src/ui` component moves from MUI to Base UI and CSS Modules. Call sites do not change. Tests change only where Base UI's roles or structure differ. Each such change states what the test now checks.

`src/ui` uses MUI for a while only so that "the API changed" and "the look changed" land in separate steps.

`CardActionArea` is an interactive component too, in the actions group.

Layout and text components and `sx` take no call-site step with a target component. Stage 3 converts them directly, one directory at a time. The layout and text components are `Box`, `Stack`, `Typography`, `Paper`, `Divider`, `Card`, `CardContent`, `Avatar`, `Collapse` and `Fade`. Some files that import MUI are outside the stage 3 directories: `src/theme.ts`, `src/App.tsx`, `src/main.tsx` and their tests. `s4-theme` removes MUI from them. So that stage 3 has something to convert to, stage 1 first writes CSS Modules equivalents of the style helpers that return `sx` objects and of the functions that read the MUI theme.

Not chosen:
- Converting everything at once. It leaves nothing to compare against.
- Swapping internals under MUI-shaped props. D2 rules it out.

### D5. Two kinds of acceptance

- **Values the app's rules define** stay exact: control heights (32px, 28px dense, 24px dense buttons), the 4px grid, icon sizes, row heights, text centring, both themes, focus visibility. The rules in `tests/visual/grid.visual.ts`, `text-centre.visual.ts` and `a11y.visual.ts` do not change. Some checks find elements through MUI classes. For example, `src/lib/gridAudit.ts` skips `.MuiInputBase-root`. Stage 1 first moves such a check to a marker of the app's own, such as the data attribute `data-field`. What the check checks does not change. The design guard's rules for these values are written for `sx` now. `s1-ui-setup` in stage 1 adds CSS rules that replace them. `s4-build` in stage 4 removes the `sx`-based rules.
- **Details that only came from MUI** may change: inner padding that the rules do not fix, DOM nesting, how the focus ring is drawn. The owner reviews screenshot differences of this kind by eye and rebuilds the baselines (see "How a step is done"). The commit names the step and says why the difference is acceptable.

A call-site step (D4 step 1) must not change an existing screenshot. A difference there is a bug in the codemod or the target component. The only new images are those of the catalog sections that the step adds. The owner looks at them and commits them with `npm run ui:rebaseline`.

The screenshots do not show every call site. So a call-site step is accepted on three things together: the screenshots, the unit tests, and a review of the codemod's list of rewritten and hand-rewritten places.

The authoritative screenshot comparison is the job "Screenshot comparison and accessibility" of `.github/workflows/ui-preview.yml`, run on Windows for the pull request. `ci.yml` runs for a release and has no Playwright checks. A local `npm run ui:check` renders fonts differently from CI. A migration pull request is not merged until that job passes.

### D6. Tokens as CSS custom properties from one source

Colors, typography and the grid stay defined once. The tokens move from `src/theme.ts` to a module that both the MUI theme and the CSS generator read. Stage 1 names the module. A script generates CSS custom properties from the module. An attribute on the root element selects light or dark. While MUI is still in use, the MUI theme reads the same module, so both sides show the same values. The contrast test of `src/theme.test.ts` moves to the tokens in stage 1 (`s1-tokens`).

### D7. Icons keep the same glyphs

`@mui/icons-material` depends on `@mui/material`, so `@mui/icons-material` is removed too. Stage 0 looks for a package that provides the same Material Icons glyphs as SVG React components and does not depend on MUI. Stage 1 rewrites the imports to that package with a codemod. If no package fits, a script generates the 156 components from the Material Icons SVG sources (Apache 2.0) into `src/ui/icons`. If a candidate's glyphs differ, the difference is reviewed as in D5 before the candidate is chosen.

### D8. MUI cannot grow during the migration

The plan file keeps two things for the counted MUI uses. A ceiling is the most the code may contain. Ceilings are kept in `ceilings`, one line per module or pattern. A ceiling line has no path limit, with one exception: `pattern:muiShapedProp@src/ui`. That line counts the props that D2 forbids in `src/ui`. The baseline is the count at the start, kept in `baseline`. The `metrics` of a step, by contrast, can be limited to a path.

To ratchet is to lower the ceilings to the current counts, so that a lowered count cannot rise again. A ratchet changes only the ceilings, not the baseline or the targets of a step.

`npm run migration:check` fails when a counted MUI use goes above its ceiling, or when a `@mui` or `@emotion` module that is not in the plan appears. It runs in `npm run build`, so CI and every branch see it. A branch that has to add MUI raises the ceiling in the plan file (see "Tracking progress"), and the raise shows in its diff.

After a step lowers a count, the agent ratchets in step 5 of "How a step is done" with `npm run migration:progress -- --ratchet`. If the ratchet were forgotten, MUI could be added back up to the old ceiling. So step 5 then runs `npm run migration:check -- --strict`. With `--strict`, the check also fails when a count is below its ceiling.

CI runs the check without `--strict`. After two branches merge, a count can be below a ceiling that neither branch saw, and a release must not stop for that. Two branches that lower the same line conflict in the plan file. To resolve the conflict, take either value and run `--ratchet` again after the merge. A merged branch exceeds a ceiling that the other branch lowered only if it added MUI, because counts otherwise only go down.

### D9. Branches, releases and approvals

- The work goes in short branches from `main`, each in its own worktree and one pull request, so other branches can merge in between. What one branch holds in each stage is in "How a step is done". In stage 2 the call-site step and the internals step of a group go in separate pull requests, because the CI of the call-site pull request is what shows that no existing screen changed (D5).
- When a merge to `main` changes files that go into the installer, it publishes a signed release (`scripts/release-main.mjs`). A pull request that changes only tests or baseline images is not released. Intermediate states of the migration are released this way: each pull request is accepted only when its screens are acceptable as they are. The version follows AGENTS.md. Each such merge bumps the patch version automatically. When stage 4 finishes with its last step, `s4-release`, the minor version is bumped instead. Not chosen: a long-lived integration branch released once at the end. It would keep conflicting with the work that goes on in parallel.
- What an agent does and where it stops for the owner is in "How a step is done".
- `npm run pr:land` is not used for a migration pull request when screenshots differ, because it rebuilds and merges images no one has seen. Instead, the owner runs `npm run ui:rebaseline`, looks at the images, then merges.
- While the migration runs, AGENTS.md allows Base UI next to MUI (the "second component library" rule). AGENTS.md also says that new UI code uses `src/ui`. `docs/ui-design.md` gains a section on writing CSS Modules. The section says where values live, how tokens are used, and that both ways exist until stage 4. Stage 4 removes the MUI wording.

## Stages

Each stage is a group of steps in the plan file, and a stage is finished when every step in it is done. A step waits for the steps in its `after`. Each step is one of three kinds:
- A measured step has `metrics`: counts that must reach a target.
- An evidence step has `evidence`. It says what must be written into the step's `done` field: what was decided or checked, and where the record is. For example, `s0-perf` asks for the commit measured, the result, and where it is recorded.
- A step of both kinds has both. Every step of stages 2 and 3 is of both kinds: its counts show the conversion, and its evidence records the acceptance of D5.

A step in the plan file looks like this (`s2-actions-calls`, with its metrics shortened to two):

```json
{
  "id": "s2-actions-calls",
  "stage": "2",
  "title": "Rewrite the call sites of actions (buttons, links, chips, toggles, checkboxes, card action areas) to src/ui",
  "after": ["s1-ui-setup", "s1-tokens", "s1-docs", "s1-checks-off-mui"],
  "metrics": {
    "import:@mui/material/Button@!src/ui": 0,
    "import:@mui/material/CardActionArea@!src/ui": 0
  },
  "evidence": "Written on the branch before the merge: the codemod list of rewritten and hand-rewritten places reviewed, the catalog sections added and their images looked at, tests no longer selecting MUI DOM or classes, and no existing screenshot changed (D5)",
  "owner": "done"
}
```

| Stage | What it is for |
|---|---|
| 0. Prepare | Check what decides how the parts are built. The owner confirms the approach |
| 1. Foundation | Prepare what stages 2 and 3 convert to |
| 2. Interactive components | Move each group of interactive components through the two steps of D4 |
| 3. Layout, text and `sx` | Convert layout, text and `sx` directly, one directory at a time |
| 4. Removal | Remove MUI, Emotion and what the repository keeps for them |

The checks of stage 0 are in "What stage 0 checks". Stage 1 prepares `src/ui`, the tokens, the CSS Modules equivalents of the style helpers, the icons, the checks and the documents.

Stages 2 and 3 may overlap. A step of stage 3 can start once every call-site step of stage 2 and `s1-style-helpers` are done. The order follows the `after` of each step in the plan file.

Stage 4 removes what MUI and Emotion leave in the repository. The plan file names what each step removes and how it is checked: `s4-build` searches the whole repository for `@mui`, `@emotion`, `Emotion` and `Mui`, `s4-csp` covers both `csp` and `devCsp`, and `s4-docs` covers `README.ja.md` too. `s4-docs` also covers the library list of the render audit. That list is on the branch `feat/diff-navigation` and not yet on `main`. Whether `s4-csp` removes `style-src 'unsafe-inline'` is decided as in "What stage 0 checks".

### What stage 0 checks

Each check below changes how a later stage goes. The agent writes the result of each check under its item in this section, so that the owner reads the results of stage 0 in one place.

- How much of `sx` a codemod can convert (`s0-sx-classify`). The answer sets the size of stage 3, because what the codemod cannot convert is rewritten by hand.
- Whether the Base UI Combobox reproduces the search field with chips and its keyboard behaviour (`s0-combobox`). The Combobox is prototyped before anything else is converted. When Base UI cannot build a part, the app composes the part from Base UI parts, or builds that part alone with React Aria. The same holds for any part, not only the Combobox.
- Whether a package with the same Material Icons glyphs and no MUI dependency exists (`s0-icons`). If none does, the icons are generated as in D7.
- Whether React `style` attributes and the other libraries need `style-src 'unsafe-inline'` under this CSP (`s0-inline-styles`). If nothing needs it, stage 4 removes it from the CSP. Otherwise `style-src 'unsafe-inline'` stays, and AGENTS.md gives the reason: Emotion no longer needs it, but inline styles remain allowed.
- Whether Base UI has built-in texts, and if so, how they serve the 10 locales (`s0-api`). The result goes into the target API (D2).

## How a step is done

An agent runs steps 1 to 5 below, up to a local commit. It stops earlier only at a plan step whose work is the owner's. Step 6 is the owner's.

1. `npm run migration:progress -- --next` lists the steps that can start now (see "Tracking progress" for an example).
2. Take one step. When it starts a new branch, create the branch and its worktree from `main`. A branch holds:
   - in stage 0, all six steps before `s0-confirm`, each committed in turn on the same branch. After `s0-confirm`, the owner pushes them as one pull request.
   - in stages 1, 2 and 4, one step
   - in stage 3, one directory

   If `scripts/migration/codemods/<step id>.mjs` exists, `--next` shows it. Run it with `node scripts/migration/codemods/<step id>.mjs`. The codemod rewrites the call sites. It prints the places it rewrote and the places left to rewrite by hand. Rewrite those by hand, and copy the printed list into the commit message, where the owner reviews it in the pull request (D5).
3. Run the gates locally: `npm run lint`, `npm run test:coverage`, `npm run test:release`, `npm run build` (which runs `design:guard` and `migration:check`) and `npm run ui:check`. In `ui:check`, the grid, text-centre and a11y checks must pass.

   A failing screenshot comparison does not stop the step. The agent records it in the commit message and goes on. Fonts render differently locally, and the CI job "Screenshot comparison and accessibility" decides (D5).
4. A measured step is done once its counts reach the targets. For an evidence step with no `owner`, the agent writes the evidence into its `done` field. A step with an `owner` goes one of two ways:
   - `"owner": "work"` (`s0-confirm`, `s4-release`): the step itself is the owner's. The agent stops at it and asks the owner.
   - `"owner": "done"`: the agent does the work, runs the gates and makes the local commit of step 5 with `done` left empty, then stops without pushing. In the chat it tells the owner the step id and the screenshot differences that the local `ui:check` showed, if any. The owner records the acceptance in step 6. The steps with `"owner": "done"` are the ones that can change the screens: `s1-global-css`, `s1-icons`, `s1-style-helpers`, every step of stages 2 and 3, and `s4-theme`.
5. Run `npm run migration:progress -- --ratchet`, then `npm run migration:check -- --strict`, and commit the code and the plan file together.
6. The owner pushes, opens the pull request and waits for the job "Screenshot comparison and accessibility". When the screens differ or the step added catalog sections, the owner runs `npm run ui:rebaseline` and looks at the images. `npm run ui:rebaseline` starts a GitHub workflow and commits images. Whether a difference is allowed follows D5. For a step with `"owner": "done"`, the owner then writes the evidence into the step's `done` field on the same branch and pushes it. Then the owner merges. Only a step that asks for evidence has a `done` field. The evidence is written before the merge, so recording it needs no commit to `main` of its own, and no release of its own.

## Tracking progress

`npm run migration:progress` reads `scripts/migration/base-ui-plan.json`. It counts the metrics in `src/**/*.ts` and `src/**/*.tsx`, including tests. `npm run migration:progress -- --help` lists its options. If the plan file is broken, every command stops and prints what is wrong with the file.

`--next` prints the steps that can start now, each with what its evidence must record. With the plan as it stands at the start, the output begins like this:

```
Stage 0. Prepare
  [ ] s0-perf: Record npm run perf at the start
      record: The commit measured, the result, and where it is recorded (docs/performance.md keeps measurements apart from targets)
  [ ] s0-sx-classify: Classify sx into static, token-only and dynamic
      record: The three counts and the share a codemod can convert, written into docs/base-ui-migration.md
```

A metric is named by a key, used in `metrics`, `ceilings` and `baseline` of the plan file:
- `import:<module>` counts every reference that names that module: `import`, `import type`, `export … from`, a side-effect `import '…'`, a dynamic `import('…')` and module augmentation (`declare module '…'`). `vi.mock('…')` and module names inside strings, such as fixture text, are not counted. A name ending in `/` counts every module under it, for example `import:@mui/icons-material/`.
- `pattern:<name>` counts matches of a regular expression defined under `patterns` in the plan file, such as `sx` or `anchorEl`.
- `dep:<package>` is 1 when `package.json` lists the package, otherwise 0.
- A key can be limited to a path: `pattern:sx@src/pages` counts only under `src/pages`, and `import:@mui/material/Tooltip@!src/ui` counts outside `src/ui`.

A step is done when its counts reach the targets. A step that asks for evidence also needs the evidence in its `done` field. The counts part of a step cannot be marked done by hand.

The plan file is edited by hand to add a step or to raise a ceiling. The commit that raises a ceiling gives the reason in its message.
