# UI foundation

This document describes the shared parts of every screen: what exists, where it lives, how to use it and what is not allowed. `AGENTS.md` has the short version of the rules.

- What a screen shows and how it behaves: [UI design](ui-design.md).
- Where a new component goes: [Where a component lives](ui-design.md#where-a-component-lives).
- The props of each control: [Target API of src/ui](base-ui-target-api.md).
- Limits on work and memory: [Performance](performance.md#ui-implementation-limits).
- What was checked: [Validation](validation.md).

The full design and its stages are in git at tag `v0.42.0`.

## Principles

- **P1. Do not measure.** CSS decides sizes and positions. Only the modules on [the guard's list](#what-the-guard-and-lint-enforce) read the geometry of an element, those of `src/ui` included.
- **P2. Do not wait on time.** Never use a timer or an animation frame to wait for layout, focus or a render. Time is fine for thinning out repeated work, for an upper limit on another wait, and for a delay the reader is meant to notice.
- **P3. The DOM is not an API.** Do not find another component's element with a selector. Pass a ref, use a context, or register an ID. `data-*` attributes are for CSS and tests.
- **P4. One owner per state.** A value has one place that writes it. Others read it from there.
- **P5. A rule is a component.** When two screens need the same layout or behaviour, it goes into a shared component.
- **P6. Follow Base UI's defaults.** Override one only to protect a behaviour you can name. [Validation](validation.md#stage-7-keyboard-and-focus) explains the two focus overrides, in `src/ui/Menu.tsx` and `src/ui/overlayPlace.ts`.
- **P7. Name what a local handler protects before you replace it.** It serves some user action. Check that action after the change.

## Layers

| Layer | Holds | May import |
| --- | --- | --- |
| `src/tokens.ts` | Colours, type, sizes, thresholds | A type from `src/i18n` |
| `src/ui` | Primitives with a basic look. The only place that imports Base UI | `src/tokens.ts`, `src/lib`, `src/i18n` |
| `src/components` | Patterns made of primitives, such as `ReadView` | The above and `src/app` |
| `src/app` | `shell`, `router`, `stack`, `commands`, `preferences`, `session`, `timing` | The above and `src/components` |
| `src/app/screens.tsx` | The list of screens | Everything |
| `src/features` | Screens and their data | Everything except `screens.tsx` |

The tools enforce these:

- `src/ui` does not import from `src/app`, `src/components` or `src/features`. (`design:guard`)
- `src/components` and `src/app` do not import from `src/features`. The exception is `src/app/screens.tsx`. A type import counts as an import. (`design:guard`)
- `@base-ui/react` is imported only in `src/ui`. `@mui/*` and `@emotion/*` are not imported anywhere. (ESLint)

The rest of the table is convention. Nothing checks the imports of `src/lib`, or those between features. Move a part that several features need to `src/components`, or to `src/features/shared` when it reads GitLab. `src/ui` takes its built-in texts from the `common.ui.*` messages.

## Tokens

Edit `src/tokens.ts`, then run `npm run tokens:css`. The script writes `src/ui/tokens.css`. Never edit that file by hand: `src/tokens.test.ts` fails when the two differ. When the background colour changes, update `public/boot.css` and `index.html` too. Until they match, the script stops.

| Kind | Custom properties |
| --- | --- |
| Spacing | `--space-line` 1px, `--space-half` 2px, `--space-1` to `--space-6` = 4, 8, 12, 16, 24, 32px |
| Radius | `--radius-sm` 4px, `--radius-md` 8px |
| Control size | `--size-control-sm` 24px, `--size-control-md` 32px, `--size-field-sm` 28px, and others such as `--size-chip` |
| Icon size | `--size-icon-xs` to `--size-icon-3xl` = 14, 16, 18, 20, 24, 32, 40px |
| Column width | `--size-column-*`, from `columnWidths` |
| Stacking | `--z-*`, from `--z-behind` and `--z-raised` up to `--z-popup`, `--z-toast` and `--z-tooltip` |
| Motion | `--motion-fast` 100ms, `--motion-base` 160ms, `--motion-slow` 240ms, and named durations such as `--motion-flash` |
| Easing | `--ease-*`, such as `--ease-enter` and `--ease-move` |

- **Width thresholds.** `widthThresholds` lists every width at which a layout changes. CSS writes the number itself, because a custom property does not work inside a query. TypeScript imports the constant.
- **Reduced motion.** `tokens.css` sets the durations to 0. `--delay-reveal` stays at 200ms because it is a delay, not a movement.
- **Tones.** `data-tone` takes `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `merged`. It sets the `--tone-*` colours. The tone is called `danger`, but the colour token is `--error`, and `lineTone` of `Surface` also says `error`.
- **Cascade layers.** The order is `reset, tokens, ui, components, features`. Put the styles of `src/components` and `src/app/shell` in `components`, and those of a feature in `features.layout`. The guard does not check this.
- **Focus ring.** `src/ui/global.css` draws the only one. A control sets `--focus-offset`, and `--focus-color` when needed.

## Layout components

All of these are in `src/ui`.

| Component | Use it for |
| --- | --- |
| `Row` | Items side by side. `align` is `center`, `top` or `stretch`; `gap` is 2 to 16 |
| `Bar` | A row with `start` and `end` controls. The icon or text of the outer control meets the edge, not its padding |
| `Media` | An icon or avatar centred on the first line of wrapping text. `line` names the text's look |
| `Stack` | Items one below another. `gap` is 4 to 32; `divided` draws lines between them |
| `Surface` | A box with a background, padding, an outline or lines |
| `Divider` | A single line |
| `Scroll` | A scrolling area |
| `Split` | Two or three columns with widths the reader can change |
| `ResizeHandle` | The handle of `Split` and of the sidebar |

**Lines.** `Surface`, `Stack` and `Divider` draw lines over the edge of a box, so a line never changes its size. Use `outline="panel"` when the box holds rows that would cover the line, and `outline="inset"` otherwise.

**Edges.** A control that can sit at the edge of a `Bar` declares its own `--edge-inset`.

**Scrolling.** Use `Scroll` for every scrolling area.

- Read its element with a ref, or with `useScrollElement()` from a child.
- `position` takes a ref to a pixel offset. It restores the place when a discarded tab is built again.
- An element that cannot be a `Scroll` uses `composes: auto from '../../ui/Scroll.module.css'` (or `scrollX`, `scrollY`).

**Columns.** `Split` stacks its columns when its own width is too small: below 1168px with three columns and below 960px with two. With `responsive="custom"` the caller's container queries decide. The caller saves the widths in a preference. `onWidthChange` runs when a drag ends.

**Styles from TypeScript.** Outside `src/ui`, a JSX `style` takes only `cssVars(...)` or `columnStyle(...)`. Pass the changing value as a custom property.

## Screen skeleton

These are in `src/app/shell`.

- `AppFrame` is the grid of the window: sidebar, band, page and status bar.
- `Screen` is a header row and a body. The header stays outside the scrolling part.
- `TopBar` is the first row of a screen. It leaves room for the window buttons and lets the reader drag the window.
- `PaneHeader`, `PaneNavigation`, `PaneStatus` and `PaneEmpty` in `src/components/Pane.tsx` build on `TopBar`. Use them before you write a header of your own.

Rules:

- Each tab has its own `Scroll`. By default `Screen` provides it. Pass `scroll={false}` when the body has its own, as the lists and the Changes tab do.
- Use `position: sticky` only inside a `Scroll`. Do not measure the height of a header.
- To maximize a diff, wrap the screen in `DiffScreen` and call `useMaximize()` inside it. Each `DiffScreen` keeps its own value, and only the active one hides the sidebar. A `Screen` with `hideHeaderOnMaximize` hides its header.

**Session states.** `resolveLocation` sends a disconnected session to the settings. `src/app/screens.tsx` shows that a session is being restored or needs a new sign-in.

## Items and positions

`scrollController(host)` in `src/ui/scrollController.ts` returns the one controller of a scrolling element. Register there, under an ID, anything the app jumps to or returns to.

```ts
controller.register(id, element)         // returns the function that removes it
controller.reveal(id, { align, focus })  // go to an item
const place = controller.save()          // { id, edge, offset } of the item at the edge
controller.restore(place)
```

- An ID names the thing, not its row number, so it stays the same when rows are added or the layout changes. An example is `diff-thread:<id>`.
- `reveal` also works for a row that is not in the page yet. `registerWindow` tells the controller how to mount it. The jump is dropped if the reader scrolls first.
- `focus: true` focuses the item without a second scroll.
- `hold` keeps an item in place while content above it changes, until the reader moves the view.
- `registerScrollItem(element, id)` registers from a ref callback.

`WindowedList` (`src/components/WindowedList.tsx`) renders only the pieces near the view. `DiffRows`, `FullFileView` and `DiscussionList` use it.

- Give each item the IDs of its rows, and an estimated height in `heights`. Add a stable `slotId` when items can be inserted or filtered.
- `keep` lists the pieces that must stay. A piece with the focus or selected text also stays.
- The limits are in [Diff rendering](performance.md#diff-rendering) and [Long discussion rendering](performance.md#long-discussion-rendering).

`LoadMore` (`src/components/LoadMore.tsx`) loads the next page when it comes near the view.

Rows of an ordinary list do not use the controller. `src/app/commands/rows.ts` moves between them with `focus()` and `scrollIntoView`.

## Router and screen stack

### Router

The URL hash holds the location. `src/app/router` is the only code that reads or writes it.

- `location.ts` has the types and pure functions. A `Location` is `{ place, mr? }`: the screen behind, and the MR open over it. `parseLocation` and `formatLocation` convert it. Only `parseLocation` knows the old link formats.
- `navigate(location, { replace, focus })` in `navigation.ts` moves. Do not touch `window.location` or `window.history`.
- `back(focus)` returns from an MR to its list. `stepHistory('back' | 'forward')` moves one history entry.
- `useEntryView` gives each choice inside a screen a history entry at the same address, such as the file of a diff. The entry's state keeps the choice, and Back restores it.
- `useIsSelected(key)` marks the selected entry of a list or the sidebar. The mark changes at the click and does not wait for the screen.

The conditions of a list live in the URL, not in component state. The page number of projects and branches does too. Other lists keep the page in `usePagedRead`.

### Screen stack

`ScreenStack` (`src/app/stack/ScreenStack.tsx`) keeps visited screens mounted, with their scroll position and input. The app, the tabs of an MR, the commit history and the code browser use it.

| `data-state` | Meaning |
| --- | --- |
| `preparing` | Mounted out of sight until its saved data is read |
| `entering` | Fading in |
| `active` | The screen the reader uses |
| `covered` | Under the entering or active screen |
| `hidden` | Kept in an `Activity`, without effects |

- With `revealWhenReady`, the old screen stays until the new one is ready, up to `timeoutMs`. The active screen is the only one that takes the keyboard and the pointer.
- `useGitLabQuery` makes a preparing screen wait for its saved data. For another kind of wait, `useScreenReady()` returns a function that holds the screen and returns its release. It returns `null` when nothing is waiting.
- The number of screens kept is in [Retained screens and transitions](performance.md#retained-screens-and-transitions).

To add a screen, add its place to `location.ts` and its entry to `src/app/screens.tsx`.

## Commands and keyboard

`src/app/commands/shortcuts.ts` defines each shortcut: its ID, group, label and keys. The shortcut help is drawn from this list. A component connects an ID to an action:

```tsx
useCommands(scopeRef, [{ id: 'nextFile', when: hasFiles, run: event => step(event.key === ']' ? 1 : -1) }])
useDismiss(close, { when: open })
```

- `scopeRef` is the element in which the keys work. Pass `null` for the whole screen. A handler with a scope goes first, then the more deeply nested one, then the one registered last.
- `run` returns `false` to pass the key on. `useDismiss` is for Escape.
- `useDismiss(cancel, { scope, outsideClick: true })` also runs on a click in the app outside `scope`. `useClickElsewhere(scope, close, { when, except })` is the click alone, for an editor that handles Escape itself. Every edit opened in place uses one of the two, and `close` must not lose text without a word ([UI design](ui-design.md), "A click elsewhere"). `scope` holds all controls of the edit. `except` selects elements outside it whose clicks do not close it. `useOutsideClick.ts` lists the clicks that never count.
- Commands of a screen that is not active do not run.
- While the reader types in a field, only Escape and shortcuts marked `everywhere` reach the registry.

**Keys of one element.** A local `onKeyDown` is fine for a key that belongs to one control. Check `isComposing(event)` from `src/lib/eventTargets.ts` first, so that the IME keeps its keys.

**Lists.** `RovingRows` with `ListRow` handles the arrow keys, Home, End, `J` and `K`. `useRovingList` does the same for a list of suggestions under a field.

**Where the focus goes:**

| Case | Use |
| --- | --- |
| Moving to another screen | `navigate(..., { focus })`, with `{ kind: 'heading' }`, `{ kind: 'search' }` or `{ kind: 'row', id }` |
| Closing an overlay that has a trigger | Base UI's default |
| A menu item that opens a dialog | `Dialog` returns the focus to the menu's trigger, or to `fallbackFocus` |
| A popover without a trigger | `returnFocus={ref}` |
| An item on the same screen | `reveal(id, { focus: true })` |
| Closing an editor | `returnFocus(target, editor)` from `src/app/commands/returnFocus.ts` |

The behaviour of each key is in [Keyboard and focus](ui-design.md#keyboard-and-focus).

## Async state and actions

### Reading

`useGitLabQuery` in `src/features/shared` reads GitLab data. It shows the saved answer first and then refreshes. `readOf` in `src/components/read.ts` turns its state into a `Read<T>`:

| `phase` | Meaning |
| --- | --- |
| `checking` | Looking for a saved answer |
| `loading` | Nothing saved; waiting for GitLab |
| `failed` | An error and nothing to show |
| `ready` | Data and its `freshness`. `previous` means the data of the page or filter before this one |

Draw it with `ReadView`. It chooses between `loading`, `failed`, `empty` and the content. When a refresh fails, it keeps the content under a warning. `Freshness` returns the "saved at" or "refreshing" label.

Do not turn a failed read into an empty list.

For pages, use `usePagedRead` with `Pager`, or `useAccumulatedPages` or `usePageWindow` with `LoadMore`.

### Actions

An action is an object, run by `useAction().run` or `executeAction` (`src/components/useAction.ts`):

```ts
interface Action<T> {
  id: string
  run: () => Promise<T>
  confirm?: () => Promise<boolean>
  succeeded?: (result: T) => boolean
  applyToCache?: (result: T) => void
  invalidates?: () => void | Promise<void>
  done?: (result: T) => void
}
```

The fields run in this order: `confirm`, `run`, `succeeded`, `applyToCache`, `invalidates`, `done`. The action stops when `confirm` or `succeeded` returns false. It waits for `invalidates` when that returns a promise. Errors go to the caller.

`useAction` ignores a second call while the first runs, and gives `busy` and `active` for the buttons. Meanwhile it holds back an app update and warns before the window closes. For text that is not sent yet, use `useInputSafety`.

### Writes to GitLab

`useGitLabMutation` (`src/features/shared/useGitLabMutation.ts`) sends the writes to an MR.

- An MR has one lock. While a write is running or its result is unknown, another write is refused. A write that follows a reaction waits for it instead.
- When the result is not known, the status becomes `unknown` and the lock stays, even across a restart. Never send the write again from code.
- `useWriteVerification` reads the data again, and the reader then confirms the outcome. Finding the same text on GitLab does not prove that this write succeeded.
- Each kind of `GitLabAction` needs a label and a check in `reviewActions.ts`. The types require it.
- Writes to an MR the reader is not involved in ask for confirmation once more. In `MergeRequestDetail`, send a write through `runAction` or confirm it with `confirmWithOutsideNote`.
- `mergeView(...)` in `mergeActions.ts` decides what the merge controls show. `MergeRequestDetail` calls it once.

## Who owns state

| State | Owner |
| --- | --- |
| Which screen, MR, tab and list conditions | The URL, through `src/app/router` |
| Data from GitLab | The query cache, through `useGitLabQuery` |
| Display choices that outlive a session | `src/app/preferences` |
| An open MR: its data, approvals and writes | `MergeRequestController.ts` |
| An open diff: file, layout, search, tree, outline | `DiffSession.ts` |
| The chosen lines and opened gaps of one file | `DiffFile`, keyed by path |
| Text being written | `useComposerBuffer`, or `editorSession.ts` |

**Preferences.** Create one with `createPreference(name, schema, defaultValue, { scope: 'device' })`, or with `{ scope: 'account', account }`. Read and set it with `usePreference`. `schema` turns the saved string into a value, or `undefined` when it is not valid. Only `src/app/preferences/store.ts` touches `localStorage`. Never store credentials or GitLab data there.

**Review and diff.** `useReview()` gives the MR and its writes. `useReviewCommands()` gives the actions that a tab calls. `useDiffSession()` gives the shared choices of a diff. `MergeRequestChangesTab` holds the choices that outlive one diff, through the contexts in `diffViewPrefs.ts`.

**Editors.** `BufferedEditor` shows the Markdown editor, or a plain text area with `plain`. `useComposerBuffer` saves comments, replies, edits and drafts on the device. The hooks in `editorSession.ts` keep the MR description and merge message only in memory. An editor takes the focus with `requestFocus`, not `autoFocus`.

**Memoisation.** React Compiler memoises components. The build fails when it skips a function that is not marked `'use no memo'`.

## Component axes

The same prop means the same thing on every control. The full list is in [Target API of src/ui](base-ui-target-api.md#components).

| Axis | Values |
| --- | --- |
| `size` | `sm` or `md`. The default is `md` |
| `variant` of `Button` | `solid`, `outline`, `ghost` (default) or `text` |
| `tone` of `Button` | `primary`, `neutral`, `success` or `danger` |
| Value | `value` with `onValueChange` |
| On and off | `checked` with `onCheckedChange`; `pressed` with `onPressedChange` for a toggle |

- **Text.** The visible text is `children`. `label` is the accessible name of a control without visible text, such as `IconButton`.
- **Icons.** An icon has no size or colour prop. It uses the text colour. A slot sets `--icon-size` to a `--size-icon-*` token.
- **Tooltips.** `IconButton`, `ToggleGroupItem` and `FileButton` have a `tooltip` prop. Wrap any other control in `Tooltip`.
- **Toggle groups.** With `required`, one choice always stays. Without it, pressing the active choice again clears it.
- **Boxes placed at another element.** Use `Popover`, with `modal={false}` when it must not take the focus.
- **`className`** sets layout only: margins, width and the place in a grid or row.

Do not add a prop for one caller. Compose smaller parts instead.

## Diff view

`DiffViewer` in `src/features/mergeRequests` shows every diff: the changes of an MR, a commit and local changes.

**What is shown.** `FileDisplay` in `fileDisplay.ts` names it with one value:

- `unavailable`, with a reason
- `history` of a line
- `file`, as source, Markdown, HTML or an image
- `diff`, as lines (unified or split), Markdown, HTML or images

`displayFeatures(display)` says which tools apply: `wrap`, `ruler`, `toc` (the outline), `blame`, `comments`, `gaps` and `layout`. Add a new kind of display to this type and this table, not as a boolean beside them.

**Code rows.** `CodeGrid` and `CodeGrid.module.css` own the columns, the line colours and the markers of all code, including whole files and the excerpts beside comments. Do not build another table of code lines. Lines outside the view are not in the page, so `gridWidths` estimates the width when lines do not wrap.

**Colours.** `diffTokenStore.ts` holds the highlighted lines. A small first part is coloured on the page and the rest in a worker. The limits are in [Syntax highlighting](performance.md#syntax-highlighting).

## What the guard and lint enforce

Run `npm run design:guard` and `npm run lint`. `npm run build` includes the guard. No comment can exempt a line.

**In CSS** (`scripts/design-guard-css.mjs`):

- Spacing, radius, stacking, motion, easing, icon sizes and column widths use tokens. Heights and line heights are on the 4px grid.
- A width in a query is one of `widthThresholds`. Outside `src/ui`, use `@container`, not a width in `@media`.
- `overflow: auto` and `scroll` appear only in `src/ui/Scroll.module.css`.
- Outside `src/ui`, there are no borders, negative side margins, `--text-*` properties or font families.
- `position: sticky`, `position: fixed` and `--z-*` appear only in `src/ui` and in the files of `layerFiles`.
- `:focus-visible` and `prefers-reduced-motion` stay in the files named under [Tokens](#tokens).

**In TypeScript** (`scripts/design-guard.mjs`):

- No raw colours outside the token files, and no Japanese text outside `src/i18n`, fixtures, development pages and tests.
- No `fetch`, `XMLHttpRequest` or `WebSocket`.
- `localStorage`, `location`, `history`, `keydown` listeners and `useAutoUpdateSafety` stay in the modules that own them. Use the preferences, the router, the commands and `useAction` instead.
- `index.html` has no inline `<style>` or `<script>`.

**DOM access** (`scripts/design-guard-dom.mjs`). These APIs are allowed only in the files of the `allowed` map: `getBoundingClientRect`, `ResizeObserver`, `IntersectionObserver`, `querySelector`, `querySelectorAll`, `closest`, `requestAnimationFrame`, `setTimeout`, and pointer listeners on `window`. `event.target.closest(...)` is allowed everywhere. Tests are not checked. The same script rejects a JSX `style` outside `src/ui` without `cssVars` or `columnStyle`, and the props `sx`, `slots`, `slotProps`, `anchorEl` and `component`.

When the guard rejects one of these calls:

1. Look for a shared part that already does it: `scrollController`, `WindowedList`, `LoadMore`, `ResizeHandle`, `ScreenStack` or `Tooltip`.
2. If none fits, add the file to `allowed` with only the API it needs, and a comment that says why.
3. Never add an entry to wait for layout or focus.

**Not checked.** The guard does not see calls to `.focus()`, the cascade layer of a rule, imports between features or `:global` selectors. Keep `:global` for HTML that the app does not write itself, such as TipTap's and GitLab's.

## Open points

- Dragging the real window and the IME candidate window of Windows are not verified. Neither are the mouse side buttons in the packaged app. See [Navigation and keyboard](validation.md#navigation-and-keyboard) and [Integrated UI checks](validation.md#integrated-ui-checks).
- A forced shutdown of the packaged app during a live write is not tested. See [Review actions and input](validation.md#review-actions-and-input).
- In a paired measurement, returning to an MR used more renderer CPU and left more DOM nodes than in the earlier build. The cause is not isolated. See [the measurement](validation.md#stage-6-shared-scroll-controller-2026-12-18).
- The amount of code that is highlighted on the page before the worker takes over is not shown to be the best value. See [Positions and highlighting](validation.md#positions-and-highlighting).
