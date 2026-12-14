# Target API of src/ui

This document is the reference for building `src/ui` in the [migration from MUI to Base UI](base-ui-migration.md). It lists the components that `src/ui` provides, with their final props, and the names of the text and button roles.

When code and this document disagree on a component's API, this document is the one to follow. It became authoritative with the decisions of `s0-confirm` in the migration plan. A prop that this document lacks is added here (`s0-confirm` (g)).

It is the result of step `s0-api`, derived from how `src` used MUI at `fc48b7b`. Its counts are of JSX elements in `src`, tests excluded.

Every component follows these rules:
- It declares none of the props that D2 of the migration plan forbids.
- It passes native attributes (`aria-*`, `data-*`, `id`, `title`, event handlers) to the element it renders.
- It takes `ref` as a prop (React 19).
- It takes `className` for layout only: the outer margins, the width, and the placement inside a flex or grid container (`s0-confirm` (a)). `Pressable` is the exception, as its note below says. `fill` of `Input` and `TextArea` is another exception, as the note on `fill` below says.
- Its default size is the theme's: buttons and inputs are 32 px. Buttons are 24 px with `compact`, and inputs and Select are 28 px with `size="dense"`. MUI's `size="small"` equals the default, so the call-site codemods drop it.

Base UI's portals need `isolation: isolate` on the root element. `s1-global-css` puts it there in the global CSS it adds.

## Components

A set of parts that work together, such as the Dialog parts, counts as one component. Of the 35 components, 23 wrap Base UI and 12 are the app's own.

| # | `src/ui` component | Replaces | Built on | Props |
|---|---|---|---|---|
| 1 | `Button` | Button without `href` | Base UI `Button` | `kind?` (see "Buttons", default `plain`), `danger?`, `compact?`, `pressed?`, `tone?: 'muted' \| 'success'`, `icon?` (was `startIcon`), `endIcon?`, `type?: 'button' \| 'submit'`, `form?`, `disabled?`, `onClick?`, `autoFocus?`, `children` |
| 2 | `ButtonLink` | Button with `href` | Own: an `<a>` with the look of `Button` | `href`, `kind?` (not `quiet`), `icon?`, `endIcon?`, `external?` (adds `target="_blank" rel="noopener noreferrer"`), `children` |
| 3 | `IconButton` | IconButton | Base UI `Button` | `label` (required, becomes `aria-label`), `children` (the icon), `tooltip?: ReactNode \| true`, `tone?: 'primary' \| 'danger'` (danger fills the hover with the error colour, for the window's close button), `pressed?`, `edge?: 'start' \| 'end'` (pulls the button 3 px toward that end of a field's adornment), `compact?` (24 px), `floating?`, `fileInput?`, `type?`, `disabled?`, `onClick?`, `onMouseDown?`. Declares `--edge-inset` for `edgeRow`, whether or not `edge` is set |
| 4 | `TextLink` | Link with `component="button"`, Link with `href` inside text | Own: an `<a>` when `href` is given, otherwise a `<button>` that looks like a text link | `onClick?`, `href?`, `external?`, `title?`, `tone?: 'inherit'`, `truncate?`, `children`. Underlined on hover |
| 5 | `Pressable` | ButtonBase, CardActionArea | Base UI `Button` | `onClick`, `disabled?`, `focusableWhenDisabled?`, pointer and key events, `children`. A pressable area with no look. `ListRow` and the rows with the class `navItem` are built on it |
| 6 | `Tag` | Static Chip, `LabelChip`, `StatusPill` | Own | `label`, `icon?`, `tone?: 'neutral' \| 'primary' \| 'success' \| 'warning' \| 'error' \| 'info' \| 'merged'`, `filled?`, `mono?`, `wrap?`, `onClick?`, `onRemove?`, `removeRender?`, `removeLabel?` (required with `onRemove` or `removeRender`), `disabled?` |
| 7 | `CountBadge` | Chip with `color="primary"` showing a count | Own | `count`, `label` (read in place of the count), `icon?` |
| 8 | `ToggleChip` | Chip with `aria-pressed` | Base UI `Toggle` | `pressed`, `onPressedChange`, `label`, `icon?`, `disabled?`, `busy?`, `reaction?` |
| 9 | `ToggleGroup` | ToggleButtonGroup | Base UI `ToggleGroup` | `value`, `onValueChange`, `label` (becomes `aria-label`), `disabled?`, `dense?` (8 px at the sides of each item instead of 12 px), `children` |
| 10 | `ToggleGroupItem` | ToggleButton in a group | Base UI `Toggle` | `value`, `label?` (becomes `aria-label`), `tooltip?`, `children` |
| 11 | `Checkbox` | Checkbox in FormControlLabel | Base UI `Checkbox` | `checked`, `onCheckedChange`, `label?`, `disabled?` |
| 12 | `Switch` | Switch in FormControlLabel | Base UI `Switch` | `checked`, `onCheckedChange`, `label?`, `disabled?`, `compact?` (shows the label at caption size) |
| 13 | `RadioGroup`, `Radio` | RadioGroup, Radio in FormControlLabel | Base UI `RadioGroup`, `Radio` | RadioGroup: `value`, `onValueChange`, `label`. Radio: `value`, `label`, `disabled?` |
| 14 | `Alert` | Alert | Own | `tone: 'info' \| 'success' \| 'warning' \| 'error'`, `action?`, `onClose?` (the close button's name comes from the app's messages), `icon?: ReactNode \| false`, `live?: 'assertive' \| 'polite'`, `banner?` (square corners, for a bar across the window), `children` |
| 15 | `ToastViewport` | Snackbar in `Feedback.tsx` | Base UI `Toast` | `label` (required, from the app's messages). Used inside `ToastProvider`, together with `useToastManager` |
| 16 | `Spinner` | CircularProgress | Own | `size?: 16 \| 20`, `label?` |
| 17 | `Tooltip` | Tooltip | Base UI `Tooltip` | `content` (was `title`), `children` (rendered as the trigger), `side?: 'top' \| 'bottom' \| 'left' \| 'right'`, `align?: 'start' \| 'center' \| 'end'`, `delay?: 'normal' \| 'slow'` (600 ms is `slow`), `describes?` (was `describeChild`), `disabled?`, `open?`, `onOpenChange?`, `sideOffset?`, `wide?`, `scrollHandoff?` |
| 18 | `Popover`, `PopoverTrigger`, `PopoverPopup` | Popover | Base UI `Popover` | Popover: `open?`, `onOpenChange?`, `modal?` (default `true`), `returnFocus?` (default `true`). Trigger: renders its child, `ref?`. Popup: `side?`, `align?`, `sideOffset?`, `anchor?: Element \| RefObject<Element> \| VirtualElement`, `label?`, `children` |
| 19 | `Menu`, `MenuTrigger`, `MenuPopup`, `MenuItem`, `MenuGroupLabel`, `MenuItemText` | Menu, MenuList, MenuItem with `onClick`, ListSubheader in a menu or in a Select's list, ListItemText in a menu | Base UI `Menu` | Menu: `open?`, `onOpenChange?`, `onOpenChangeComplete?`. Popup: `side?`, `align?`, `sideOffset?`, `anchor?`, `maxHeight?`, `label?`. Item: `onClick?`, `disabled?`, `closeOnClick?`, `selected?`, `danger?`, `lang?`. GroupLabel: the small heading of a group in a menu. ItemText: `primary`, `secondary?` (a muted second line), `truncate?` (keeps the second line on one line) |
| 20 | `Dialog`, `DialogTitle`, `DialogBody`, `DialogActions` | Dialog and its parts | Base UI `Dialog` | Dialog: `open`, `onOpenChange?`, `size?: 'sm' \| 'xs' \| 'fit'` (full width by default), `dismissible?`, `aria-labelledby?`. Title: `children`. Body: `dividers?` |
| 21 | `NavList` | List, ListItem, and the rows made of ListItemButton, ListItemText and ListItemIcon | Own: `<ul>`, with `Pressable` rows | NavList: `label?`. The list has no padding. Rows: see the note on `NavList` |
| 22 | `Tabs`, `Tab` | Tabs, Tab | Base UI `Tabs` | Tabs: `value`, `onValueChange`, `label`, `overflow?: 'scroll'`, `fill?`, `activateOnFocus?`, `glyphs?`. Tab: `value`, `label`, `icon?` (always before the label), `title?` |
| 23 | `Field`, `FieldLabel`, `FieldDescription`, `FieldError` | The label, `helperText` and `error` of TextField | Base UI `Field` | Field: `invalid?`, `disabled?`, `children` (a FieldLabel, one Input, TextArea, Select or Combobox, and a FieldDescription or FieldError). Label: `visuallyHidden?`, `accessibleName?`, `children`. Description and Error: `children` |
| 24 | `Input` | The input of TextField, InputAdornment | Base UI `Input` | `value?`, `onValueChange?` or `onChange?`, `placeholder?`, `type?: 'text' \| 'password' \| 'date' \| 'search'`, `size?: 'dense'`, `leading?`, `trailing?`, `tags?`, `fill?`, `autoFocus?`, `autoComplete?`, `readOnly?`, `disabled?`, `onKeyDown?`. `ref` replaces `inputRef` |
| 25 | `TextArea` | TextField with `multiline`, InputBase | Own: `Field.Control` rendering a `<textarea>` | `value`, `onValueChange?` or `onChange?`, `minRows?`, `maxRows?`, `placeholder?`, `appearance?: 'field' \| 'bare'`, `fill?`, `disabled?`, `onKeyDown?`. `ref` replaces `inputRef` |
| 26 | `Select` | Select, PillSelect, TextField with `select`, MenuItem with `value` | Base UI `Select` | `value`, `onValueChange`, `items` (each `{ value, label, selectedLabel?, mono?, lang? }`, or a group `{ label, items }`), `appearance?: 'field' \| 'pill'`, `size?: 'dense'`, `label?`, `disabled?` |
| 27 | `Combobox` | Autocomplete | Base UI `Combobox` | `items`, `value`, `onValueChange`, `multiple?`, `inputValue?`, `onInputValueChange?`, `itemToString` (was `getOptionLabel`), `isItemEqualToValue?`, `itemKey?`, `renderItem?`, `serverFiltered?` (Base UI `filter={null}`), `hideSelected?`, `renderChip?`, `loading?`, `loadingText?`, `emptyText?`, `onOpenChange?`, `autoHighlight?`, `placeholder?`, `autoFocus?`, `disabled?`, `clearLabel?` |
| 28 | `Breadcrumbs` | Breadcrumbs | Own | `label`, `maxItems?`, `children` |
| 29 | Text components | Typography | Own | One component for each role in "Text roles". Each takes `as?` (`h1` to `h4`, `p`, `div`, `span`, `dt`, `dd`, `time`), `tone?: 'muted' \| 'disabled' \| 'primary' \| 'warning' \| 'error' \| 'success' \| 'inherit'` (was `color`; `textSecondary` is `muted`), `truncate?` (was `noWrap`), `id?`, `role?` |
| 30 | `VisuallyHidden` | Hidden labels written with `sx` | Own | `children` |
| 31 | `Toggle` | ToggleButton on its own | Base UI `Toggle` | `pressed`, `onPressedChange`, `label?` (becomes `aria-label`), `disabled?`, `children` |
| 32 | `NoStyleElements` | Nothing (new) | Base UI `CSPProvider` | `children` |
| 33 | `Toolbar`, `ToolbarItem` | A row with its own arrow-key movement (the commit row of the changes tab) | Base UI `Toolbar` | Toolbar: `label` (becomes `aria-label`); ← and → move the focus, which stops at the ends, and the row has one tab stop. ToolbarItem: its child, a button, becomes an item; a `Tooltip` or `MenuTrigger` goes around the ToolbarItem |
| 34 | `SuggestionList` | Menu with `modal={false}` under the search field with chips | Own, on `Popover` with `modal={false}` | `open`, `anchor`, `id`, `label`, `heading?`, `options: { key, label }[]`, `activeIndex`, `onChoose`; `suggestionId(listId, index)` in `suggestionIds.ts` gives an option's id |
| 35 | `ChoiceGrid`, `ChoiceGridInput`, `ChoiceGridList`, `ChoiceGridRow`, `ChoiceGridItem` | The emoji picker's own arrow-key movement in its grid. Use it for a search box over a grid of choices that the arrow keys move through while the focus stays in the box. For a one-column list in a popup, use `SuggestionList` | Base UI `Autocomplete`, shown in place (`inline`) with `grid` | `value` and `onValueChange` control the search text. In `onHighlight?: (item, reason) => void`, `item` is the highlighted choice's `value`, or `undefined` when none is highlighted. The `reason` is `'keyboard'`, `'pointer'` or `'none'`. <br> **ChoiceGridInput** takes `label` (used as `aria-label`), `placeholder?`, `autoFocus?`, `leading?` (such as a search icon before the text) and `onKeyDown?`. <br> **ChoiceGridList** takes `label`. **ChoiceGridRow** takes the items of one row as `children`. The grid counts its columns from the rows. <br> Give each `ChoiceGridItem` a `value` and an `index`. Number visible choices from 0 across all rows. Clicking a choice calls its `onClick` handler. Pressing Enter calls the highlighted choice's handler. <br> Until a choice is highlighted, ← and → edit the text. Press ↓ to highlight the first choice. The arrow keys then move the highlight through the rows and stop at the edges. Typing clears the highlight. The caller filters the choices. It styles the highlighted choice with `data-highlighted`, or uses `onHighlight` to show the highlighted choice elsewhere, such as a preview |

Notes on the components:
- `IconButton`: `tooltip={true}` shows the label as the tooltip. The prop replaces the 35 Tooltips that wrap an IconButton.
- `IconButton` `compact`: for a caption row or a tab. With `compact`, an icon that inherits the font size is 16 px.
- `IconButton` `floating`: raised over the content beneath it, with a frame and a shadow. It cannot be combined with `compact`.
- `ButtonLink`: When Base UI's `Button` renders an element other than a `<button>`, it gives that element the role `button`. A link has to keep the role `link`. So `ButtonLink` is the app's own `<a>`.
- `TextLink` `href`: with `href`, `TextLink` renders an `<a>`. Use it for a link inside text, such as a user's name. `ButtonLink` is for a link that looks like a button.
- `TextLink` `truncate`: keeps the text on one line and cuts it with an ellipsis. It works as `truncate` on the text components does.
- `Tag` `tone`: `info` is for a state that is in progress or only informs, such as an update being checked. `merged` is for a merged MR. It shows the same purple as GitLab.
- `Tag` `wrap`: lets a long label wrap onto more lines. The comment form uses it for the file and line that a comment is on.
- `ToggleChip` `reaction`: makes the chip an emoji reaction. The chip is 28 px high. Its label is the emoji and the count. When pressed, the chip shows the primary colour without the fill.
- `Pressable` has no look of its own. So its `className` gives the area's look, such as padding, hover and frame, as well as its layout. The layout-only rule for `className` applies only to the components that have a look. The colours in `Pressable`'s class come from the token properties, as in every module.
- `NavList`: each list row in the app has content of its own, such as a tab's state icon with two lines, a pipeline's three lines, or a file's counts and marks. A single item component with `primary`, `secondary` and one fixed look fits none of these rows. So each row that can be pressed is a `Pressable` with the class `navItem` from `src/ui/navItem.ts`, as `ListRow` is a `Pressable`. There is no item component. A row gets `data-selected` when it is selected. A row that cannot be pressed, and a heading, is a plain `<li>`. The caller writes a row's text with the text components, where ListItemText wrote it before.
- `navItem`: the look of a row in a navigation, inside a `NavList` or outside one, such as the settings row under the places. The caller puts its own class after `navItem` in `className`. That class changes the parts its row needs to differ, such as the padding. The caller imports `navItem` before its own CSS module. The two classes have the same specificity, so the class loaded later wins.
- `MenuGroupLabel` in a Select: the app uses ListSubheader in two places. One heads a group in a menu, and one heads a group in a Select's list. Both are `MenuGroupLabel`. `Select` draws its list as a `<ul>` of `<li>` items, so `MenuGroupLabel`, an `<li>`, still heads a group in it. `Select` draws a group's `label` with it.
- `IconButton` `fileInput`: the props of a hidden file input; the button then opens the file picker. With `fileInput`, the button renders as a `<label>` through `render={<label/>}` and `nativeButton={false}`. It then takes no `type`.
- `ToggleGroup`: one value only, as every current use is `exclusive`. The component ignores MUI's `null` on a second click. No caller relies on that `null`.
- `ToggleGroupItem` `tooltip`: shows src/ui's `Tooltip` on the item, and the `label` stays the item's name. An empty tooltip shows nothing. `s2-overlays-internals` added the prop when src/ui had its own `Tooltip`, in place of the four Tooltips around items in the diff viewer.
- `ToggleGroup` `dense`: for a group in a header row or a toolbar, such as the file list's header row and the toolbar of the notification list.
- `Toggle`: a toggle button on its own, such as the diff toolbar's buttons for ignoring whitespace and for wrapping lines. `Toggle` looks like a `ToggleGroup` item. `ToggleChip` looks like a chip instead.
- `Checkbox` and `Switch`: when the control has no visible label, or its visible label is shorter than the control's name, the caller passes the name as `aria-label`. The switches above the project list do this.
- `Alert`: `live` defaults to `assertive`, as MUI's `role="alert"` does. The one Alert with `role="status"` becomes `polite`.
- `Alert` `banner`: for the bar at the top of the window that asks to reconnect to GitLab. That bar spans the window, so rounded corners would leave gaps at its ends. `s0-confirm` (a) rules out a `className` that changes the look. Without the prop, such a `className` would be the only way to square the corners.
- `ToastViewport`: `src/ui` also wraps `Toast.useToastManager`. `FeedbackProvider` and `useFeedback` keep their API. Their 4,000 and 8,000 ms go to `add({ timeout })`.
- `ToastProvider`, `useToastManager`: `ToastProvider` holds the toasts. `useToastManager` returns `add` and `close`. `add` takes `message`, `tone?`, `timeout`, `action?`, `icon?` and `milestone?`. `action` has `label` and `onClick`, and pressing the action closes the toast. A toast with `milestone` is filled with the tone's colour.
- `Tooltip`: the tooltip never names its trigger. The trigger has a name of its own, from its text or its own `aria-label`, whether the tooltip is shown or not. An `IconButton` takes its `label`. With `describes`, the content describes the trigger (`aria-describedby`) while it is shown. Use it when the content adds something to the name, such as the absolute time of a relative one.
- `Tooltip` `sideOffset`: the distance from the trigger in px. In the changes tab, the handles that widen the commit range put their tooltip 10 px closer to the trigger (`-10`).
- `Tooltip` `wide`: for the tooltips of file paths. The tooltip can grow to the smaller of 640 px and 80% of the window.
- `Tooltip` `scrollHandoff`: for the tooltips of file paths. Suppose the list scrolls while the pointer stays still. With `scrollHandoff`, the tooltip then moves at once to the row now under the pointer. It does not travel with its old row.
- `Popover`: it opens from its `PopoverTrigger`, so the caller keeps no element in its state. The trigger tells that it opens a dialog and whether it is open. The focus goes back to the trigger when the popover closes. `returnFocus={false}` leaves the focus where the content put it, as for the emoji inserted into an editor. `anchor` is only for a popup with no trigger of its own: a box such as the caret's, or an element the popover opens for, such as the tag of a condition. For an element, the focus goes back to what had it when the popover opened. A modal popup holds a close part for screen readers only, which Base UI needs to keep the focus inside. It is out of the Tab order: Escape closes the popup.
- `Popover` `modal={false}`: the popup takes no focus, and the page stays usable. Only the caller closes it, through `open`. The `@` mention candidates and `SuggestionList` use it, because the typing goes on in the field.
- `PopoverPopup` without `label`: the popup is not a dialog. The `@` mention candidates are a listbox inside the popup.
- `SuggestionList`: the conditions that the search field with chips can add. It replaces the menu with `modal={false}` that `s0-confirm` (b) chose: that menu took the focus from the field on the Down arrow key and needed its focus handled by hand. The field is a combobox and keeps the focus. It points at the list with `aria-controls` and at the highlighted option with `aria-activedescendant`. The Down and Up arrow keys move the highlight, Enter chooses the highlighted option, and Escape or leaving the field closes the list. `heading` puts the list's title above the options, outside the list, so it is not one of them. The Base UI Combobox chooses a value for its own field; the search field keeps a free search word and its chips, so it is not built on `Combobox`.
- `Menu`: it opens from its `MenuTrigger`, takes the focus, and gives it back to the trigger as it closes. A chosen item that moves the focus on, such as to a dialog it opened, keeps it there. `anchor` is only for a menu opened for an element with no trigger of its own.
- `Menu`: a list condition whose values are a short list is edited in a menu with a `label`. Examples are the state of MRs, and the visibility and access level of projects. `MenuItem` `selected` marks the current value.
- `MenuItem` `danger`: an item that closes or destroys something, such as closing an MR. It is shown in the error colour.
- `Dialog`: the manual `aria-labelledby` and `id` go away. The `DialogTitle` names the dialog. If Base UI does not link the title by itself, `s2-overlays-internals` links it. `aria-labelledby` stays only for a dialog whose heading is inside its content. An example is the reconnection dialog. Its heading is in `ConnectionView`.
- `DialogActions`: cancel is `plain`, confirm is `primary`, and a destructive confirm is `primary` with `danger`.
- `Dialog` `size="fit"`: the dialog is as wide as the content, up to `sm`. It is for a short notice, such as the one shown while an update installs.
- `Dialog` without `onOpenChange`: the dialog cannot be dismissed.
- `Dialog`: MUI's DialogContentText is not kept. Where it was used, the text is now in the muted colour. Until stage 3, that text was Typography or Box with `textSecondary`. Stage 3 converted that text to a text role.
- `Tabs`: Base UI has no scroll buttons. `s2-navigation-internals` dropped them: no call site showed them, and `overflow="scroll"` scrolls the tabs with no buttons, bringing the selected tab into view. A `value` of `null` selects no tab. A `Tab` may leave out `label` when it has an `icon`.
- `Tabs` `glyphs`: tabs that each show a single emoji or a single icon. They are 36 px tall with no side padding. An emoji is 18 px. An icon takes the size that its own `fontSize` prop sets. The icon on the picker's recent tab has a `fontSize` of `small`, which is 20 px.
- `Tabs` in the emoji picker: the picker uses `glyphs` together with `fill`. It names each tab with `aria-label`. Its recent tab shows only an icon, with no `label`. While the picker shows search results, it sets `value` to `null`. No tab is then selected.
- `Input` `value`: without it, the input keeps its own text. `Input` takes no `defaultValue`. Only the samples of the UI catalog (`src/pages/UiCatalogPage.tsx`) and the mock screens leave it out.
- `Input` `fill` and `TextArea` `fill`: an exception to the rule above that `className` sets the width. `fill` makes the control take the width of its container (was `fullWidth`). Any other width still comes from `className`. It is a prop because 23 call sites in 18 files fill their container. A class in each file's CSS Module would repeat the same rule.
- `Input` `tags?: ReactNode`: content after `leading` and before the text. With `tags`, the field wraps onto more rows. The typed text keeps a width of at least 160 px. Only `ConditionSearchField` uses it, for its applied conditions. `s2-inputs-internals` kept it: the field is built from this `Input` and `SuggestionList`.
- `Input` `onChange` and `TextArea` `onChange`: receive the native change event. With both `onChange` and `onValueChange`, both are called.
- `TextArea`: the component measures the height of its text, as MUI's `TextareaAutosize` did. `field-sizing: content` was not used, because it also sizes the width to the text when the container gives none.
- `TextArea` `onBlur?: (event?: FocusEvent) => void`: with `appearance="bare"`, it is also called without an event when the text area is disabled while it has the focus. MUI's `InputBase` does the same outside a form control. `MarkdownEditor` relies on that call.
- `TextArea` `appearance="bare"`: the text area has no frame, uses the code font, and has 8 px of padding around the text. It is the text area of `MarkdownEditor`, whose editor draws the frame.
- `Field`: Base UI's `Field.Root`. The control inside it draws its frame with `FieldOutline`, the frame's line, which tells the `Field` whether the frame fills its container and whether the label stays on the line. The label sits on the line once Base UI marks the root with `data-filled` or `data-focused`, and turns red with `data-invalid`. `FieldError` shows only while the `Field` is `invalid`. A control outside a `Field` makes a `Field` of its own, which takes the control's `className`; inside a `Field`, the control's `className` goes on its frame.
- `FieldLabel`: Base UI's `Field.Label`, which the control points at with `aria-labelledby`. With `visuallyHidden`, assistive technology reads it but the frame shows no label. `accessibleName` is read in place of the shown text, when the shown text needs the context around it, such as "MR updated from" for "From".
- `Tag` `onRemove` and `removeRender`: the remove button is a `<button>` after the label, and `removeRender` is the element it renders as. A pressable tag that can be removed draws its label as a button of its own beside the remove button.
- `Select` `label`: becomes the pull-down's `aria-label`. It names a pull-down that is not in a `Field` with a visible label.
- `Select` `items`: Base UI's `Select.Root` gets them, and its `Select.Value` shows the chosen item's `selectedLabel`, or else its `label`. `Select` draws its list from them too. An item's `mono` shows its row in the code font, such as a branch name; the shown value stays in the body font, as `BranchSelect` shows it. `selectedLabel` is for an item whose row is richer than the shown value, such as a commit's SHA and title in `LocalChanges`.
- `Combobox` `renderChip?: (item, chipProps) => ReactNode`: draws a chosen item of a multiple Combobox. For example, it draws a label item as a `Tag` with the label's colour swatch. `chipProps` carries the key and attributes the chip needs, and `removeRender`, Base UI's `Combobox.ChipRemove`, which a `Tag` renders its remove button as. It also carries the props of Base UI's `Combobox.Chip`, such as its ref and key handler, so the caller spreads `chipProps` onto the chip's element. Without `renderChip`, the Combobox draws a chip with the item's text.
- `Combobox` `onInputValueChange?: (value, reason: 'input' | 'clear') => void`: called only when the user types or clears the text. It is not called when an item is chosen or when `value` changes. No current caller listened to those changes.
- `Combobox` `placeholder` and `autoFocus`: go to the input.
- `Combobox`: the label, error and description go on the outer `Field`. It is built on the Base UI Combobox (`s0-confirm` (e)); the reasons are in the `done` of `s2-inputs-internals`. `loadingText` and `emptyText` default to the app's messages (see "Texts from the app's messages").
- `Breadcrumbs`: the expand button's name comes from the app's message `common.ui.showPath`. The breadcrumb text has the size of the theme's `body2`.
- `NoStyleElements`: keeps Base UI from writing `<style>` elements, by setting `disableStyleElements` on `CSPProvider`. It wraps the app in `src/main.tsx`. Where else it is needed is in AGENTS.md, "Boundaries and security".

The search field with chips (`ConditionSearchField`) is not in the table, because it is built as `s0-confirm` (b) decides.

## Text roles

Typography's variants become the following 14 roles. The sizes stay those of the theme variant in the second column.

Each role draws its type from a text look in the third column. A text look is a key of `typeScale` and `typeLines` in `src/tokens.ts`. Changing a text look changes every role that draws it. The keys of `typeScale` and `typeLines` used to be the variant names, and the text looks replace them. So the Look column also gives each variant's new key.

| Role | Size (variant) | Look | Where | How a codemod tells it |
|---|---|---|---|---|
| `PaneTitle` | h1 | `paneTitle` | Pane and screen headings | `variant="h1"` |
| `SectionHeading` | h2, h3 | `sectionHeading` at `level={2}`, `sectionSubheading` at `level={3}` | Section headings | `variant="h2"` or `"h3"`. h3 gets `as="h3"` |
| `GroupLabel` | overline | `groupLabel` | Small headings in lists and panels | `variant="overline"` |
| `ItemTitle` | `size="md"` is 15 px (subtitle1), `size="lead"` is 14 px (body1), `size="sm"` is 13 px (body2); lead and sm are bold | `itemTitle` at `size="md"`, `lead` at `size="lead"`, `body` at `size="sm"` | Titles of rows and cards | One of: body2 or body1 with `fontWeight`; body2 with `noWrap`; subtitle1; subtitle2 |
| `Body` | body2 | `body` | Body text of dialogs and panels | body2 with no color and no weight |
| `Lead` | body1 | `lead` | The opening text of a screen | body1 with `textSecondary` |
| `Hint` | caption, or body2 muted | `meta` at `size="sm"`, `body` at `size="md"` | Explanations under a section or a field | Wrapping text whose parent is a Stack or Box |
| `Meta` | caption muted | `meta` | Metadata of a row: path, ref, count, relative time | caption with `noWrap`, or caption whose parent is `Row`, `Bar`, `ListRow` or a `Pressable` with `navItem` |
| `StatusText` | caption or body2 (`size?: 'sm' \| 'md'`) | `body` at `size="md"`, `meta` at `size="sm"` | Loading, no match, failure | `role="status"` or `"note"` |
| `TermLabel` | caption | `meta` | Terms of a definition list | `component="dt"` |
| `TermValue` | body2 | `body` | Values of a definition list | `component="dd"` |
| `Code` | code | None at `size="inherit"`; `code` at `size="md"` | Code fragments | `variant="code"` |
| `IconCount` | iconCount | `iconCount` | A count over an icon | `variant="iconCount"` |
| `MockText` | No variant (body1) | `lead` | Text of the mock screens | In `src/components/mock/` or a `Mock*.tsx` file. Not needed if the mock screens are removed before stage 3 |

Where a Look cell lists more than one look, the first is the role's default. `Code` at `size="inherit"` keeps the size of the text around it.

They are in `src/ui/Text.tsx`. Every role takes these props:
- `as`: its element. Each role has a default.
- `tone`: `inherit`, `ink`, `muted`, `disabled`, `primary`, `error`, `warning` or `success`. `Lead`, `Hint`, `Meta`, `StatusText`, `TermLabel` and `GroupLabel` are muted by default.
- `weight`: `regular`, `medium`, `bold`, or `heavy` for 700.
- `mono`: the code font at the role's size.
- `truncate`, `lines={2}` and `wrap="anywhere"`.
- `line`: `inherit`, or a line height of 16, 20 or 24 px in place of the role's.
- `className`: for placement only.

`SectionHeading` takes `level` (2, or 3 for h3). `Hint`, `StatusText`, `ItemTitle` and `Code` take `size`, with the values that their Look cells list.

`textClass(look, options)` in `src/ui/textClass.ts` gives the same classes for an element that cannot be a role, such as a button's own text or a cell of a code view. `look` has the type `TextLook`. It is a text look from the table, or `key`. `key` gives the code font at the size and line height of `groupLabel`, as on a keyboard key in help text. `options` are the role props `tone`, `weight`, `mono`, `truncate`, `lines`, `wrap` and `line` above, with the same names and values.

`npm run tokens:css` writes each key of `typeScale` into `src/ui/tokens.css` as custom properties named after the key, such as `--text-lead-size` and `--text-lead-line`. `typeScale` also has three keys for rendered Markdown, `markdownTitle`, `markdownHeading` and `markdownSection`. Screens do not read these properties ([Where to make a visual change](ui-design.md#where-to-make-a-visual-change)).

caption splits the most. A caption becomes one of four roles:
- `StatusText` when it has a role
- `Meta` when it has `noWrap` or a row parent
- `TermLabel` when it is a `dt`
- `Hint` when it wraps under a Stack or Box

When the parent is a Box, the attributes cannot tell `Meta` from `Hint`. In the rows of `src/features/mergeRequests` it is usually `Meta`, and in panels and dialogs usually `Hint`.

Hints come in 13 px (body2) and 12 px (caption). Making them one size changes the screens. So the stage 3 step that converts them decides whether to do it, within D5 of the migration plan.

A codemod can decide the role of 368 of the 536 Typography elements (69%):

| Decided by | Elements | Share |
|---|---|---|
| The attributes alone | 274 | 51% |
| Also the parent element, or `fontWeight` in `sx` | 94 | 18% |
| A person | 167 | 31% |
| Rewritten by hand: `RelativeTime` passes its variant as a prop | 1 | 0% |

Of the 167 that a person decides, 112 are captions that are `Meta` or `Hint`, and 34 are muted body2 that are `Body` or `Hint`.

These counts are rough. A codemod that reads the parent from the AST should decide more. For the elements a person decides, the codemod marks them as "`Meta` or `Hint`" and lists them for review.

## Buttons

`Button` and `ButtonLink` take one `kind`:

| `kind` | MUI before | Use |
|---|---|---|
| `primary` | `contained` | The main action: confirm, send, save, connect, the way out of an empty state |
| `secondary` | `outlined` with no color | An action beside the main one: retry, open settings, clear the cache |
| `plain` (default) | `text` or no variant, with no color | An action with no frame: paging, cancel, actions inside a row, reply |
| `neutral` | No variant or `outlined`, with `color="inherit"` | An action in a bar or a toast that takes the surrounding text color |
| `quiet` | `quiet` | Text that can be pressed, with a pencil after it: 24 px, muted, darker on hover |

Three props combine with `kind`:
- `danger` replaces `color="error"`. It marks an action that cannot be undone, and goes with `primary`, `secondary` or `plain`.
- `compact` replaces `size="dense"`. It makes the button 24 px, for buttons in a caption row.
- `pressed` replaces `aria-pressed` and the switch between `contained` and `outlined`. It sets `aria-pressed` and shows the button pressed.

`tone` keeps two looks that no kind gives: `muted` puts the label and the frame in the muted colours (the discard of a draft, `ResolveToggle` while unresolved), and `success` shows `ResolveToggle`'s resolved state. `color="success"` on `ResolveToggle` and `color="primary"` on one button are expected to become `pressed`. `ResolveToggle` means "resolved", so it may look like a `Tag` (which replaces `StatusPill`) instead. `s2-actions-internals` decides this, within D5 of the migration plan.

## Texts from the app's messages

Before the migration, the MUI locale in `src/App.tsx` (`muiLocales`) gave the app the names of five buttons (Alert's close, Autocomplete's clear, open and close, and Breadcrumbs' expand) and Autocomplete's loading and no-options texts.

The `src/ui` components set these texts themselves from shared keys in `src/i18n/messages/*/common.json`. `s1-ui-setup` adds the keys `ui.close`, `ui.clear`, `ui.openOptions`, `ui.closeOptions`, `ui.showPath`, `ui.loading` and `ui.noOptions` to all 10 locales. It also adds `ui.notifications`. `ToastViewport` passes this label to Base UI in place of Base UI's English label.

MUI's translations can serve as a reference. MUI is under the MIT license, so check what the license requires before copying them. `s4-theme` removed `muiLocales`.
