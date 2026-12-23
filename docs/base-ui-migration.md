# The migration from MUI to Base UI

Finished on 2026-12-12 and released in v0.37.0. The app no longer uses MUI or Emotion. The full plan, its steps and the checks that decided them are in git: `git show v0.42.0:docs/base-ui-migration.md` and `git show v0.42.0:scripts/migration/base-ui-plan.json`.

Comments in the code name some decisions of the plan by number. They still hold:

| Decision | Now described in |
| --- | --- |
| D2: the API of `src/ui` comes from the app, and text and buttons are named by role | [Where a component lives](ui-design.md#where-a-component-lives) |
| D3: `src/ui` holds the primitives, and only it imports Base UI | [Where a component lives](ui-design.md#where-a-component-lives) |
| D5: which visual differences are defects | [What a visual change must keep](ui-design.md#what-a-visual-change-must-keep) |
| D6: colours, type and the grid are defined once in `src/tokens.ts`, and `npm run tokens:css` writes them as CSS custom properties | [Where to make a visual change](ui-design.md#where-to-make-a-visual-change) |
| D7: `npm run icons:generate` makes the icons in `src/ui/icons` from `@material-design-icons/svg`, under the names of `@mui/icons-material` | This table |

The measurements before and after the migration are in the [validation archive](validation-archive.md#screen-performance-after-the-base-ui-migration).
