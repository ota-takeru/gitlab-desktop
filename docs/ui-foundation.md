# UI foundation: target design

Status: adopted on 2026-12-15, with the recommendation taken for each of D1 to D7. See the stage headings below for implementation status. A section can span several stages, so "implemented" is marked on a stage's subsection in [Order of work](#order-of-work), not on a section.

This document sets the target design for the foundations of the UI and the order in which to build them. Today the UI code carries many workarounds. It measures the DOM and writes the result back to CSS. It waits on timers. It finds another file's elements by `data-*` attributes. It passes the design guard with exemption marks (`grid-exempt`, `edge-exempt`, `row-exempt`). These workarounds come from eight foundations that the UI lacks. The design puts the eight in place first, so that the workarounds have nothing left to do.

| Missing foundation | Without it, the UI | Section |
| --- | --- | --- |
| Token axes and layout components | writes z-index, durations and width thresholds as raw values, and rewrites columns, scroll areas and 1px lines in each file | [Tokens](#tokens), [Layout components](#layout-components) |
| Screen skeleton | measures a header's height and hands it down in a CSS variable | [Screen skeleton](#screen-skeleton) |
| A model of items and positions | saves scroll positions as pixel distances and finds items by querying the DOM | [Items and positions](#items-and-positions) |
| Router and screen stack | reads `window.location` inside one large component and times screen changes with timers | [Router and screen stack](#router-and-screen-stack) |
| Command registry | handles keys in three separate systems and guesses which handler owns Escape | [Commands and keyboard](#commands-and-keyboard) |
| Types for async state and actions | branches by hand on loading, error and empty in each screen, and assembles each write by hand | [Async state and actions](#async-state-and-actions) |
| One owner for each piece of state | holds every tab's state in one component and reads `localStorage` from each file | [Who owns state](#who-owns-state) |
| Orthogonal axes and boundaries for components | gives one property, such as size, in several ways, and adds a prop for each single use | [Component axes](#component-axes), [Layers](#layers) |

[Diff view](#diff-view) applies these foundations to the largest screen.

The design had seven points for the repository owner to decide, D1 to D7. They are collected at the end, in [Decisions for the repository owner](#decisions-for-the-repository-owner), each with a recommendation and an alternative. On 2026-12-15 the owner chose the recommendation for all seven, so where a section says that a point depends on one of them, the recommendation is what applies. An implementer picks one stage in [Order of work](#order-of-work), which is also at the end. The subsection of that stage names what to build, when the stage is done, which guard and lint rules change, and which sections to read.

Each section from [Tokens](#tokens) to [Diff view](#diff-view) has the same parts. A "Depends on" line names the sections it relies on. "Today" gives the present workarounds. "Design" gives the types, components and rules. "What goes away" lists what is removed, and each line carries the stage that removes it. Some sections end with "Not verified", which says in which stage each point is checked and what replaces it if the answer is no.

Counts in this document were taken on 2026-12-14 in the working tree: HEAD `f93bfd1` with uncommitted changes in 73 files. They cover `src`, excluding four things: the tests, the development screens (`src/components/mock` and `src/pages`), the generated icons (`src/ui/icons`) and the messages (`src/i18n`). A count that includes the development screens says so. File lengths are from the same tree. The document names files, components and functions instead of line numbers, because the tree is changing.

Two development screens are named below. The mock app is `src/pages/MockApp.tsx`, opened at `#mock`. The UI catalog is `src/pages/UiCatalogPage.tsx`, opened at `#foundation/catalog`.

## How this document relates to the others

This document holds the foundation design. Three other documents hold rules that it will replace stage by stage. [Order of work](#order-of-work) says what every stage updates in them.

- [UI design](ui-design.md) describes screen behaviour. [Performance](performance.md#ui-implementation-limits) lists implementation limits and [Validation](validation.md) records measurements. The shared components section links back to this design.
- `docs/base-ui-target-api.md` describes the present API of `src/ui`. Once stage 7 has converted a component as [Component axes](#component-axes) describes, this document's rules take precedence for that component.
- `AGENTS.md` has the "UI consistency contract". The contract is rewritten as each stage lands.

## How the UI came to its present shape

The workarounds have three causes: the migration copied MUI, a guard keeps the rules instead of components, and the specification records implementation behaviour.

1. **The migration was measured against MUI.** `docs/base-ui-target-api.md` derived each component from what it replaces in MUI (its "Replaces" column). As a result, `src/ui` mentions MUI 95 times, and the following are copies of MUI:
   - sizes: 14px, 5px, 7px and `min-width: 64px`
   - layer numbers: 1300, 1400 and 1500
   - focus return: `src/ui/overlayPlace.ts` behaves as MUI's Modal does
   - the wait for a tab switch: a 300ms timer in `EmojiPicker.tsx`, described there as MUI's standard

   Of the 33 `grid-exempt` marks, 13 give "match MUI's spacing or position" as their reason. So do 6 of the 15 `edge-exempt` marks. This cause is behind principle P6 (follow Base UI's defaults) and decision D1 (whether to follow them). Stage 7 removes the copies.
2. **A guard keeps the rules, not components.** `scripts/design-guard-css.mjs` uses regular expressions to reject borders, negative side margins and some ways of writing `align-items`. Exemption marks let code through: 33 `grid-exempt`, 15 `edge-exempt` and 8 `row-exempt`. There is no component for a column, a scroll area, a surface or a divider. So `display: flex; flex-direction: column; gap` is written in 70 blocks across 36 files, and `min-width: 0` in 131 blocks across 54 files. All 8 `row-exempt` marks have the same reason: top alignment beside content that wraps. This cause is behind principle P5 (a rule is a component). Stage 2 brings in the components.
3. **Implementation behaviour is written as specification.** `docs/ui-design.md` holds the rules and implementation details in one document. Three examples of such details:
   - Diff rows are drawn 50 at a time.
   - Rows are emptied 0.4 seconds after scrolling stops.
   - The height of a discussion thread is estimated as the header's height plus 110px for each comment row.

   A workaround written this way becomes specification, and the document leaves no room to rebuild it. This cause is why stage 1 splits the documents.

## One example: from a notification to an unresolved thread

The example follows one action through today's code and through the target design. The user opens a merge request from a notification, then presses N to move to the next unresolved thread. The Target column shows the design after every stage has landed.

| Step | Today | Target | Specified in |
| --- | --- | --- | --- |
| 1. The hash is read | `ClientApp.tsx` reads the hash, puts `mr=` into the params and holds `noteFocus` in the parent's state | The pure function `parseLocation` returns a typed location: `{ place, mr: { projectId, iid, tab: 'discussion', note } }` | [Router and screen stack](#router-and-screen-stack) |
| 2. The screen is prepared | `KeepAlive` builds the merge request screen out of sight, and `ScreenReadiness` waits up to 1 second | `ScreenStack`, the one component that keeps and switches screens, creates the entry in the state `preparing`. The screen reports that it is ready through the hook `useScreenReady()`, and the entry becomes `entering` | [Router and screen stack](#router-and-screen-stack) |
| 3. The header is placed | `MergeRequestDetail.tsx` measures the header's height and writes a CSS variable on the ancestor `main` | `Screen`, the grid that every screen is built from, puts the header outside the body. Nothing is measured | [Screen skeleton](#screen-skeleton) |
| 4. The discussion is positioned | Four mechanisms set the position from pixel distances. A waiting thread is a box of estimated height, and threads mount one at a time | The `Scroll` of the Discussion tab, its scroll area component, restores the saved `ScrollAnchor`: the ID of an item and an offset. With no saved anchor, it restores the first unread comment | [Items and positions](#items-and-positions) |
| 5. N is pressed | A key layer in `MergeRequestDetail.tsx` takes the key. It finds the current position with `getBoundingClientRect`, looks up `[data-discussion-id]`, calls `scrollIntoView` and focuses `[data-note-id]` | A command registered with `useCommands` takes the key. It asks `ScrollController`, the object that a `Scroll` hands to its content, for `edgeItem()`. It then calls `reveal(id, { focus: true })` on the next unresolved thread | [Commands and keyboard](#commands-and-keyboard), [Items and positions](#items-and-positions) |

## Principles

Seven principles apply to every section. The sections refer to them as P1 to P7.

- **P1 Do not measure.** CSS layout (grid, container queries) decides positions and sizes. JS may measure the DOM and write the result back to CSS in two places only: a component of `src/ui`, and a module that a lint rule allows by name.
- **P2 Do not wait on time.** Code learns that another event has finished from that event's own event or state. Such events are a render, a focus move and the end of an animation. `setTimeout` and `requestAnimationFrame` do not stand in for completion. Two uses of time are not such stand-ins and stay: thinning out work, as when rows are emptied 0.4 seconds after scrolling stops, and an upper limit on a wait, as when a screen is prepared.
- **P3 The DOM is not an API.** Components talk through registries, stores and props. No code finds an element of another file by a `data-*` attribute or a class name.
- **P4 One owner for each piece of state.** No state is held twice as "the parent's if the parent has it, otherwise my own".
- **P5 A rule is a component.** A shape that must be kept becomes a component that can produce only that shape. The guard is used for one thing: stopping low-level means outside those components.
- **P6 Follow Base UI's defaults.** Remove overrides that only reproduce MUI behaviour. Keep the focus rules in [D1](#d1-what-changes-for-the-user) when one overlay opens another or has no trigger.
- **P7 Preserve behaviour during migration.** Before replacing a local handler, identify the user action it protects and the expected outcome. Check that outcome with the shared component before removing the handler. For deliberate changes such as D1, test the agreed new outcome.

## Layers

The code is divided into five layers. The boundary between `src/ui` and the rest is whether a piece knows about the app, not whether MUI had it.

| Layer | Place | Holds | Does not know |
| --- | --- | --- | --- |
| Tokens | `src/tokens.ts`, generated into `src/ui/tokens.css` | Values and roles | Components |
| Primitives | `src/ui` | Layout components, controls, overlays, scrolling, text | GitLab, screens, URLs |
| App foundation | `src/app` (new) | Router, screen stack, commands, preferences, shell and session. The shell (`src/app/shell`) is `AppFrame`, the sidebar, the status bar and the window's title bar. The session (`src/app/session`) is the state of the connection to GitLab, today's `ConnectionStatus`: `checking`, `disconnected`, `connected`, `error` or `unsupported` | The content of any one screen |
| Composite patterns | `src/components` | Shared components that know the app, such as `ListRow`, `PaneHeader`, `MarkdownEditor` and the new `ReadView`, which renders each phase of a read ([Async state and actions](#async-state-and-actions)) | Any one feature |
| Features | `src/features/*` | Screens and their state | The internals of other features |

To reach this, the following move:

- `Row` and `Bar` move to `src/ui` (stage 2). Today they are in `src/components/Row.tsx`, and their rules are in `src/ui/rows.ts`.
- `markdownBody` (`src/ui/markdownBody.ts`) moves to `src/components` (stage 2). So do `paneResults`, `delayedReveal`, `fadeIn` and `contentFadeIn` of `src/ui/pane.ts`.
- `MockText` in `src/ui/Text.tsx` is removed (stage 2).
- `alertPlace.module.css` and `place.module.css` are replaced by the layout components and removed (stage 2).
- `ClientApp.tsx` (1,180 lines) is split (stage 4). Its router, shell, screens, commands and session go to `src/app`. The rest becomes `features/settings/SettingsPage` and `features/mergeRequests/MergeRequestRoute`.
- `src/features/shared` is not a layer. Each of its modules moves, in the stage that rebuilds it, to the layer that fits what it knows: reads, writes and the protection before closing to `src/app`, and a hook that a composite pattern uses to `src/components`.

As today, the only app messages that `src/ui` may read are `common.ui.*`. Lint rules on imports keep the "Does not know" column for `src/ui`, `src/app` and `src/components`. Stages 2, 4 and 5 add them, as their subsections in [Order of work](#order-of-work) list.

## Tokens

Depends on: nothing.

`src/tokens.ts` becomes the only source of every shared value: colour roles, spacing, sizes, radii, layers, motion and width thresholds.

### Today

The tokens cover colour and type only. `tokens.css` has no z-index, duration, spacing, size, radius or threshold.

- z-index: 34 raw values in CSS, and 2 more inline in TS (`KeepAlive.tsx`, `useReorder.ts`).
- Durations: 17 different values. There are 6 easings. Of the 25 files with motion, 9 do not respond to `prefers-reduced-motion`. The other 16 each carry their own `@media` block for it.
- Width thresholds:

  | Where | Values |
  | --- | --- |
  | CSS `@media`, on the window width | 600, 900 and 1200, in 22 rules |
  | CSS `@container`, on the pane width | 960, 1168, 1200 |
  | JS | 1000 (the sidebar, in `ClientApp.tsx`); 848, 720 and 568 (`DiffViewer.tsx`) |

  The same 1200 is compared with the window width in Overview and Pipelines, and with the pane width in the discussion and ProjectOverview.
- State colours are made in each component: 31 uses of `color-mix` (24 in `src/ui`) and 11 branches on `:root[data-theme="dark"]`.
- The focus ring is written in 44 `:focus-visible` rules across 25 files. Their `outline-offset` runs from -3px to 2px.
- `--grid` is defined and never used.
- The canvas colour in `public/boot.css` and `theme-color` in `index.html` are neither generated nor checked.

### Design

`src/tokens.ts` is the only source. `npm run tokens:css` generates `tokens.css`, and `--check` compares the two. This mechanism stays and is extended. Stage 2 brings the canvas colour in `boot.css` and `theme-color` under it: each is generated or checked. Two colours do not follow the theme: `appBadgeColors` in `tokens.ts` and `theme-color`. They stay as named constants in `tokens.ts`.

Colour has two layers. The first is the values: one palette for each mode. The second is the roles:

| Role | Names |
| --- | --- |
| Surface | canvas, nav, list, surface, raised |
| Text | ink, body, muted, disabled |
| Line | subtle, default, strong |
| Tone, five variables for each tone | `--tone-fg`, `--tone-soft`, `--tone-line`, `--tone-solid`, `--tone-on` |
| State overlay | hover, selected, pressed |

The tones are neutral, primary, success, warning, danger, info and merged. D2 uses `danger` for errors and destructive actions. A component selects a tone with `data-tone` and reads only the generic `--tone-*` variables. Its CSS then contains no `color-mix` and no branch on the theme.

The roles and tones come in two steps. Stage 2 adds their variables to `tokens.css`, and no component reads them yet. Stage 7 makes the components read them, together with the `tone` prop of [Component axes](#component-axes). The colours can shift slightly, so this belongs to the stage that changes the look.

Stage 2 adds the other axes with the names and values below. The values are today's.

| Axis | Tokens and values |
| --- | --- |
| Spacing | `--space-line` 1 for frame adjustments, `--space-half` 2 for half steps, `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32 |
| Control height | `--size-control-sm` 24, `--size-control-md` 32, `--size-field-sm` 28, `--size-chip` 20, `--size-reaction` 28, `--size-tab` 40, `--size-tab-emoji` 36 |
| Icon size | `--size-icon-xs` 14, `--size-icon-sm` 16, `--size-icon-md` 18, `--size-icon-lg` 20, `--size-icon-xl` 24, `--size-icon-2xl` 32, `--size-icon-3xl` 40. These are the seven sizes that today's design guard allows. [Component axes](#component-axes) says how an icon gets one of them |
| Radius | `--radius-sm` 4, `--radius-md` 8. The guard also allows `0`, `inherit` and `50%` (a circle) written directly |
| Layer inside content | `--z-raised` 1, `--z-sticky` 2, `--z-pane-overlay` 3 |
| Layer of the app | `--z-nav-overlay` 1200, `--z-nav-controls` 1201, `--z-popup` 1300, `--z-toast` 1400, `--z-tooltip` 1500, and `--z-dev` 1501 for development |
| Motion | `--motion-fast` 100ms, `--motion-base` 160ms, `--motion-slow` 240ms |
| Easing | `--ease-*`. Six timing functions cover entry and fade, movement, continuous rotation, the spinner dash, celebration and cursor blinking |
| Column width | `--size-column-navigator` 240, `--size-column-side` 340, `--size-column-side-narrow` 280, `--size-column-blame` 72 |
| Width threshold | A named list of today's values: window widths 600, 900 and 1200, pane widths 960, 1168 and 1200, and the JS values 1000, 848, 720 and 568. The names are chosen during implementation |

Three axes need more than a new name for today's value:

- Layers: the two inline z-index values in TS read the tokens too.
- Motion: the duration of each CSS transition for a state change, 80 to 240ms today, moves to the nearest of the three steps. No duration shifts by more than 40ms. One transition is outside that range: the notched outline of `Field`, at 50ms. It keeps its value as a named duration until stage 7 rebuilds `Field`. An animation that is not a state change also keeps today's value as a named duration. These are the spinner, the highlight of a jump target, and the completion animation, which plays on the notice when approve, merge or publishing a review completes.
- Control height: today's dense fields are 28px, which `--size-field-sm` keeps.

Four rules go with the axes:

- Reduced motion is handled in one place from stage 2: `tokens.css` sets the durations to 0 under `prefers-reduced-motion`. A component has no `@media` of its own for it.
- The focus ring becomes one `:focus-visible` rule in `global.css` in stage 7. The rings differ today, so making them one changes the look.
- The thresholds are the named list in `tokens.ts`. A CSS custom property cannot be used in the condition of a media or container query, so CSS writes the px value itself. From stage 2, the design guard checks that each px value in `@media` and `@container` is in the list. JS imports the constants of the same list. No build tool is added.
- The pane width decides a layout, not the window width. Container queries on the pane width are already used in `ProjectOverview.module.css` and `DiscussionLayout.module.css`, and they become the standard. Stage 7 replaces the 22 `@media` rules on the window width with `@container` rules. The width at which a layout switches then moves by the width of the sidebar, so this belongs to the stage that changes the look. Stage 6 replaces the JS thresholds of the diff (848, 720 and 568) with `Split` and container queries. One threshold stays on the window width: the automatic collapse of the sidebar (1000), which the shell owns from stage 4.

`global.css` declares `@layer reset, tokens, ui, components, features;`, and each CSS Module puts its rules in its own layer. This removes the workarounds for specificity and import order: `:where()`, doubled class names, and the promise of `navItem` that "the module read later wins".

Decisions that touch this section: D2, the name of the tone for error and danger, and D5, the values of the look. D5 decides in stage 7 whether the 28px field becomes 24px, whether the 280px column becomes 340px, and whether the six easings become fewer. Both are in [Decisions for the repository owner](#decisions-for-the-repository-owner).

### What goes away

- Raw z-index values, durations and easings, in CSS and inline in TS (stage 2)
- The reduced-motion `@media` blocks of 16 files (stage 2)
- `--grid` (stage 2)
- The workarounds for specificity and import order, which `@layer` replaces (stage 2, if `@layer` can be used). "Not verified" below says what happens otherwise
- The JS width thresholds of the diff (stage 6)
- `color-mix` and theme branches in the CSS of components (stage 7)
- The 44 separate `:focus-visible` rules (stage 7)
- The 22 `@media` rules on the window width (stage 7)

### Not verified

Whether the oldest WebView2 that the app supports has `@layer`. Checked at the start of stage 2. If it does not, `@layer` is not used, and today's `:where()` goes on holding specificity down.

## Layout components

Depends on: [Tokens](#tokens).

`src/ui` gains the layout components below. A feature's CSS Module then keeps only the placement that is specific to its screen, such as a grid template.

### Today

The only layout components are the horizontal `Row` and `Bar`. `<Row>` is used 136 times. Everything else is written in each file:

- `display: flex` appears 168 times in 67 files outside `src/ui`.
- `position: sticky` (15 uses) and `overflow: auto` (30 uses) are each written on their own.
- A 1px frame is drawn four ways: `border` with `grid-exempt`, `frame()`, `panelFrame()` and a fieldset.
- `hairline()` is called 79 times in 39 files. It puts `position: relative` on the element and takes over its `::after`.
- Edge alignment has two systems. The first is `edgeRow` with `data-frameless` and `--edge-inset`. A frameless control is one drawn without a frame, such as a text button, an icon button or the tabs. The second is the `edge` prop of `IconButton`.
- `firstLine(role)` needs 20 hand-written classes.
- A card (frame, surface, radius and padding) is written again 4 times in shared components and 6 times in the merge request feature.
- There is no `VisuallyHidden`. The same clip rule is in 6 places.
- A fixed side column is sized in 4 places with three widths: 340, 340 and 280 on the right, and 240 on the left.
- Resizing is built twice, in `ColumnResizeHandle` and in the sidebar. The keys, the markup of the handle and saving the width are doubled. The drag is shared (`shared/resizeDrag.ts`).

### Design

| Component | What it decides |
| --- | --- |
| `Stack` | A vertical stack. `gap` is a spacing token. `divided` draws a divider between the children |
| `Row` | A horizontal row (today's `Row`). `gap` is a spacing token |
| `Bar` | The row at the edge of a pane, card or bar. It has `start` and `end` slots. It moves the control at the end of a slot outward by the `--edge-inset` that the control declares. This is the only edge alignment |
| `Media` | A leading icon, avatar or state mark beside text that wraps. The leading element is centred in a box as tall as the first line of the text. The box gets its height from the `lh` unit |
| `Surface` | The level of a surface, its radius, its frame and its padding. The frame does not move the rows inside |
| `Divider` | A divider on its own |
| `Scroll` | A scroll area. It holds `overflow`, `min-height: 0` and the treatment of the scrollbar. In stage 2 it hands out its scrolling element by context, which replaces `scrollContainerOf`. Stage 6 adds the `ScrollController` API of [Items and positions](#items-and-positions) |
| `Split` | Two or three columns. It holds the minimum, maximum and default width of each column and the `ResizeHandle`. It is a controlled component: the caller passes the widths and `onWidthChange`. A container query decides how the columns collapse when narrow |
| `ResizeHandle` | Changing a width by dragging and by the arrow, Home and End keys. During a drag it writes only a CSS variable, and it reports the new width on release. The shared drag of `resizeDrag.ts` moves inside it |
| `VisuallyHidden` | Text for screen readers only |

- The principle "a line is not part of a size" stays. The reason is that a border becomes 0.8px at 125% scaling and shifts the rows after it. Drawing a line is closed inside `Surface`, `Divider` and `Stack divided`, and a caller draws no line. One technique is chosen inside them. The condition is that rows do not shift at 100% and at 125% scaling. The technique is picked by trying it during implementation.
- `Split` does not save the widths. In stage 2, each caller keeps saving them the way it does today and passes them in. In stage 4, that saving moves to the preference store of [Who owns state](#who-owns-state).
- Column widths are the named tokens of [Tokens](#tokens): the navigator column, for a file list and similar content, and the two side columns on the right.

Decision that touches this section: D5, the values of the look, which include the column widths ([Decisions for the repository owner](#decisions-for-the-repository-owner)).

### What goes away

- Calls to `hairline`, `frame` and `panelFrame` of `lines.ts` from callers (stage 2)
- `firstLine` and `edgeRow` of `rows.ts`, and `data-frameless` (stage 2)
- The `edge` prop of `IconButton` (stage 2)
- `place.module.css` and `alertPlace.module.css` (stage 2)
- The rewrites of a card, which `Surface` replaces, and the 6 copies of the clip rule, which `VisuallyHidden` replaces (stage 2)
- The exemption marks outside `src/ui`. Those inside `src/ui` go in stage 7, as [Component axes](#component-axes) lists
  - Stage 2: the 7 `row-exempt` marks, and those of the 5 `edge-exempt` marks that the edge alignment of `Bar` replaces
  - Stage 7: the 10 `grid-exempt` marks, with the rule of 4px steps, and the rest of the `edge-exempt` marks. How the 5 divide between stages 2 and 7 is counted during implementation
- The doubled keys and handle markup of `ColumnResizeHandle` and the sidebar, which one `ResizeHandle` replaces (stage 2)
- The design guard's rules that these components replace, listed under stages 2 and 7 in [Order of work](#order-of-work)

### Not verified

- Whether the `lh` unit works in the target WebView2. Checked at the start of stage 2. If it does not, `Media` reads a line-height variable for each text role, with the values that `firstLine(role)` has today.
- Whether Base UI 1.9.0 has a splitter component. Checked at the start of stage 2. If it has one, `Split` uses it. If not, `Split` is built as this section describes.

## Screen skeleton

Depends on: [Layout components](#layout-components) for `Scroll` and `Split`, and from stage 6 [Items and positions](#items-and-positions) for `ScrollAnchor`.

Every screen is a grid whose header sits outside the scroll area. No code measures a header, and no sticky element is stacked under another by a height variable.

### Today

The scroll container belongs to the shell: `.mrScreen` in `ClientApp.module.css` has `overflow: auto`. The header of a merge request is `position: sticky` inside it. The following workarounds result:

- **Header height.** `MergeRequestDetail.tsx` measures the header with a `ResizeObserver` and writes `--detail-header-height` on the ancestor `main`. Merge requests that are kept share the container, so there is a guard: "do not write when the height is 0". The variable is read in six CSS Modules: `ClientApp.module.css` (as `scroll-padding-top`), `MarkdownEditor.module.css`, `DiffViewer.module.css`, `DiscussionLayout.module.css`, `DiscussionList.module.css` and `MergeRequestOverviewTab.module.css`. `ThreadOutline.tsx` reads it back with `getComputedStyle`. In all, 8 places in these 7 files depend on it. `DiffViewer.module.css` and `diffMaximize.module.css` reset it.
- **Tabs.** Four tabs share one scroll container. So `scrollTop` is saved and restored by hand for each tab, and corrected by the difference in header height.
- **Diff.** The diff has three nested scroll containers: the pane, the vertical body, and the horizontal area when wrapping is off. A stand-in horizontal scrollbar (`DiffScrollbar.tsx`) is synchronised in JS, and `--composer-sticky-top` is overridden. To find the element that scrolls, code needs `scrollContainerOf` (`shared/scrolling.ts`, used in 8 files) and `closest('main')` (4 places).
- **Heights.** Screens decide height in different ways. Changes uses flex and `--diff-panel-height`. The commit detail puts a box as tall as the window inside a pane that scrolls.
- **Window buttons.** `WindowTitleBar` is laid over the screen with absolute positioning. Each header avoids it with a `calc` on `--window-controls-width` (112px), in 3 files. The settings page and `PaneEmpty` have neither the avoidance nor a drag region.
- **Maximize.** It is built with `position: fixed; z-index: 1201`. `DiffViewer.tsx` holds it as "the parent's if the parent has it, otherwise my own".
- **Session.** What the app shows for each state of the session is decided in several places: `readClientLocation` and `ClientWorkspace` in `ClientApp.tsx`, and a `PaneEmpty` for "not connected" that is written 4 times.

### Design

```
AppFrame   grid: columns [sidebar | main area], rows [band auto | main area 1fr | status bar, 0 or 24px]
└ Screen   grid: rows [auto (header) | minmax(0, 1fr) (body)]
    header  outside the scroll area. Holds the TopBar slots: back, title, actions, the window buttons' column
    body    one or more Scroll. Each column of a Split has its own Scroll
```

`AppFrame` is the grid of the whole window. Its band is the place of the notice that asks for re-authentication, today's `Alert banner`. `Screen` is the grid of one screen: a header row and a body row. `TopBar` is the header's row of slots. The rules:

- **R1** Every screen is built with `Screen`. The header is outside the scroll area.
- **R2** Only `Scroll` writes `overflow: auto` or `overflow: scroll`.
- **R3** `position: sticky` has one use: keeping a heading at `top: 0` inside its own `Scroll`. No height variable is made to stack one sticky element under another component's sticky element.
- **R4** Each tab has its own body. Except for Changes (R7), each tab has its own body `Scroll`. Each body `Scroll` keeps its own `scrollTop`. From stage 6, the position is saved as a `ScrollAnchor`, an item and an offset, as [Items and positions](#items-and-positions) describes.
- **R5** `TopBar` reserves the width of the window buttons in the last column of its grid. Outside Tauri, in a browser, there are no window buttons, and that column is 0 wide. The empty part of the bar is the window's drag region. Every screen uses the same `TopBar`, including the settings page and the empty state.
- **R6** Maximize is a state of `AppFrame`. It is `maximized` in the shell's store, read and written through `useMaximize()` and put out as `data-maximized`. It collapses the sidebar's column and the row of the screen header. No other component holds it.
- **R7** The Changes tab passes `scroll={false}` to `Screen`. With this setting, `Screen` omits the body `Scroll`. See “Changes tab scrolling” in [UI design](ui-design.md) for how the panes scroll.

The shell decides what the session changes on screen. Stage 4 moves these decisions there.

- While the session is restored (`checking`), the main area shows the panel that waits for it, today's `RestoreSessionPanel`.
- While the app waits for re-authentication, the band shows the notice, and the main area shows an empty state.
- When the app is not connected, the router turns the location into the settings place, with `resolveLocation` of [Router and screen stack](#router-and-screen-stack). The four `PaneEmpty` copies become this one place.

### What goes away

- `--detail-header-height`: its measurement, the 8 places that depend on it, and the 2 resets (stage 3)
- `--composer-sticky-top` and `--diff-panel-height` (stage 3)
- Saving `scrollTop` for each tab in `MergeRequestDetail.tsx` (stage 3)
- `DiffScrollbar`, if vertical and horizontal scrolling fit in one container (stage 3). "Not verified" below says what happens otherwise
- `scrollContainerOf` and `closest('main')` (stage 3)
- The `calc` expressions on `--window-controls-width` (stage 3)
- The `fixed` position and the z-index in `diffMaximize.module.css`, and the "parent's or own" maximize of `DiffViewer.tsx` (stage 3)
- Passing `statusBarHeight` as a TS constant (stage 3)
- The 12 rewrites of a vertical flex box that fills a pane, which `Screen` replaces (stage 3)
- The 4 `PaneEmpty` copies for "not connected", and the session decisions spread over `readClientLocation` and `ClientWorkspace` (stage 4)

### Stage 3 checks

[WebView2 checks](validation.md#screen-skeleton) confirmed that one container can keep its horizontal scrollbar while the ruler replaces the vertical one. The diff now uses a single Scroll. A hidden tab retained its position. Scroll also restores the vertical offset when memory pressure discards a tab body.

## Items and positions

Depends on: [Layout components](#layout-components) for `Scroll`, and [Screen skeleton](#screen-skeleton) for the scrolling rules for tabs (R4 and R7).

A scroll area uses one API to reveal an item and to save its position relative to a visible edge. Vertical lists use the top edge. The horizontal commit row uses the right edge.

### Today

No API answers those two questions, so each place queries the DOM and measures.

- Seven systems save and restore a scroll position. The browser's scroll anchoring is not used.

  | What is saved | Files |
  | --- | --- |
  | The position of each tab of the merge request detail | `MergeRequestDetail.tsx`, `composerBuffers.ts` |
  | The anchor of the discussion | `discussionScroll.ts` |
  | The top of a file, and maximize, in the diff | `DiffViewer.tsx` |
  | The whole-file view | `FullFileView.tsx` |
  | The comment editor, pinned right after a post | `MergeRequestDetail.tsx` |
  | The mode switch of the editor | `MarkdownEditor.tsx` |
  | The horizontal position of the commit row | `MergeRequestChangesTab.tsx` |

- "The first visible element" is computed by hand in 5 places: `DiffViewer.tsx`, `diffShared.tsx`, `discussionScroll.ts`, `DiffOverviewRuler.tsx` and `MergeRequestDetail.tsx`. In the diff, "the row at the top" and "move to a row" are written in 12 places.
- 14 sets of files work together through a `data-*` attribute. Examples are `data-note-id`, `data-discussion-id`, `data-diff-thread`, `data-file-anchor`, `data-line-index`, `data-line-action` and `data-composer`. About 70% of the selectors that search the DOM use `data-*`.
- Windowing, which means drawing only the items near the view, is hand-built twice:
  - Diff (`DiffRows.tsx`, `DiffViewer.tsx`): rows are grouped in pieces of 50. Two `IntersectionObserver`s draw only the nearby pieces. A piece is emptied 0.4 seconds after scrolling stops. Measured heights are kept. `keepRows` forces 7 kinds of row to be drawn so that DOM searches find them.
  - Discussion: a box stands for a waiting thread (`DeferredThread.tsx`), with an estimated height. Threads mount one at a time (`threadRevealQueue.ts`). `content-visibility` is switched on two animation frames after every thread is mounted (`DiscussionList.tsx`).
  - The whole-file view pages by 1,000 lines instead.
- In the discussion, four mechanisms keep the position side by side:
  - the anchor at the top
  - holding the position on opening
  - restoring `scrollTop` on collapsing
  - pinning the comment editor while a comment is sent
- The sentinel that loads more (an `IntersectionObserver`) exists in nearly the same form in 3 places: `MergeRequestList.tsx`, `NotificationPanel.tsx` and `MergeRequestChangesTab.tsx`.

### Design

There is one type for a position:

```ts
type ScrollAnchor = { id: string; edge: 'top' | 'right'; offset: number }
```

`id` identifies the item at the reference edge of the viewport. Measure `offset` in pixels from that edge to the matching edge of the item, positive inwards. For a vertical list use `item.top - viewport.top`. For the commit row use `viewport.right - item.right`. An item clipped at the reference edge has a negative offset. The commit row opens at the newest commit on the right. When older commits load on the left, restore the same commit at the same offset.

From stage 6, `Scroll` hands out a `ScrollController`, the object through which content asks about items and positions:

- `register(id, element)`: an item registers itself.
- `reveal(id, { align, focus })`: moves the item into view. An item that is not drawn yet is drawn first, then moved to.
- `edgeItem(): ScrollAnchor | null`: the item at the reference edge of this scroll area.
- `hold(anchor)` and `release()`: keep that item at the same position while content is added or removed.
- `save(): ScrollAnchor | null` and `restore(anchor)`: save and restore a position.

Three more parts build on it:

- `WindowedList` is the one windowing component. It is connected to `ScrollController`, so `reveal` makes it draw an item that is not drawn yet. The diff rows use it, with a piece of 50 rows as one item. The whole-file view uses it. Whether the discussion threads use it is decision D3. It takes three arguments:
  - the items in order
  - a height estimate, which the measured height replaces
  - the items that are always drawn. The caller names them: for example, a row with an open comment editor, or the row that a search has selected

  Two of today's behaviours become defaults of the component. A piece is emptied 0.4 seconds after scrolling stops. An item that holds focus or a selection stays drawn without being named. The second was added after the measurement below and is kept as today's behaviour.

  The diff builds an index from each logical line ID (file, old or new side, line number) to its display row and 50-row block before mounting rows. In split mode two IDs can share a display row. Rebuild the index when the layout or visible rows change. For a jump or restore, resolve the ID in the current index, ask `WindowedList` to draw the block, then align the registered line and apply any requested focus. Keep the target pinned until alignment completes. Save the logical ID so a layout switch can restore the same line.
- `LoadMore` is one component for the sentinel that loads more and for the "Load more" row (stage 5).
- Only `reveal` and `edgeItem` are used for the following: moving with N and P, the outline, the table of contents, the overview ruler, jumping to the target of a link, and moving to a search hit.

`data-*` attributes may stay as hooks for tests and for states in CSS. JS in another file does not use them to find elements.

Windowing the diff stays. Five measurement runs support it: DOM nodes, the JS heap and the time to return to the list all went down. `docs/validation.md` records them under "Rendering only the diff rows near the view". In the same five runs, main-thread CPU while scrolling went up. This design accepts that as the cost of windowing. Stage 6 measures again by the same procedure. It passes when no item that the five runs claim as a difference has got worse.

Decision that touches this section: D3, whether the discussion list goes on `WindowedList` ([Decisions for the repository owner](#decisions-for-the-repository-owner)).

### What goes away

- Six of the seven systems that save and restore a position (stage 6). The seventh, the position of each tab, goes in stage 3, as [Screen skeleton](#screen-skeleton) lists
- The five hand computations of the first visible element (stage 6)
- `keepRows`, which exists so that DOM searches find rows (stage 6)
- `DeferredThread`, `threadRevealQueue` and the formula in `DiscussionList.tsx` that estimates the height of a thread (stage 6). If D3 puts the discussion on `WindowedList`, the estimate stays as its argument
- The four mechanisms that keep the position in the discussion, and most of the position arithmetic in `discussionScroll.ts`. `hold` and `release` replace them (stage 6)
- The paging of the whole-file view (stage 6)
- Following the view by hand: `elementsFromPoint` in `DiffViewer.tsx`, `MutationObserver` and `requestAnimationFrame` in `DiffOverviewRuler.tsx`, and `requestAnimationFrame` in `DiffOutlineList.tsx` (stage 6)
- Finding another file's elements by `data-*`. This ends by stage 6, when lint ties `querySelector` and `closest` to named modules. The 14 sets are listed during implementation
- Two of the three copies of the sentinel (stage 5)

### Not verified

D3 used the [Discussion opening trial](validation.md#windowed-discussion-opening) to choose `WindowedList`. Each thread supplies a stable ID and an estimated height.

## Router and screen stack

Depends on: [Screen skeleton](#screen-skeleton) for `AppFrame` and `Screen`, and [Layers](#layers) for `src/app`.

The location is one typed value held by a router in `src/app`, and one component keeps and switches every screen.

### Today

The router is embedded in `ClientWorkspace` in `ClientApp.tsx`.

- **Route.** A route is a union of strings (`ClientRoute`), and its params are a `Record<string, string>`. `window.location` is read again on each render and inside callbacks. Conditions on the route are repeated in 6 places. `App.tsx` has another subscription to the hash.
- **Entries from outside.** `shared/gitlabPageLocation.ts` defines routes separately, to turn a GitLab URL into a route. Three callers use it: deep links (`useDeepLinks.ts`), links in Markdown (`useOpenMarkdownLink.ts`) and the dialog that opens a merge request (`OpenMergeRequestDialog.tsx`).
- **Back.** The depth of Back is counted by hand in `history.state`. The side button of the mouse is raced against `popstate` with a 50ms timer.
- **List conditions.** They have two owners: the URL and the internal state of the list. `listMount` and `listEmittedKey` decide whether to remount the list or only rewrite the URL.
- **Showing a click at once.** A separate system does this (`shownPlace.ts`, `ShownPlaceProvider.tsx`, `LocationTabs.tsx`). It exists because the location is state of the parent that renders every screen.
- **Focus after Ctrl+K.** It is passed through four steps: reserve, take on mount, focus on show, settle (`useFocusSearchShortcut.ts`).
- **Screen changes built on time.** `KeepAlive.tsx` waits 500ms and checks `getAnimations` again. `ScreenReadiness.tsx` waits up to 1000ms and treats "no hold for one frame" as ready. A hold is a read inside the screen that asks the screen to wait out of sight until its data has arrived. The lists and the merge request are siblings in separate `KeepAlive`s, and the parent arranges for the lists to lie underneath (`listsUnder` in `ClientApp.module.css`).
- **A detail over a list.** The list is kept while a detail lies over it. `KeepAlive` does this in 3 places: two in `ClientApp.tsx` and one in `MergeRequestDetail.tsx`. `display: none` in CSS does it in three modules: `ClientApp.module.css`, `CommitHistory.module.css` and `CodeBrowser.module.css`.
- **Avoiding renders by hand.** `setState` during render in 5 places, `memo` with `renderKey`, the render prop `AutoInstallAllowed`, and selectors passed as JSON strings.
- **Page of a list.** It is held three ways: a module-level Map (`projects/listState.ts`), `useState`, and the URL.
- **Error boundaries.** `AppErrorBoundary` is used three times: once around the whole app, once around the list pane and once around the merge request pane. Its fallback screen writes `window.location.hash` directly.

### Design

A `Place` is where the user is in the app. A `Location` is a place, plus the merge request that is open over it if there is one.

```ts
type Place =
  | { kind: 'mrList'; conditions: MrConditions }
  | { kind: 'projects'; conditions: ProjectConditions }
  | { kind: 'project'; projectId: string; tab: 'overview' | 'mrs' | 'history' | 'code' | 'branches'; /* the position inside each tab */ }
  | { kind: 'user'; username: string; tab: 'mrs' | 'projects' }
  | { kind: 'settings' }

/** A merge request opens over a place. */
type Location = { place: Place; mr?: { projectId: string; iid: string; tab?: MrTab; note?: string } }
```

Three of these types exist today under other names. `MrConditions` is today's `AppliedSearch` (`mergeRequestSearch.ts`), and the pure functions of that file stay. `ProjectConditions` is today's `ProjectFilterValues` (`projects/projectFilters.ts`). `MrTab` is today's `ReviewTab` (`MergeRequestDetail.tsx`). The position inside each tab of `project` is today's hash params, the ones that `readClientLocation` reads, typed for each tab. The fields are copied from today's params during implementation.

- **Parsing.** `parseLocation(hash)` and `formatLocation(location)` are pure functions. Old forms of the hash, such as `#client/mr?...` and `#client/todos`, are translated only inside `parseLocation`. The UI catalog goes through the same subscription.
- **Session.** The pure function `resolveLocation(location, session)` turns a location into the settings place when the app is not connected. [Screen skeleton](#screen-skeleton) says what the shell shows for the other states of the session.
- **GitLab URLs.** `locationFromGitLabUrl(url)` makes a `Location` from a GitLab URL. It is part of the router and replaces `shared/gitlabPageLocation.ts`. Deep links, links in Markdown and the dialog that opens a merge request call it and then `navigate`.
- **Store.** The router's store holds `{ committed, pending }`. `pending` is the location that the user last asked for. `committed` is the location that the screens render. The store offers `navigate(location, { replace?, focus? })` and `back()`. The depth of Back, the mouse button, `pushState` and `replaceState` are closed inside the router. The 50ms timer for the side button of the mouse stays, in one place inside the router.
- **Selected state.** The sidebar and the tabs show what is selected with `useIsSelected(place)`, which reads `pending`. So the mark appears at the click. A screen renders `committed` in a transition.
- **List conditions.** Only the URL holds them, and a list is a controlled component. The identity of a screen is its kind and its target. The conditions are not part of the key. The page is in the URL too.
- **Focus.** `focus` is an intent: what to focus when the navigation ends. It names the search field, a row or a heading. It is handed over once, when the screen becomes the shown one.
- **Headers.** Each screen has its own header and tabs. Today `ClientApp.tsx` assembles `navigation` and passes it down. Once `ClientApp.tsx` is split, each screen subscribes to the stores it needs, and the render prop `AutoInstallAllowed` and the JSON-string selectors have no use.

`ScreenStack` is the one component that keeps screens and switches between them. It replaces `KeepAlive.tsx`, `ScreenReadiness.tsx` and `screenActive.ts`. Like them, it is built on React's `Activity`, which stops the effects of a hidden screen.

- The lists and the merge request are entries of the same stack. The tabs of a merge request, the commit detail and the file view of the code browser use the same component.
- An entry has one of five states. The state is put out as `data-state`, and CSS owns the fade.

  | State | Meaning | Leaves the state when |
  | --- | --- | --- |
  | `preparing` | Being built out of sight | The screen reports through `useScreenReady()` that it is ready, or the time limit passes. It becomes `entering` |
  | `entering` | Fading in | The current entry becomes `active` when the fade finishes or is cancelled. If no fade starts, it becomes `active` immediately |
  | `active` | Shown | A merge request opens over it. It becomes `covered`. Or another location is committed and the entry is no longer shown. It becomes `hidden` |
  | `covered` | Under an open merge request | That merge request closes. It becomes `active`. Or the entry is no longer shown. It becomes `hidden` |
  | `hidden` | Not shown but kept: another place, or a merge request that stays as a tab. Its effects are stopped | The user returns to it. A prepared entry becomes `entering`. An interrupted preparation starts again in `preparing`. Or it is dropped, once the kept entries exceed the limit |

- Each navigation, including Back, owns its readiness, timeout, fade and focus callbacks. A newer request invalidates all four for the previous request, even on a return to the same entry. Discard superseded preparation or return the entry to `hidden` and prepare it again before reuse. Cancel an interrupted fade and keep the last shown screen available until its replacement can take over. Late callbacks cannot change the current screen or move focus.
- On entry, check whether a fade actually started. With reduced motion or a hidden parent there may be no completion event. Only the current navigation can activate the entry and deliver its focus intent once.
- The stack sets `inert` and `aria-hidden` on an entry that is `preparing`, `covered` or `hidden`. A screen learns whether it is the shown one through `useScreenActive()`.
- The idea of today's hold stays: a read can keep the screen in `preparing`. The time limit is one argument of the stack.
- How many screens are kept, and what happens under memory pressure, are arguments of the stack. See [Retained screens and transitions](performance.md#retained-screens-and-transitions) for the current limits.
- An error boundary wraps each entry of the stack, and one more sits outside `AppFrame`. The fallback screen calls `navigate` and does not write `window.location.hash`.

### What goes away

- `ClientRoute`, the `Record<string, string>` params and the 6 repeated conditions on the route (stage 4)
- `shared/gitlabPageLocation.ts` (stage 4)
- `shownPlace.ts` and `ShownPlaceProvider` (stage 4)
- `listMount` and `listEmittedKey` (stage 4)
- The four steps of `useFocusSearchShortcut.ts` (stage 4)
- `KeepAlive.tsx`, `ScreenReadiness.tsx` and `screenActive.ts`, with their timing checks, and `listsUnder` (stage 4)
- The `display: none` rules that keep a list under a detail, in the three CSS Modules (stage 4)
- `projects/listState.ts` (stage 4)
- The separate subscription in `App.tsx` (stage 4)
- `setState` during render, `renderKey`, the render prop `AutoInstallAllowed` and the JSON-string selectors (stage 4)
- The direct write to `window.location.hash` in `AppErrorBoundary` (stage 4)

### Stage 4 checks

The router uses the History API and keeps the 50 ms mouse side-button fallback. The stack waits for CSS animations. See [Navigation and keyboard](validation.md#navigation-and-keyboard) for the WebView2 probe and the remaining checks in Tauri.

## Commands and keyboard

Depends on: [Router and screen stack](#router-and-screen-stack) for `navigate`, [Items and positions](#items-and-positions) for `reveal`, and [Layout components](#layout-components) for `ResizeHandle`.

Keys go through one registry of commands, and Escape goes to one stack of things that can be dismissed.

### Today

- Keys are handled in three systems. The first is the key layers (`shared/keyMap.tsx`, `keyLayers.ts`), used in 6 places. The second is `onKeyDown` on single elements: 55 lines in 24 files. The third is `isInsideControlGroup` (`lib/eventTargets.ts`), which guesses the priority of Escape from DOM selectors.
- Escape is handled in 13 places: 5 through the layers and 8 in an element's `onKeyDown`. One of the 8 is `src/ui/Combobox.tsx`, which overrides Base UI. The priority is decided six ways: the depth of the layer, `defaultPrevented`, `closest`, `preventDefault`, `stopPropagation` and `isEditableTarget`.
- j and k are implemented three times: in `ClientApp.tsx`, in `listRowFocus.ts` and in `CommitDetail.tsx`. Moving between rows walks the DOM. `listRows.ts` and `listRowFocus.ts` do it with `querySelectorAll`, `compareDocumentPosition`, `closest('[inert]')` and `.click()`.
- Moving with the arrow keys has 8 implementations: row lists, search suggestions, reordering, history, selecting a range of rows, column width, sidebar width and mention suggestions.
- Five files each check `isComposing`, so that a key pressed during IME composition is left alone: `keyMap.tsx`, `ConditionSearchField.tsx`, `EmojiPicker.tsx`, `MarkdownEditor.tsx` and `MergeRequestActions.tsx`.
- The shortcut list (`KeyboardShortcutsDialog.tsx`) is a separate static array. Nothing keeps it in step with what is registered.
- Returning focus is written by hand in 6 places: `Menu.tsx`, `Popover.tsx`, `overlayPlace.ts`, `MergeRequestDetail.tsx`, `DiscussionList.tsx` and `DraftList.tsx`.
- About 10 places override Base UI's behaviour. Four examples:
  - Escape in `Combobox`
  - where focus returns after `Menu` and `Popover`
  - `overlayPlace.ts`
  - pressing a `ToggleGroup` item again
- Four drags other than resizing each handle the pointer themselves: reordering (`useReorder.ts`), the thumb of the overview ruler, the commit range and the range of rows.

### Design

The command registry is one hook:

```ts
useCommands(scope, [{ id, keys, when?, run, label, group }])
```

A scope is the part of the component tree that registers the commands: a screen, a pane or a dialog. Scopes nest along the React tree, and context decides the nesting. After the composition check below, a key is offered in one order, which keeps the idea of priority of today's layers:

1. An element that handles the key itself and marks it `defaultPrevented`, such as a Base UI popup. The registry does not handle that key.
2. The innermost scope that contains the focus.
3. The scopes outside it, from the inside out. At the same depth, the one registered later comes first.

The registry and input handlers share a predicate that reads `isComposing` from the native event. Each checks it before acting. During conversion, leave Enter, arrows and Escape to the IME. In particular, skip title saves, search and mention selection, editor shortcuts and emoji selection. Where Base UI would handle the event itself, suppress its handler without cancelling the IME's default action. Outside composition, text inputs handle their own keys. Only an unhandled Escape passes from a text input to the registry. Shortcuts marked `everywhere` in `shortcuts.ts`, the keys of the code search, also pass, from an overlay too.

The other parts:

- **Dismissing.** `useDismiss(onDismiss, { when })` puts something on a stack of things that can be dismissed. Only the topmost one takes Escape. Leaving maximize, closing a panel, cancelling a range selection and going back a screen all go on this stack. A Base UI popup handles Escape itself, and a key that is already handled (`defaultPrevented`) does not reach the stack.
- **Shortcut list.** It is generated from the registry.
- **Moving in a list.** One hook, `useRovingList(items, activeId)`, works on a model of the items and the current item. It does not walk the DOM. It replaces today's `useListNavigation` in `listRows.ts`, which takes no argument and walks the DOM. Row lists, search suggestions, the steps of the history and mention suggestions use it. j and k become one command, registered by a list that uses `useRovingList`.
- **The other arrow keys.** Column width and sidebar width belong to `ResizeHandle`. Reordering and selecting a range of rows stay inside their features.
- **Drags other than resizing.** This design does not cover the four drags. They stay inside their features. From stage 6, their pointer and mouse listeners on `window` sit in modules that lint allows by name.
- **Moving and returning focus.** There is one way for each case:

  | Case | How focus moves |
  | --- | --- |
  | Across screens | The `focus` option of `navigate`, in [Router and screen stack](#router-and-screen-stack) |
  | An overlay with a trigger | Base UI's default: focus returns to the element that opened it |
  | A menu item opens a dialog | The dialog owns focus from opening until dismissal. Suppress the menu's focus return. On dismissal return focus to the original menu trigger if it still exists, otherwise to the caller's fallback |
  | An overlay without a trigger | The caller passes a ref to the element that focus returns to |
  | A jump inside a screen | `ScrollController.reveal(id, { focus: true })` |

[D1](#d1-what-changes-for-the-user) lists the stage 7 changes to Escape, focus and selecting a toggle again. The dialog handoff takes precedence over the ordinary trigger rule.

### What goes away

- The key layers as a separate system (`shared/keyMap.tsx`, `keyLayers.ts`). The registry takes over and keeps their idea of priority (stage 4)
- The 7 places in the features that handle Escape on an element (stage 4). The eighth, in `src/ui/Combobox.tsx`, goes in stage 7 under D1
- `isInsideControlGroup` (stage 4)
- Walking the DOM in `listRows.ts` and `listRowFocus.ts`, and today's `useListNavigation` (stage 4)
- The three implementations of j and k (stage 4)
- The separate arrow-key implementations for row lists, search suggestions, the history and mention suggestions (stage 4), and for column width and sidebar width (stage 2)
- Separate definitions of the IME check. The registry and local input handlers use the same predicate (stage 4)
- The static array of `KeyboardShortcutsDialog` (stage 4)
- The hand-written focus returns in `MergeRequestDetail.tsx`, `DiscussionList.tsx` and `DraftList.tsx` (stage 4)

### Not verified

Whether Base UI 1.9.0 has a component for moving in a list. Checked at the start of stage 4. If it has one, `useRovingList` uses it. If not, the hook is built as this section describes.

## Async state and actions

Depends on: [Who owns state](#who-owns-state) for `MergeRequestController` and `BufferedEditor`, [Items and positions](#items-and-positions) for `LoadMore`, and [Layers](#layers) for `src/components`.

A read has one type and one component that renders it. A write is one row in a table of actions, run by one executor.

### Today

Reads:

- `GitLabQueryState` (`shared/useGitLabQuery.ts`) is a set of booleans that do not exclude each other: `loading`, `checkingSavedData`, `refreshing`, `previous`, `stale` and `error`. No shared component renders it.
- The same choice is written by hand in 10 or more places in the merge request feature, and in 9 places in projects, users and `ClientApp.tsx`. The choice is: an error without data shows an error, an error with data shows a warning, loading shows a placeholder, and an empty result shows a text.
- Freshness (saved data, refreshing) is rendered 6 times. The skeleton has 2 copies. "Do not show it for an instant" has two methods: the 100ms timer of `useFadeAfterLoading.ts` and `delayedReveal` in CSS.
- Paging has 4 implementations: `useDiscussionWindow.tsx`, `useLaterGitLabPages`, a child that reports to state above it, and `draftPage`. `Pager`, the control for the previous and next page of the server, is used by 5 screens.

Writes:

- Each action assembles "confirm, write, reload" itself.
- A write to a merge request is confirmed once more when the user is not its author, an assignee or a reviewer. The app calls such a user an outsider. `MergeRequestDetail.tsx` has three paths for this:
  - A write with no confirmation of its own gets a separate confirmation for an outsider (`confirmOutsideWrite`).
  - A write with its own confirmation gets a note for an outsider added to that confirmation (`withOutsideNote`).
  - A third path adds the note and then sets a flag in a ref (`confirmWithOutsideNote`, `outsideAcknowledged`). The flag silences the separate confirmation that follows, so that an outsider is not asked twice.
- Checking a write with an unknown result is a `switch` of 30 cases. The display names are another `switch` over the same union.
- One sequence is written in 23 places in the merge request feature: a busy flag is set, the work runs in `withCleanup`, and the flag is set back. The flags have different names, such as `setSaving`, `setSubmitting`, `setSending` and `setUploading`.
- The result of an action is held in `useState` strings. `ConnectionView.tsx` has 13 of them. The other writes outside merge requests also hold their state in `useState` of their own component: `CacheSettings`, `WorkspaceSettings.tsx` and `UpdatePanel.tsx`.
- What shows right after a write is done three ways: `savedEdit` in `NoteItem`, `savedEdits` in `DraftList`, and rewriting the cache.
- "State to buttons" is a nested ternary in 3 places: `MergeRequestActions.tsx`, `MergeRequestDetail.tsx` and `MergePanel.tsx`. `mergeReadiness` is computed 4 times. `MergePanel` hands its writes to `MergeRequestActions` in the header through an imperative handle.
- The progress of a rebase uses `setTimeout` and a counter in state. The pipeline already uses `refetchInterval`.
- Unsent input and a write in flight are protected before the window closes or the app updates itself (`shared/AutoUpdateSafety.tsx`, `components/WindowCloseProtection.tsx`, `lib/windowSafety.ts`). Features call `useAutoUpdateSafety` directly in 5 places.

### Design

A read is normalised into a discriminated union. It is derived from what `useGitLabQuery` returns. Fetching does not change: `useGitLabQuery` stays cache-first and returns a snapshot and an error together.

```ts
type Read<T> =
  | { phase: 'checking' }          // checking the saved data
  | { phase: 'loading' }
  | { phase: 'failed'; error: GitLabCommandError }
  | { phase: 'ready'; data: T; freshness: ReadFreshness; previous: boolean }
type ReadFreshness = {
  fetchedAt: string | null
  stale: boolean
  refresh: { phase: 'idle' } | { phase: 'refreshing' } | { phase: 'failed'; error: GitLabCommandError }
}
```

Shared components in `src/components` render it:

- `ReadView` shows a placeholder for `checking` and `loading`, an error for `failed`, and the content for `ready`. The caller says whether the content is empty with `isEmpty`, and passes what to show then as `empty`. A failed refresh is one warning above the content. `ReadView` holds the one placeholder and the one way of "do not show it for an instant", which is `delayedReveal` in CSS. The fallback of a `lazy` component uses the same placeholder.
- `Freshness` keeps the saved time visible when stale data is refreshing or a refresh fails. If no timestamp is available, show the saved-data label alone. Disable refresh while the request runs and enable it again on failure. Keep the data visible alongside the warning from `ReadView`. A successful refresh replaces the data and timestamp and clears the warning.
- `ReadView` and `Freshness` announce through the `announcement` of `PaneStatus`, the one-line count and freshness of a pane. The other `aria-live` regions stay as today. This design does not rebuild them.
- The hook `usePagedRead` does the paging in both forms: one page at a time with `Pager`, where the page is in the URL, and accumulating pages with `LoadMore`. `Pager` stays. Reading the discussion "from the latest page" is a constraint of GitLab, so the pure function `discussionWindowOf` stays. Three places divide by a count of lines or items and are outside this design: 500 lines in `JobLog.tsx`, 600 lines in `DiffGap.tsx` and 50 replies.

A write is a row in a table of actions, and one executor runs it:

```ts
defineAction({ id, label, confirm?, run, invalidates, verify?, applyToCache?, done? })
const { run, busy } = useAction(approve)
```

The table is not for merge requests only. The writes of the settings, the connection and the update (`CacheSettings`, `ConnectionView.tsx`, `WorkspaceSettings.tsx`, `UpdatePanel.tsx`) use the same table and executor. The executor is built on today's `shared/useGitLabMutation.ts`, which holds the state and the lock of a write. The idea of locking after a write with an unknown result stays.

The executor does the following in one sequence. The table says which field of an action each step reads.

| Step | What the executor does | Field of the action |
| --- | --- | --- |
| 1 | It confirms. For an outsider it adds the note, once | `confirm`, the content of the confirmation dialog. Without it there is no confirmation, except that an outsider is asked to confirm with the note alone, as today |
| 2 | It takes the write lock | none |
| 3 | It runs the action | `run`, the write to GitLab |
| 4 | It applies the result to the cache | `applyToCache` |
| 5 | It reloads | `invalidates`, the reads to load again |
| 6 | It notifies | `done`, the notice shown when the action has finished |
| Unknown outcome after step 3 | Suspend steps 4 to 6, retain the receipt and lock, and check the outcome if possible | Optional `verify` reads the latest state. It may confirm success, confirm failure or leave the outcome unknown |

`label` is the name of the action in the confirmation and in the display of an unknown result.

**Recovering an uncertain write.** Never resend the write automatically. Restore unresolved receipts and their locks before enabling writes after restart. If loading receipts fails, keep affected writes blocked and offer to reload the receipts. Clearing fetched data or draft text leaves receipts intact.

- If verification confirms success, refresh the affected reads and report success. If it confirms failure, show the error.
- If verification is unavailable, fails or is inconclusive, keep the lock. Matching comment text alone cannot distinguish duplicate submissions. Reload the affected data and let the user inspect it before explicitly acknowledging the outcome. If that reload fails, offer another read.
- On either resolution path, compare the receipt ID before clearing it. A late result or acknowledgement cannot unlock a newer write. Acknowledging a receipt never submits the action.

- The executor does not know merge requests. `MergeRequestController` of [Who owns state](#who-owns-state) passes it the note for an outsider.
- The executor registers a write in flight with the protection before closing, and `BufferedEditor`, the one editor component of [Who owns state](#who-owns-state), registers unsent input. The protection itself stays.
- The result of an action is what the executor returns, not a string in `useState`.
- Polling uses `refetchInterval` of react-query.

"State to buttons" becomes a pure function: `mergeView(mr, approvals, me)` returns `{ primary, secondary, menu, status }`. It computes `mergeReadiness` once. The header and `MergePanel` render this result and call the same actions. The table and the pure functions of `mergeActions.ts` stay and are the base.

### What goes away

- About 19 hand-written choices of what to show for a read (stage 5)
- The 6 renderings of freshness (stage 5)
- The 2 copies of the skeleton, and `useFadeAfterLoading.ts` (stage 5)
- Three of the paging implementations (stage 5)
- The 23 hand-assembled sequences around a busy flag (stage 5)
- The two `switch` statements of 30 cases (stage 5)
- The three confirmation paths and the flag in a ref (stage 5)
- `savedEdit` and `savedEdits` (stage 5)
- The imperative handle (stage 5)
- The 3 nested ternaries, and three of the four computations of `mergeReadiness` (stage 5)
- The 13 result strings of `ConnectionView.tsx`, and the `useState` of the other writes outside merge requests (stage 5)
- The 5 direct calls of `useAutoUpdateSafety` from features (stage 5)
- The `setTimeout` and the counter behind the progress of a rebase (stage 5)

## Who owns state

Depends on: [Async state and actions](#async-state-and-actions) for the executor, [Screen skeleton](#screen-skeleton) for maximize, and [Items and positions](#items-and-positions) for moving to a thread, a file or a line.

Each piece of state gets one owner: a preference store, a store for each merge request, a store for the diff, and a session for each draft.

### Today

- **`MergeRequestDetail.tsx` (1,624 lines)** holds the state of every tab. It has about 35 `useState` calls and refs and 13 kinds of read, and it passes about 75 props to `DiscussionTab`. It has an early return in the middle, and the handlers made below that return cannot use hooks.
- **Manual memoisation.** The build fails if React Compiler skips any function (`scripts/react-compiler-check.ts`). The exceptions are six functions marked `'use no memo'`, in `useStoreInTransition.ts`, `useGitLabQuery.ts` and `useAllDiffPages.ts`. Even so, three files add memoisation by hand. `useStableCallback` is used 28 times in `MergeRequestDetail.tsx`, 9 times in `DiscussionList.tsx` and 25 times in `DiffViewer.tsx`. There are also the `Held*` wrappers and `useHeldProps.ts`.
- **`DiffViewer.tsx` (1,236 lines)** has three roles: the frame with the file list, the display of one file, and the choice of display mode. Keyed state is reset by hand in 7 places. Maximize and the display settings are held twice, as "the parent's if the parent has it, otherwise my own".
- **Preferences.** 12 files use `localStorage`. Only 3 keys go through the shared `shared/preferences.ts`. The other files read and write directly, and `DiffViewer.tsx` has its own get and set for 6 keys. The keys have three prefix forms: `gitlab-desktop:`, `gitlab-desktop.` and `gitlab-desktop:preferences:<url>:<user>:`. One store reports its changes: `shared/personalWorkspace.ts` holds the pins, the open tabs, the read marks and the settings in one JSON and reports a change by an event. A value outside that store is read only at mount, so two components on screen at once can disagree. `HUB_TAB_ORDER_KEY` is read, and nothing writes it.
- **`MarkdownEditor.tsx` (726 lines).** The text, selection, history and mode of the editor are tied to the lifetime of the component. Five refs and a module-level Map absorb the mismatch between the lifetimes of `Activity` and TipTap. When a kept screen is shown again, `autoFocus` runs again, and `ReviewComposer.tsx` and `MarkdownEditor.tsx` each guard against that.
- **Kept input.** The store in `useComposerBuffer.ts` holds a new comment, a reply, an edit and a draft in one mechanism. Editing the description and the merge message use separate `useState`s. The keys are JSON strings. `NoteEditor` and `DraftEditor` are nearly the same. Uploading an attachment has two implementations.

### Design

- **Preference store (stage 4).** `createPreference(key, schema, defaultValue, { scope: 'device' | 'account' })` defines a preference, and `usePreference(pref)` reads it through `useSyncExternalStore`. Every key moves here. Only this module calls `localStorage`.
  - The keys get one format. A device key is `gitlab-desktop:device:<name>`. An account key is `gitlab-desktop:account:<GitLab URL>:<user>:<name>`.
  - An old key is moved once, at its first read. `HUB_TAB_ORDER_KEY` is treated as an old key: it is moved, or removed if no released version writes it.
  - The store of `shared/personalWorkspace.ts` stays. Only its reads and writes of `localStorage` go through this module.
  - The display settings of the diff, such as wrapping, live here, so the diff no longer holds them twice.
- **`MergeRequestController` (stage 5).** This is a store for one merge request, handed out by context. It holds the reads, the actions and write lock from [Async state and actions](#async-state-and-actions), and the requests to go to a thread, a file or a line. Unresolved receipts survive disposal of this store. A tab subscribes only to what it needs. The component is split in two, one for "no merge request" and one for "merge request present", which removes the early return. The container of each tab owns its reads and its UI state. For example, the selection state of Changes lives in Changes. Side effects that have little to do with the screen move to hooks that subscribe to the merge request. They are desktop notifications, and recording what is read, what is recent and the tab name.
- **`DiffSession` (stage 6).** This is the store of the diff. Its provider is required, so nothing is held twice. It holds what sibling components read and what must survive when the component of a file is made again:
  - the selected file
  - the display kind of each file
  - the collapsed files
  - the search
  - the row in view
- **`DiffFile` (stage 6).** The component of one file is made again by `key`. It holds in its own state what may be lost when the file changes: the opened gaps and the selected range of rows.
- **Maximize** is not in `DiffSession`. `AppFrame` owns it from stage 3, as R6 of [Screen skeleton](#screen-skeleton) says.
- **Editor session (stage 5).** A store for each draft holds the text, the selection and the mode. The key is a structure, `{ mr, kind, target }`. Today's store of the comment editor already keeps input apart from mounting and flushes before sending, and that stays. `BufferedEditor` is the one editor component. It only attaches to a session and detaches from it. It carries a new comment, a reply, an edit, the description and the merge message, and it has the one implementation of uploading an attachment. It takes focus on request, through the `focus` of `navigate` or of `reveal`, and not through `autoFocus`.
- **Manual memoisation.** `useStableCallback`, `memo` and `Held*` are removed wherever the stores and the split make them unnecessary. React Compiler does that work.

### What goes away

- The functions that read and write `localStorage`: 6 pairs in the diff, 3 in the sidebar, and those of the other files. The three prefix forms of the keys (stage 4)
- The "parent's or own" display settings of the diff (stage 4). The same for maximize goes in stage 3, as [Screen skeleton](#screen-skeleton) lists
- About 35 `useState` calls in the merge request detail, and the relay of about 75 props (stage 5)
- `useStableCallback` in `MergeRequestDetail.tsx` and `DiscussionList.tsx`, and `useHeldProps.ts` (stage 5). `useStableCallback` in `DiffViewer.tsx` (stage 6)
- The 5 refs and the caret Map of `MarkdownEditor` (stage 5), and the two guards against a second `autoFocus`, once stages 4 and 5 have both landed
- The duplication between `NoteEditor` and `DraftEditor`, the separate `useState`s for the description and the merge message, and one of the two implementations of uploading an attachment (stage 5)
- The 7 manual resets of state in the diff (stage 6)

## Component axes

Depends on: [Tokens](#tokens) for the sizes and tones, and [Layout components](#layout-components) for `Surface` and `VisuallyHidden`.

The controls of `src/ui` give each property in one way. There is one prop for size, one pair of props for emphasis and colour, one meaning for `label`, and one pair of props for a controlled value. All of this section lands in stage 7, the stage that changes the look.

### Today

- Size is given in 7 ways:
  - `compact`: 24px in Button and IconButton. In Switch it changes only the type of the label.
  - `size="dense"`: 28px in Input and Select.
  - `dense`: only the padding, in ToggleGroup.
  - A number, in Spinner.
  - `'sm'`, `'xs'` or `'fit'`, for the width of Dialog.
  - `size` and `level`, in Text.
  - `fontSize`, on icons.

  Three more props, each made for one purpose, change a height: `reaction`, `glyphs` and `kind="quiet"`.
- Danger and error are given in 5 ways:
  - `danger`, in Button and MenuItem
  - `tone="danger"`, in IconButton
  - `tone="error"`, in Tag, Alert and Text
  - `color="error"`, on icons
  - `invalid`, in Field
- `label` has 3 meanings. It is the accessible name in IconButton, Tabs, Select and others. It is the visible text in Tag, ToggleChip, Checkbox, Switch, Radio and Tab. In CountBadge it is the spoken text that stands for the visible number.
- A controlled value is `value` with `onValueChange`, but Input and TextArea also accept `onChange`. 22 call sites pass `onChange=`.
- The `kind` of `Button` covers emphasis, size and state. A pressed secondary button is drawn as primary, and `quiet` is 24px.
- About 20 props are used in one place. Examples:

  | Component | Props with one use |
  | --- | --- |
  | Alert | `banner` |
  | IconButton | `floating`, `fileInput` |
  | Tabs | `glyphs`, `fill` |
  | ToggleChip | `reaction` |
  | Tooltip | `wide`, `scrollHandoff` |
  | Tag | `wrap` |
  | Input | `tags` |
  | TextArea | `appearance="bare"` |
  | MenuPopup | `maxHeight` |
  | The toast | `milestone` |

- 5 props are used nowhere: `activateOnFocus` of Tabs, `closeOnClick` of MenuItem, `focusableWhenDisabled` of Pressable, `icon={false}` of Alert and `visuallyHidden` of FieldLabel.
- `Field` reproduces MUI's notched outline and floating label with an effect, a context and a fieldset (`Field.tsx`, `FieldOutline.tsx`, `fieldParts.ts`). The `className` of a control lands on a different element depending on whether the control is inside a Field. So a caller cannot set the width, and `fill` became the exception. Three places focus the input through `querySelector` when the frame is pressed.
- The look of an option row exists 5 times: Menu, Select (which imports Menu's CSS), Combobox, SuggestionList and navItem. Drawing the label of Checkbox, Radio and Switch is written 3 times.
- Some components are more than one thing. `Popover` is two components: with `modal={false}` it has neither a look nor a role. `Tag` has three shapes. `Toast` uses the CSS of Alert. `scrollHandoff` of `Tooltip` uses a module-wide Map and three listeners on the document, and its one use is `PathTooltip.tsx`.
- The size of an icon is decided in 3 places: the `fontSize` prop, `> svg` in the parent, and the inherited font size. The prop is `"inherit"` 80 times and `"small"` 36 times. `fontSize=` is written 116 times in all.
- `docs/base-ui-target-api.md` and the implementation differ. `VisuallyHidden` is in the document and not in the code. The document says TextArea measures its height, and the code uses `field-sizing: content`. `disabled`, `open` and `onOpenChange` of Tooltip and `inputValue` of Combobox are in the document and not in the code.

### Design

The axes become the same in every control:

| Axis | Rule |
| --- | --- |
| Size | `size: 'sm' \| 'md'`. The heights are tokens. This replaces `compact`, `dense`, `size="dense"` and the number of Spinner. Two of today's seven ways are not sizes. The `'sm'`, `'xs'` and `'fit'` of Dialog give a width, so that prop is named `width`. `size` and `level` of Text are roles of type and stay |
| Emphasis and colour | `variant` with `tone`. `variant` is solid, outline, ghost or text. `tone` is a tone of [Tokens](#tokens), and D2 decides the name of the tone for error and danger. This replaces the boolean `danger` and `kind`. The pressed state is `pressed`. `invalid` of Field is a state, not a tone. It stays and is drawn with the danger tone |
| Name | Visible text is always `children`. `label` is only the accessible name of a control whose visible text cannot be its name. The `label` of CountBadge fits this rule and stays |
| Controlled value | Only `value` with `onValueChange`, which matches Base UI's naming |
| Icon | The colour is always `currentColor`. The icon reads its size from `--icon-size`: its `width` and `height` are `var(--icon-size, 1em)`, so it is 1em when no slot sets the variable. A slot sets `--icon-size` to one of the `--size-icon-*` tokens, which list the sizes that may be used: for example, `--icon-size: var(--size-icon-md)`. The `fontSize` and `color` props are removed |
| Tooltip | Every control takes its tooltip through its `tooltip` prop |

The other rules:

- A single use does not become a prop. It becomes a composition or a component of the feature. `Banner` takes the place of the `banner` of Alert, and `FileButton` of the `fileInput` of IconButton. The emoji tabs, the reaction chip and one path tooltip for a whole list are further cases. A prop that nothing uses is removed.
- `Field`: the label sits above the frame and does not move, or it is `VisuallyHidden`. A control is always one block element, and its parent decides its width. `InputFrame` is public. It is the frame apart from the input, with `leading` and `trailing` slots. The search field and the emoji search are composed from it.
- Shared pieces are split out:
  - `Option` is the one look of an option row.
  - `ChoiceLabel` is a choice control with its label.
  - `Popover` is a dialog, and `AnchoredLayer` does positioning only.
  - `Tag` is static, and `Chip` can be pressed or removed.
  - `Toast` does not import the CSS of Alert. Both are drawn with `Surface` and a tone.
- Apply the defaults and focus exceptions in [D1](#d1-what-changes-for-the-user).
- `docs/base-ui-target-api.md` is brought back in line with the implementation in stage 7.

Decisions that touch this section: D1, whether to follow Base UI's defaults; D2, the name of the tone for error and danger; and D5, the values of the look. All are in [Decisions for the repository owner](#decisions-for-the-repository-owner).

### What goes away

- The props `compact`, `dense`, `size="dense"`, `kind` and `danger`, and `onChange` on Input and TextArea (stage 7)
- The 116 `fontSize` props on icons, and their `color` prop (stage 7)
- About 20 props with one use, and the 5 props with none (stage 7)
- The effect, the context and the fieldset of `Field`, and `fill` (stage 7)
- The 3 places that focus the input when the frame is pressed (stage 7)
- Base UI overrides that only preserve MUI behaviour, including Escape in `Combobox.tsx` and pressing a `ToggleGroup` item again. Remove `overlayPlace.ts` and local focus handlers only once the shared overlay components satisfy D1 (stage 7)
- `scrollHandoff` of `Tooltip` (stage 7)
- The 300ms timer in `EmojiPicker.tsx`, which waits for the mark of the selected tab to move. The emoji tabs are rebuilt, and P2 (do not wait on time) rules out the wait (stage 7)
- Four of the five copies of the option row, and two of the three copies of the choice label (stage 7)
- The import of Alert's CSS in `Toast` (stage 7)
- The exemption marks in `src/ui`: 23 `grid-exempt`, 10 `edge-exempt` and 1 `row-exempt` (stage 7)

## Diff view

Depends on: [Screen skeleton](#screen-skeleton), [Items and positions](#items-and-positions), [Who owns state](#who-owns-state), [Layout components](#layout-components) for `Split`, and [Tokens](#tokens) for the thresholds.

Every view that shows lines of code shares one row component and one type for the display kind. Every screen with a diff is built from one set of parts, inside the same `Screen` skeleton as the other screens.

### Today

Four other sections hold facts about the diff. [Tokens](#tokens) has its width thresholds in JS. [Screen skeleton](#screen-skeleton) has its three scroll containers and `DiffScrollbar`. [Items and positions](#items-and-positions) has its windowing. [Who owns state](#who-owns-state) has its state. The rest:

- **Rows.** The DOM of a row has four forms. The inline view uses flex. The side-by-side view uses a grid on each row. The whole-file view uses flex. The line history and the code excerpt of a discussion use another grid. The columns for the line number and the code are defined 5 times: twice in `DiffRows.module.css`, and in `FullFileView.module.css`, `LineHistoryView.module.css` and `DiscussionCode.module.css`. The colours of added and removed lines are defined 5 times. The 3px marker on the left edge is in 7 places. The blame column has three widths: 132, 106 and an override.
- **Two diff components.** `SplitDiff` and `UnifiedDiff` implement the same thing twice, and the same 17 props are passed twice.
- **Global classes.** Rows carry fixed classes under `:global`, such as `.diff-row`. Of 117 uses of `:global`, about 90 are in the diff, the blame and the whole-file view. The reason dates from MUI: avoiding a styled component for each row. JS in other files finds the DOM by these class names, and CSS uses `data-testid` as a selector in 2 places.
- **Display flags.** Ten booleans are derived from the display kind, each by its own expression: `renderedMarkdownDiff`, `renderedFile`, `canBlame`, `commentable`, `gapsExpandable`, `outlineAvailable`, `rulerShown`, `markdownToggle`, `wrapHidden` and `diffOnlySx`.
- **Test branches.** Production code branches for the test environment: `typeof …Observer === 'undefined'` in 12 places in 5 files.
- **File list.** Its content is rendered twice, in a hidden nav and in a popover. The width calculation in JS uses the thresholds and two more values, 232 and 12. The gap of 12 in the calculation, the real `gap={8}` and the 12px handle disagree.
- **Toolbar.** `FileToolbar` takes 36 props.
- **Highlighting.** It has four paths: synchronously, synchronously for the head only, in a worker, and by `setTimeout` when there is no worker. The progress is held in a module-level `WeakMap`.
- **`MergeRequestChangesTab.tsx` (635 lines).** 80% of it selects a commit range, so the file name and the content do not match. The band of the range is drawn by measuring every cell and by a clip-path.

### Design

The display kind is one discriminated union:

```ts
type FileDisplay =
  | { kind: 'unavailable'; reason: 'none-selected' | 'omitted' | 'too-large' | 'unparsed' }
  | { kind: 'history'; start: HistoryCursor }
  | { kind: 'file'; render: 'source' | 'markdown' | 'html' }
  | { kind: 'diff'; render: 'lines'; layout: 'unified' | 'split' }
  | { kind: 'diff'; render: 'markdown' }
```

`HistoryCursor` is today's type of the same name (`mergeRequests/lineHistory.ts`).

One table, with a row for each kind, says what is available for that kind. Its columns are wrapping, the overview ruler, the table of contents, blame, comments, opening gaps, search and the Markdown toggle. Stage 6 builds the table from the ten expressions in `DiffViewer.tsx`. This document does not decide its cells. Wrapping and blame are attributes of how lines are shown, not kinds.

`CodeGrid` is the one component for rows of code. It defines the line-number column, the marker column, the code column and the optional blame column in one place. It holds the colours of added and removed lines and the marker on the left edge. The diff in both views, the whole-file view, the origin of lines and the code excerpt of a discussion use it. The model of a row is `{ left?, right? }`, and the inline and side-by-side views differ only in how the cells are drawn. Classes are those of CSS Modules, put on the elements directly.

The parts:

| Component | Role |
| --- | --- |
| `DiffWorkspace` | The frame and the choice of file |
| `FileNavigator` | The tree, the list and the filter. One instance, which only changes where it is placed |
| `DiffFile` | One file. It is made again by `key`. [Who owns state](#who-owns-state) says what it holds and what `DiffSession` holds |
| `LineViewport` | `WindowedList`, the overview ruler and scrolling |
| One rendering component for each display kind | Drawing that kind |
| `CommitRangePicker` | Selecting a commit range. It is split out of `MergeRequestChangesTab.tsx` |

- Five screens and the code browser use the same `DiffWorkspace` and `DiffFile` inside the same `Screen` skeleton. The five are the changes of a merge request, a commit range, local changes, the commit detail and the maximized view.
- `Split` and container queries decide the column widths and whether the file list and the table of contents show. The DOM is read for one thing: whether the file list or the table of contents is shown at the side at the moment its button is pressed.
- The toolbar reads `DiffSession` and takes no relay of props.
- Highlighting always goes to the worker, if D4 decides so. A measurement supports the worker: `docs/validation.md`, under "Coloring the diff in a worker". The result is put in an external store of tokens keyed by file, and only the rows that are drawn subscribe. The diff, the whole-file view, the gaps and the origin of lines use the same store.
- The band of the commit range: when `CommitRangePicker` is split out, the implementer tries to draw the band by layout, as a grid item that spans the selected cells. If that does not work, the measuring stays, in a module that lint allows by name.
- The branches for the test environment leave production. The test setup stubs the Observers.

Decisions that touch this section: D4, whether highlighting always goes to the worker, and D5, which of the three widths of the blame column is kept. Both are in [Decisions for the repository owner](#decisions-for-the-repository-owner).

### What goes away

- The double implementation in `SplitDiff` and `UnifiedDiff` (stage 6)
- The row classes under `:global`, and the 2 uses of `data-testid` as a selector (stage 6)
- The 5 definitions of the line-number and code columns, the 5 definitions of the colours, and the 7 copies of the marker on the left edge (stage 6). The three widths of the blame column stay as an argument of `CodeGrid` in stage 6, and become one in stage 7 under D5
- The ten booleans derived from the display kind (stage 6)
- The 12 branches for the test environment (stage 6)
- Three of the four highlighting paths, and the `WeakMap` (stage 6, under D4)
- The second rendering of the file list (stage 6)
- The width calculation in JS (stage 6)
- The 36 props of `FileToolbar` (stage 6)

### What stays in the diff

- The pure functions for parsing and related work: `diffParser`, `diffGaps`, `diffOutline`, `markdownDiff`, `fullFileAnnotations`, `blameLines`, `lineHistory`, `buildSplitRows` and `diffFileOrder`
- Reading blame one window at a time, with at most 3 requests at once
- Keeping the place of an action in the toolbar when the action is unavailable

### Not verified

- Whether the widths of side-by-side rows can be decided without the JS estimate, by combining subgrid and layout containment. The estimate today is `--left-width`, `--right-width` and a regular expression for full-width characters. Checked in stage 6. If they cannot, the estimate stays inside `CodeGrid`.
- Whether Base UI 1.9.0 has a tree component for `FileNavigator`. Checked at the start of stage 6. If not, today's tree moves into `FileNavigator`.
- What today's threshold of 10,000 characters rests on. Up to that size, the first render colours on the page. No measurement was found behind it. Stage 6 measures whether the colours of a small file appear late when everything goes to the worker. If they do, the alternative of D4 applies.

## Enforcement by the design guard and lint

The guard stops checking shapes that components now guarantee, and checks two things: that values are tokens, and that low-level means stay in fixed places. The rules change stage by stage. Each stage's subsection in [Order of work](#order-of-work) lists the rules it adds, changes and removes, and the allowed count of exemption marks after it. This section gives the principles behind those lists.

- **Rules that components replace.** A rule is removed, or narrowed to `src/ui`, in the stage that brings in the component replacing it. The rule on negative side margins waits until stage 7, because `Bar` does not replace every use.
- **Values are token variables only.** For each axis that a stage's list names, anything but `var(--…)` is rejected. A width threshold is a px value, and the guard checks it against the named list in `tokens.ts`, as [Tokens](#tokens) describes.
- **Low-level means are tied to a place.** Two places only may use them: a component of `src/ui`, and a module that a lint rule allows by name. For the TS means, these are ESLint rules. The rule for a means is added in the stage that brings in the component holding it. P1 (do not measure) sets the same boundary for measuring the DOM.
- **Layers.** Lint rules on imports keep the "Does not know" column of [Layers](#layers) for `src/ui`, `src/app` and `src/components`.
- **Not restricted.** A direct call to `.focus()` is not restricted. Moving focus across screens uses the `focus` option of `navigate`, and that design is enough. Imports between features are not restricted either.
- **Exemption marks.** The allowed count goes down as stages land, and ends at 0. `migration:check` worked the same way during the migration. Today's counts are 33 `grid-exempt`, 15 `edge-exempt` and 8 `row-exempt`, without the development screens.
- **Development screens.** The UI catalog and fixture client remain under the checks. Stage 1 removed the standalone mock screens.

## What stays

The following parts of today's design are kept as they are and belong to no section above. What stays within the subject of a section is written in that section.

- Generating the icons the way the tokens are generated.
- Text roles named by meaning (`Text.tsx`), and the rule that bans `--text-*` outside `src/ui`. Line heights in steps of 4px. The font whose glyph centres are aligned (`public/boot.css`).
- The required `label` of `IconButton`, and the rule that a Tooltip is not a name. The support for `forced-colors`. `NoStyleElements` (CSP). `#root { isolation: isolate }`.
- `PaneStatus`, the one-line count and freshness of a pane, with its fixed height. The slots of the StatusBar.
- `ListRow`, where the whole row is one button and the actions are outside the row. `Feedback`, which gathers confirm and notify in one place and uses Base UI's Toast.

## Order of work

The stages are ordered by what depends on what, and by whether the look changes. Each stage is small enough to release alone, and a stage may be divided further.

| Stage | In a word | Look | Needs first |
| --- | --- | --- | --- |
| 1 | The documents are split and the production Markdown renderer is separated from the mock app | Same | Nothing |
| 2 | Token axes, `@layer` and the layout components | Same | Nothing |
| 3 | The screen skeleton | Same, but for the one point below | 2 |
| 4 | Router, `ScreenStack`, preference store and command registry | Same | 3 |
| 5 | Merge request store, actions, `ReadView` and the editor session | Same | 3 |
| 6 | `ScrollController`, `WindowedList`, `DiffSession` and the split of the diff | Same. Performance is measured again | 3 |
| 7 | The component axes | Changes | 2 to 6 |

The order is 1, 2, 3, then 4, 5 and 6, then 7. The order 4, 5, 6 is recommended, because it leaves the fewest interim forms. Another order works, with the interim forms under "Until a later stage" in stages 5 and 6. Stage 1 separates the production Markdown renderer before stage 2 moves its typography rules. Stage 3 uses the `Scroll` and `Split` of stage 2. Stage 7 changes the look, so it is last.

The following holds for every stage:

- What a stage removes is not repeated here. Each "What goes away" line in a section carries its stage. A stage is done when the conditions of its "Done when" hold and every "What goes away" line that carries the stage is gone. Check the behaviour in each stage with an interaction test or a manual run. Record the outcome alongside the structural checks. Screenshots alone cannot verify input, focus or recovery. "Until a later stage" gives the form that holds while a component of a later stage is missing.
- The allowed count of exemption marks changes in stages 2 and 7 only. Stages 3 to 6 keep the count that stage 2 leaves, so their subsections have no line for it.
- Read [What stays](#what-stays) in every stage. Before starting a stage, check the "Not verified" points that name it.
- For a stage that keeps the look, "no difference in `npm run ui:snap`" is a condition of acceptance. `npm run ui:snap` is the Playwright run of `tests/visual`. It takes screenshots of the UI catalog and of the client on fixture data (`src/pages/FixtureApp.tsx`).
- In stages 2 to 6, when copies that differ today become one component, its arguments keep each caller's look, and stage 7 makes them the same. Where an argument would distort the component, the repository owner approves the screenshot difference, and that stage updates the baseline. One such change is known: in stage 3, the settings page and the empty state gain the `TopBar` and its drag region.
- A condition that names something as gone is checked by searching for the name: `rg -F '<name>' src`, leaving out what the counts of this document leave out (the tests, the development screens, the generated icons and the messages). A condition gives its own expression when the search is not the name alone. "Listed during implementation" marks a condition with no recorded search: the stage first lists the places.
- Every stage updates three documents: the rules it replaces in `docs/ui-design.md`, the "UI consistency contract" in `AGENTS.md`, and the status of this document, by marking the stage's subsection "implemented".
- At adoption the working tree held uncommitted work in 73 tracked files. D7 in [Decisions for the repository owner](#decisions-for-the-repository-owner) decides the order between that work and stage 2.

### Stage 1: split the documents (implemented)

The owner chose to remove `#mock` and retain the catalog and fixture client. Shared production code now lives in `src/components` (`MarkdownBody`, `MarkdownMermaid`, `parsedMarkdown` and `useGitLabImage`). The merge request feature computes file annotations. [UI implementation limits](performance.md#ui-implementation-limits) collects the moved notification, discussion, retention, motion and diff settings. [Validation](validation.md) records font alignment and diff timings.

- Build:
  - Implementation numbers and measurements move out of `docs/ui-design.md`. Implementation numbers are, for example, the count of rows drawn at once, the seconds of a wait and a height estimate. The results of measurements go to `docs/validation.md`. Performance numbers and budgets go to `docs/performance.md`. The test for each sentence: behaviour that the user can see stays in the specification, and a number that says how the behaviour is achieved moves.
  - The "Shared components" table of `docs/ui-design.md` is rewritten to point to this document.
  - If D6, the decision on the development screens, is followed: the files of `src/components/mock` that production code imports are listed and moved to `src/components`, under names without "Mock". `useGitLabImage` moves with `MockMarkdown.tsx`. `fullFileAnnotations` stays in its feature, and the component takes its result as props.
- Done when:
  - `docs/ui-design.md` holds no implementation number. The places are listed during implementation.
  - The "Shared components" table points to this document.
  - If D6 is followed: no production file imports from `src/components/mock`.
- Guard and lint: no change.
- Exemption marks after this stage: unchanged, at 33 `grid-exempt`, 15 `edge-exempt` and 8 `row-exempt`.
- Sections to read: [How this document relates to the others](#how-this-document-relates-to-the-others), and D6 and D7 in [Decisions for the repository owner](#decisions-for-the-repository-owner).

### Stage 2: tokens and layout components

Status: implemented. The [integrated comparison](validation.md#integrated-ui-checks) passed. The existing work was committed locally as `4f1f094` before this stage (D7). At the end of this stage the CSS outside development screens had 33 grid exemptions, 13 edge exemptions and one row exemption. Stage 7 removed the remaining CSS exemption marks. The [validation record](validation.md#layout-components) gives the checks and remaining differences.

- Build:
  - The axes of [Tokens](#tokens) with today's values, the role and tone variables, `@layer`, reduced motion in one place, the named list of thresholds, and the generation or check of the `boot.css` colour and `theme-color`. The CSS transition durations of state changes move to the nearest motion step.
  - The layout components of [Layout components](#layout-components), each shown in the UI catalog.
  - Callers move from `hairline`, `frame`, `panelFrame`, `firstLine` and `edgeRow` to the layout components. One `ResizeHandle` replaces `ColumnResizeHandle` and the sidebar's own resizing.
  - The moves that [Layers](#layers) marks with stage 2.
- Done when:
  - In light and dark themes, with and without reduced motion, open and close a popup, tab through its controls and resize a split pane. Focus stays visible and the controls work with zero-duration transitions.
  - No raw z-index, duration or easing is left. For the inline values in TS, `rg zIndex src` finds only reads of the tokens.
  - No reduced-motion `@media` is left outside `tokens.css`: `rg -F prefers-reduced-motion src -g "*.css"`.
  - Every px value in `@media` and `@container` is in the named list.
  - `--grid` is gone. The `boot.css` colour and `theme-color` are generated or checked.
  - `Stack`, `Surface`, `Scroll` and `Split` are in the UI catalog.
  - No helper of `lines.ts` is imported outside `src/ui`: `rg -F 'hairline(' src` finds calls only in `src/ui` (79 calls in 39 files today).
  - `data-frameless`, `firstLine`, `edgeRow` and the `edge` prop of `IconButton` are gone.
  - No `row-exempt` mark and no border is left outside `src/ui`.
- Until a later stage:
  - `Scroll` only hands out its scrolling element. The callers of `scrollContainerOf` move in stage 3, and the `ScrollController` API arrives in stage 6.
  - Each caller of `Split` saves the widths as today, until the preference store of stage 4.
  - No component reads the tone variables until stage 7.
  - The `@media` rules on the window width stay until stage 7. Their px values must be in the named list.
- Guard and lint:
  - Added: z-index, duration, easing and radius are `var(--…)` only. For radius, `0`, `inherit` and `50%` are also allowed.
  - Added: a px value in `@media` or `@container` must be in the named list.
  - Added: `src/ui` does not import `src/app`, `src/components` or `src/features`.
  - Changed: a border was banned unless marked exempt. Now only `src/ui` may write one, and outside `src/ui` it is banned with no exemption. The rule on negative side margins keeps its `edge-exempt` mark until stage 7.
  - Removed: the two rules on `align-items`.
- Exemption marks after this stage: 33 `grid-exempt`, unchanged; at most 15 `edge-exempt`; and 1 `row-exempt`, in `src/ui`.
- Sections to read: [Tokens](#tokens), [Layout components](#layout-components), [Layers](#layers), [Enforcement by the design guard and lint](#enforcement-by-the-design-guard-and-lint).

### Stage 3: screen skeleton

Status: implemented. [Validation](validation.md#screen-skeleton) records the browser and WebView2 checks. The [screenshot comparison](validation.md#integrated-ui-checks) passed. Native window dragging was outside the final checks.

- Build: `AppFrame`, `Screen` and `TopBar`, in `src/app/shell`. This starts `src/app`, and `ClientApp.tsx` uses the three until stage 4 splits it. Each tab gets its own body. Add a body `Scroll` except on Changes (R7). Maximize moves to `AppFrame`. The callers of `scrollContainerOf` read the scrolling element from `Scroll`. The diff's vertical and horizontal scrolling go into one container, if the check of [Screen skeleton](#screen-skeleton) passes.
- Done when:
  - At 960×640 and 1280×840, check headers, settings and empty screens in both themes. Window buttons leave the title and actions accessible. Dragging the empty header moves the window and clicking a control performs only its action.
  - `--detail-header-height`, `--composer-sticky-top` and `--diff-panel-height` are gone.
  - No `calc` on `--window-controls-width` is left.
  - No `overflow: auto` or `overflow: scroll` is left outside `Scroll`.
  - `scrollContainerOf` and `closest('main')` are gone: `rg -F "closest('main')" src` (4 places today).
  - `MergeRequestDetail.tsx` saves no `scrollTop` for a tab.
  - `diffMaximize.module.css` has no `position: fixed` and no z-index, and `DiffViewer.tsx` holds no maximize of its own.
  - `statusBarHeight` is not passed as a TS constant.
  - `DiffScrollbar` is gone, if the check passed.
- Until a later stage:
  - Each body `Scroll` keeps its own `scrollTop` (R4). Changes follows R7. Saving the position as a `ScrollAnchor` arrives in stage 6.
  - The decisions about the session stay where they are until stage 4 moves them into the shell.
- Guard and lint:
  - Added: `overflow: auto` and `overflow: scroll`, `position: sticky` and `position: fixed`, and `z-index` are written only in `src/ui` and in files allowed by name. The shell of `src/app` is among those files.
- Sections to read: [Screen skeleton](#screen-skeleton), [Layout components](#layout-components), [Tokens](#tokens).

### Stage 4: router, screen stack, preferences and commands

Status: implementation in place. See [validation](validation.md#navigation-and-keyboard) for coverage and remaining checks. The router keeps the History API and the mouse side-button fallback. The screen stack uses CSS animation completion and cancellation.

- Build:
  - The router of [Router and screen stack](#router-and-screen-stack), `ScreenStack` and the error boundaries.
  - The split of `ClientApp.tsx`, as [Layers](#layers) lists. The shell takes the decisions about the session and the automatic collapse of the sidebar.
  - The preference store of [Who owns state](#who-owns-state). The widths of each `Split` and the display settings of the diff move into it.
  - The command registry of [Commands and keyboard](#commands-and-keyboard): `useCommands`, `useDismiss`, `useRovingList` and the generated shortcut list.
- Done when:
  - Navigate from A to B to C, first while B is preparing and again while B is fading in. Also test Back while B is preparing. Complete old reads out of order. Only the requested screen activates and receives focus. Repeat with no animation and check that no entry stays in `entering`.
  - `ClientApp.tsx` is gone.
  - `KeepAlive.tsx`, `ScreenReadiness.tsx`, `screenActive.ts`, `shownPlace.ts`, `projects/listState.ts` and `shared/gitlabPageLocation.ts` are gone.
  - No direct call to `localStorage` is left outside the preference store: `rg -F localStorage src` (12 files today).
  - No Escape handling on a single element is left outside `src/ui`: `rg -F "'Escape'" src` lists the places to check (15 hits in 13 files today).
  - During IME conversion, Enter confirms text without saving an MR title or selecting an emoji or suggestion. Arrows and Escape operate the IME without moving the app selection or dismissing the dialog. After conversion, the same controls work normally. Test the search field, editor, emoji picker and title dialog.
  - `window.location.hash` is written only inside the router.
  - The diff holds no display setting of its own.
  - The window-width check of the sidebar is only in the shell: `rg -F "useMediaQuery('(max-width:1000px)')" src`.
- Until a later stage: a command that moves to a thread, a file or a line, such as N, calls today's functions (`discussionScroll.ts` and the others) until stage 6. Stage 4 changes who calls them. Stage 6 changes how the view moves.
- Guard and lint:
  - Added: `localStorage`, `location` and `history`, and a subscription to `keydown` are used only in modules allowed by name.
  - Added: `src/app` may import `src/features` only in the module that lists the screens.
- Sections to read: [Router and screen stack](#router-and-screen-stack), [Commands and keyboard](#commands-and-keyboard), [Who owns state](#who-owns-state), [Layers](#layers), [Screen skeleton](#screen-skeleton).

### Stage 5: merge request store, actions and reads

Status: the controller, action executor, shared read components and editor sessions are in place. [Validation](validation.md#review-actions-and-input) records what was exercised. The controller still delegates navigation in the diff to the current viewer until stage 6. [Render counts](performance.md#stage-5-measurement-2026-12-17) include the cost of switching retained screens.

- Build:
  - `MergeRequestController`, and the split of `MergeRequestDetail.tsx`.
  - The table of actions with its executor, for merge requests and for the settings, the connection and the update. `mergeView`.
  - `ReadView`, `Freshness`, `usePagedRead` and `LoadMore`.
  - The editor session and `BufferedEditor`.
- Done when:
  - Fail a refresh over saved data. During the request the saved time remains visible and refresh is disabled. On failure the content, timestamp and warning coexist and the user can refresh again.
  - Recover from a failed read without losing editor input. Interrupt a comment submission after sending, restart and check that the receipt and lock return without resending. Clear fetched data and draft text separately and verify that neither clears the receipt. Exercise failed receipt loading, inconclusive verification and explicit acknowledgement. A stale acknowledgement must leave a newer receipt locked.
  - `MergeRequestDetail.tsx` is split. It and `DiscussionList.tsx` contain no `useStableCallback`.
  - No hand-written choice of what to show for a read is left. The places are listed during implementation.
  - No busy flag is assembled by hand: `rg -F 'withCleanup(' src/features/mergeRequests` lists the places to check (27 hits today).
  - `MergePanel` hands nothing to the header through an imperative handle.
  - Apart from the protection itself (`WindowCloseProtection.tsx` and the file that defines the hook), `useAutoUpdateSafety` is called only by the executor and by `BufferedEditor`: `rg -F useAutoUpdateSafety src`.
  - `mergeReadiness` is computed in one place: `rg -F 'mergeReadiness(' src` (4 calls today).
  - `useFadeAfterLoading.ts` is gone.
  - Editing the description and the merge message goes through `BufferedEditor`. `NoteEditor` and `DraftEditor` are one component.
- Until a later stage:
  - A request of `MergeRequestController` to go to a thread, a file or a line calls today's functions until stage 6.
  - Without stage 4, `usePagedRead` takes the page from its caller, which holds it as today.
  - Without stage 4, the request to focus a `BufferedEditor` goes by today's path. The two guards against a second `autoFocus` go once stages 4 and 5 have both landed.
- Guard and lint:
  - Added, at the end of the stage: `src/components` does not import `src/features`. Today's imports that break it go in stage 1 (those of `MockMarkdown.tsx`), in stage 3 (`shared/scrolling`) and in this stage (`useComposerBuffer`, the protection, and `useMarkdownFormatting`, which moves to `src/components` with the editor session).
- Sections to read: [Async state and actions](#async-state-and-actions), [Who owns state](#who-owns-state), [Items and positions](#items-and-positions).

### Stage 6: positions, windowing and the diff

Status: implemented. Further timing work was deferred after the discussion checks. Discussion, the diff and whole-file source share `WindowedList`. The diff and whole-file source share logical line IDs. Discussion navigation, Markdown blocks and the overview ruler now use the shared scroll controller. The commit row tracks its right edge. See [Validation](validation.md#positions-and-highlighting) for earlier trials. The [earlier comparison](validation.md#stage-6-shared-scroll-controller-2026-12-18) still shows higher renderer CPU time when returning to an MR and more DOM nodes after garbage collection.

- Build:
  - The `ScrollController` API on `Scroll`, `ScrollAnchor` and `WindowedList`.
  - `DiffSession`, the split of `DiffViewer.tsx` into the parts of [Diff view](#diff-view), `CodeGrid`, `FileDisplay` with its table, and the store of highlighting tokens.
  - `Split` and container queries in place of the JS width thresholds of the diff.
  - The discussion list uses `WindowedList` after the [D3 trial](validation.md#windowed-discussion-opening).
- Done when:
  - Jump to an unmounted line on each side of a split diff, switch to unified and back, then leave and return. Check the logical target, saved offset and requested focus. Prepend older commits and verify the right-edge commit and offset stay fixed.
  - No position is saved or restored outside `ScrollController`.
  - `DiffViewer.tsx` is split and contains no `useStableCallback`.
  - No diff component holds on its own a state that `DiffSession` holds.
  - No `:global` is left in the diff: `rg -F ':global' src -g "*.css"` (117 uses today, about 90 of them in the diff, the blame and the whole-file view).
  - No branch for the test environment is left in production: the 12 `typeof …Observer === 'undefined'` checks in the 5 diff files.
  - No width threshold is left in the JS of the diff.
  - The measurements of `docs/validation.md`, under "Rendering only the diff rows near the view", are taken again by the same procedure. No item that the five runs claim as a difference has got worse.
- Until a later stage:
  - A file that uses a means restricted here, and that another stage removes, stays on the list allowed by name until that stage: `KeepAlive.tsx`, `listRows.ts` and `listRowFocus.ts` (stage 4), the `setTimeout` of the rebase (stage 5) and the tab switch timer in `EmojiPicker.tsx` (stage 7). The picker still uses a timer to defer glyph warm-up until input has been idle for a second.
  - The 7 `grid-exempt` marks on the diff rows, the blame, the line fold and the file tree move into the CSS of `CodeGrid` and `FileNavigator` and stay until stage 7.
- Guard and lint:
  - Added: `getBoundingClientRect`, `ResizeObserver` and `IntersectionObserver` are used only in modules allowed by name.
  - Added: the same for `querySelector` and `closest`, except to classify the target of an event.
  - Added: the same for `setTimeout` and `requestAnimationFrame` used to wait for completion.
  - Added: the same for pointer and mouse listeners on `window`.
- Sections to read: [Items and positions](#items-and-positions), [Diff view](#diff-view), [Who owns state](#who-owns-state), [Screen skeleton](#screen-skeleton), [Tokens](#tokens).

### Stage 7: component axes

Status: implemented. Controls use `sm` and `md`, Dialog uses `width`, and Input and TextArea report text through `onValueChange`. Generated icons inherit colour and use the slot size. The [target API](base-ui-target-api.md) records these changes. Buttons use `variant` and `tone`. Static tags and interactive chips are separate. Input and TextArea share the frame with the emoji search, and labels sit above the control. Option rows and choice labels are shared. The global focus rule and [keyboard changes](#d1-what-changes-for-the-user) are in place. Layouts now use container queries outside `src/ui`. `FileButton`, `EmojiTabs` and `ActionLink` own the file picker, emoji categories and the hit area around the diff link. The emoji grid follows the tab indicator without the old 300ms delay. The CSS guard checks spacing, icon sizes, grid columns and control heights. See the [layout checks](validation.md#stage-7-layout-and-spacing). Outside `src/ui`, JSX passes CSS variables through `cssVars` or `columnStyle`. The guard checks explicit JSX style attributes. Direct DOM writes for text measurement and selection during dragging are outside that check. The file list now shares a single path tooltip. The search field, comment target, editor, floating close button and emoji tabs each compose the parts they need. Toast uses the outline and solid variants. The D5 choices and their [measurements](validation.md#stage-7-field-and-column-sizes) are recorded below. The [local screenshot checks](validation.md#stage-7-local-screenshot-checks) passed in the full 104-test Edge run. The [integrated checks](validation.md#integrated-ui-checks) cover the regenerated CI baselines.

- Build:
  - The axes of [Component axes](#component-axes): `size`, `variant` and `tone`, `Field`, icons, and the props with one use.
  - The components read the tone variables. The focus ring becomes one rule. The `@media` rules on the window width become `@container` rules.
  - The values of the look under D5 are decided side by side in the UI catalog.
  - `docs/base-ui-target-api.md` is brought in line with the implementation.
- Done when:
  - No `compact`, `dense`, `kind`, `danger` or `fontSize` prop is left: for the last, `rg -F 'fontSize=' src` (116 today).
  - Check each D1 operation by keyboard against the table below. Open a dialog from a menu, type immediately, press Escape and verify that focus returns to the menu trigger only after the dialog closes. Repeat with reduced motion. Record any remaining override and the behaviour it protects.
  - `docs/base-ui-target-api.md` matches the implementation.
  - The CSS of the `src/ui` components has no `color-mix` and no branch on the theme: `rg -F color-mix src -g "*.css"` and `rg -F 'data-theme="dark"' src -g "*.css"`.
  - `:focus-visible` is one rule, in `global.css`.
  - No `@media` on width is left outside `src/ui`.
  - The screenshot baselines are updated.
  - No exemption mark is left.
- Guard and lint:
  - Added: spacing is `var(--space-…)` only. This replaces the rule of 4px steps and its 2px exception. The exception is the check in `scripts/design-guard-css.mjs` that allows 2px of padding only in a centred row that does not wrap.
  - Added: control heights, icon sizes and column widths are `var(--…)` only.
  - Changed: negative side margins lose the `edge-exempt` mark. Only `src/ui` may write them. The uses left in `src/features` move into components of `src/ui`: the scroll area that keeps a focus ring becomes an argument of `Scroll`, which reserves room for the ring, and the hit area of a link belongs to the link component.
  - Added: `@media` on width is written only in `src/ui`.
  - Added: an inline `style` outside `src/ui` sets only CSS variables.
- Exemption marks after this stage: 0 of each kind. If D6 is followed, this includes the marks of the development screens that remain in `src/pages`.
- Sections to read: [Component axes](#component-axes), [Tokens](#tokens), [Commands and keyboard](#commands-and-keyboard), and D1, D2 and D5 in [Decisions for the repository owner](#decisions-for-the-repository-owner).

## Scope and what is not verified

This design rests on an audit of part of the repository, and several of its assumptions have not been tested.

What the audit read:

- `src/ui`, where only the generation mechanism of the icons was read
- `src/components` without `mock`
- All of `src/features`
- `src/App.tsx`, `src/main.tsx` and `src/tokens.ts`
- `scripts/design-guard*.mjs`
- `docs/ui-design.md` and `docs/base-ui-target-api.md`

What the audit did not read: `src/components/mock` and `src/pages`, `src/lib` beyond what the UI calls, `src-tauri`, and the tests. This document does not design the development screens, the Rust side, the i18n messages or the generated icons.

Each untested assumption is listed under "Not verified" in the section that depends on it: [Tokens](#tokens), [Layout components](#layout-components), [Screen skeleton](#screen-skeleton), [Items and positions](#items-and-positions), [Router and screen stack](#router-and-screen-stack), [Commands and keyboard](#commands-and-keyboard) and [Diff view](#diff-view).

One point belongs to no section. The audit counted the files of the development screens and followed their imports, and did not read what they contain. Stage 1 reads them, to settle D6.

## Decisions for the repository owner

Seven points needed a decision from the repository owner. Each has a recommendation and an alternative. D1 and D6 have more detail below the table.

Decided on 2026-12-15: the recommendation for every point, D1 to D7. The alternatives stay in the table as a record of what was not chosen. Four of the recommendations settle a point only later, and those steps are still ahead:

- D3 is decided. [Windowing the discussion](validation.md#windowed-discussion-opening) reduced the time to open it compared with mounting all filtered threads.
- D4: stage 6 first measures whether the colours of a small file appear late.
- D5: stage 7 decides the values, side by side in the UI catalog.
- D6: after stage 1 has moved out what production uses, the repository owner judges whether the mock app is still used.

| | Point | Sections | Recommendation | If the recommendation is followed | Alternative | What remains with the alternative |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Whether to follow Base UI's defaults for where focus returns, for Escape and for pressing a toggle again | [Commands and keyboard](#commands-and-keyboard), [Component axes](#component-axes) | Follow them with the focus exceptions below | Stage 7 removes redundant overrides and preserves focus across overlays. Some operations change for the user, listed below | Keep the behaviour that MUI had | The overrides and `overlayPlace.ts` |
| D2 | The name of the tone for error and danger | [Tokens](#tokens), [Component axes](#component-axes) | Use `danger` everywhere | `tone="error"`, `danger` and `color="error"` become one name | Use `error` everywhere | Nothing. Only the name differs |
| D3 | Decided after the trial. The discussion list uses `WindowedList` | [Items and positions](#items-and-positions) | In stage 6, first try `ScrollAnchor` with `content-visibility` alone, and write the result of the trial in `docs/validation.md` | The position is held as a `ScrollAnchor`. `DeferredThread`, `threadRevealQueue` and the height formula go away. If the position jumps, the alternative applies | Put the list on `WindowedList` from the start, without the trial | The discussion is windowed as the diff is, and the height estimate stays as an argument |
| D4 | Whether highlighting always goes to the worker | [Diff view](#diff-view) | Send it. First measure whether the colours of a small file appear late | Four paths become one | Keep today's four paths | The choice between the paths, and a threshold with no measurement behind it |
| D5 | The values of the look: whether the `sm` field stays 28px or becomes 24px, whether the 280px side column becomes 340px, the 340px and 240px columns, which of the three widths of the blame column is kept, and how many easings there are | [Tokens](#tokens), [Layout components](#layout-components), [Component axes](#component-axes), [Diff view](#diff-view) | Decide them in stage 7, side by side in the UI catalog | Stages 2 to 6 keep today's values | Change no value in stage 7 | The 28px field, the 280px column, the three blame widths, six easings, and values that only gained a name |
| D6 | The development screens: whether the mock app is removed | [Enforcement by the design guard and lint](#enforcement-by-the-design-guard-and-lint), [Scope and what is not verified](#scope-and-what-is-not-verified) | Remove it if it is no longer used, after stage 1 has moved out what production uses | 174 `grid-exempt` marks and about 2,740 lines of CSS go away | Keep the mock app and leave it out of the checks by path | The 174 marks, and reworking the mock each time a foundation changes |
| D7 | The order between the uncommitted work and this design. On 2026-12-14 the working tree held uncommitted changes of other work in 73 files, and stages 2 to 6 touch the same files | [Order of work](#order-of-work) | Start stage 1 at once. Before stage 2, commit or withdraw the uncommitted work | Stage 2 moves every caller in one pass | Leave the uncommitted work, and start stage 2 on the files it does not touch | The move of the callers is split in two. For a time, stage 2 cannot meet its condition that no `row-exempt` mark and no border is left outside `src/ui` |

### D1: what changes for the user

The starting behaviour comes from the overrides in `overlayPlace.ts`, `Menu.tsx`, `Popover.tsx`, `Combobox.tsx` and `ToggleGroup.tsx` and from their comments.

| Operation | Today | Stage 7 outcome |
| --- | --- | --- |
| Escape in a `Combobox` whose list is closed | The text and the value stay, and Escape reaches the dialog around the field | The text and the value are cleared |
| Choosing an item in a `Combobox` that takes several values | The list closes | The list stays open |
| Pressing the chosen item of a `ToggleGroup` again | The value stays | Optional groups clear the selection. Required groups keep the active mode |
| Choosing a menu item that opens a dialog | Focus stays in the field that the dialog focused | Keep focus in the dialog. On dismissal return it to the original menu trigger or the caller's fallback |
| Closing a `Popover` opened without a trigger | Focus returns to the element that had it when the popover opened | The caller supplies the return target so focus cannot return to a field inside the closing popup |

Two additional behaviours matter when changing the defaults:

- Opening a modal `Popover` puts focus on the popup itself, unless a field inside took it (`popupFocus` in `overlayPlace.ts`).
- In a `Combobox`, typing opens the list, emptying the text of a single-value field clears its value, and the clear button shows once there is something to clear.

### D5 sizing and motion choices

- Keep small Input and Select controls at 28px. A 20px text line leaves 4px on each side. At 24px it would leave 2px, and a 24px trailing action would have no room above or below it.
- Keep 240px as the default for the resizable file navigator. Use 280px for overview details and the origin of lines, and 340px for the Discussion and project side columns.
- Use one width for the Blame column in unified, split, source and rendered Markdown views. It was 120px while every line had its commit ID, and is 72px since 2026-12-23, when the ID moved to the tooltip. Both split columns show the author. Longer names still truncate and the button's accessible name includes the full author.
- Use `--ease-enter` for fades, including the screen transition, discussion highlight and celebration ring. Keep separate functions for movement, rotation, the spinner dash, the bouncing mark and the blinking cursor. This leaves six timing functions, down from seven in the token file.

### D6: the development screens

The owner chose to remove the development-only `#mock` app after separating the production Markdown renderer in stage 1. The UI catalog and the fixture client remain available. For sample data, see [Development environment](../README.md#development-environment).
