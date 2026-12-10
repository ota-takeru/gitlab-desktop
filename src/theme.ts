import Fade from '@mui/material/Fade'
import { alpha, createTheme, type PaletteMode } from '@mui/material/styles'

import { frame, hairline, panelFrame } from './components/hairline'
import type { Locale } from './i18n/locales'
import { type AvatarTone, baseText, codeFontFamily, derivedTokens, type DiffPalette, fontFamily, grid, gridLine, type PlacePalette, type SyntaxPalette, syntaxTokens, tokens, typeStyle } from './tokens'

export { appBadgeColors, grid, gridLine, type PlacePalette, typeLines } from './tokens'

interface SurfacePalette {
  nav: string
  list: string
  raised: string
  selected: string
  borderStrong: string
  /** Outline of text inputs and editors; at least 3:1 against the surfaces around them. */
  inputBorder: string
}

/** Filled controls such as the primary button, the diff comment button and filled chips. */
interface FillPalette {
  primary: string
  primaryHover: string
  /** Text and icons on a primary fill. */
  primaryText: string
}

declare module '@mui/material/styles' {
  interface Palette {
    diff: DiffPalette
    /** Code token colours for syntax highlighting. */
    syntax: SyntaxPalette
    /** Layered surfaces of the workspace. */
    surface: SurfacePalette
    fill: FillPalette
    avatar: AvatarTone[]
    place: PlacePalette
  }

  interface PaletteOptions {
    diff?: DiffPalette
    syntax?: SyntaxPalette
    surface?: SurfacePalette
    fill?: FillPalette
    avatar?: AvatarTone[]
    place?: PlacePalette
  }

  interface TypographyVariants {
    code: React.CSSProperties
    /** A count shown with an icon, such as the notification bell's. */
    iconCount: React.CSSProperties
    /** The largest heading of a long Markdown document. */
    markdownTitle: React.CSSProperties
    /** The next heading of a long Markdown document, and the largest of a short one. */
    markdownHeading: React.CSSProperties
    /** A section heading of a Markdown document, between the body text and `markdownHeading`. */
    markdownSection: React.CSSProperties
  }

  interface TypographyVariantsOptions {
    code?: React.CSSProperties
    iconCount?: React.CSSProperties
    markdownTitle?: React.CSSProperties
    markdownHeading?: React.CSSProperties
    markdownSection?: React.CSSProperties
  }

  interface TypeText {
    /** Running text of a Markdown document, a step softer than its headings. */
    body: string
  }

}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    code: true
    iconCount: true
  }
}

declare module '@mui/material/InputBase' {
  interface InputBasePropsSizeOverrides {
    /** 28px, for fields in a toolbar. */
    dense: true
  }
}

declare module '@mui/material/TextField' {
  interface TextFieldPropsSizeOverrides {
    /** 28px, for fields in a toolbar. */
    dense: true
  }
}

declare module '@mui/material/Button' {
  interface ButtonPropsVariantOverrides {
    /** Secondary text that is also an action (a label, names and a trailing pencil): no box, it darkens on hover. */
    quiet: true
  }
  interface ButtonPropsSizeOverrides {
    /** 24px, caption-sized, for bars and toggles that sit inside a row of caption text. */
    dense: true
  }
}

const forcedColors = '@media (forced-colors: active)'
const selectedOutline = { outline: '2px solid Highlight', outlineOffset: -2 }

export function createAppTheme(mode: PaletteMode, locale: Locale = 'ja') {
  const palette = tokens[mode]
  const derived = derivedTokens(mode)
  const { selected, onMain } = derived

  return createTheme({
    palette: {
      mode,
      primary: {
        main: palette.primary,
        dark: mode === 'dark' ? palette.primaryFill : palette.primaryStrong,
        light: mode === 'dark' ? palette.primaryStrong : palette.primaryFill,
        contrastText: onMain,
      },
      secondary: {
        main: palette.accent,
        contrastText: onMain,
      },
      background: {
        default: palette.canvas,
        paper: palette.surface,
      },
      text: {
        primary: palette.ink,
        secondary: palette.inkMuted,
        body: palette.inkBody,
        disabled: derived.inkDisabled,
      },
      divider: palette.border,
      action: {
        hover: derived.hover,
        selected,
        focus: derived.focus,
        disabled: derived.disabled,
        disabledBackground: derived.disabledBackground,
      },
      success: { main: palette.success },
      warning: { main: palette.warning },
      error: { main: palette.error },
      info: { main: palette.info },
      diff: palette.diff,
      syntax: syntaxTokens[mode],
      surface: {
        nav: palette.nav,
        list: palette.list,
        raised: palette.raised,
        selected,
        borderStrong: palette.borderStrong,
        inputBorder: palette.inputBorder,
      },
      fill: { primary: palette.primaryFill, primaryHover: palette.primaryFillHover, primaryText: derived.onFill },
      avatar: palette.avatar,
      place: palette.place,
    },
    typography: {
      fontSize: 13,
      fontWeightBold: 600,
      fontFamily: fontFamily(locale),
      code: { fontFamily: codeFontFamily, ...typeStyle('code') },
      h1: typeStyle('h1'),
      h2: typeStyle('h2'),
      h3: typeStyle('h3'),
      body1: typeStyle('body1'),
      body2: typeStyle('body2'),
      subtitle1: typeStyle('subtitle1'),
      subtitle2: typeStyle('subtitle2'),
      caption: typeStyle('caption'),
      overline: typeStyle('overline'),
      iconCount: { fontVariantNumeric: 'tabular-nums', ...typeStyle('iconCount') },
      markdownTitle: typeStyle('markdownTitle'),
      markdownHeading: typeStyle('markdownHeading'),
      markdownSection: typeStyle('markdownSection'),
    },
    // Radii are 4 (small) or 8 (standard): `borderRadius: 1` or `2` in sx.
    shape: {
      borderRadius: 4,
    },
    spacing: 2 * grid,
    // MUI transitions (Dialog, Menu, Collapse, the tab indicator) follow the system's reduced-motion setting.
    motion: { reducedMotion: 'system' },
    // A reaction starts on the frame of the input: hover and press feedback within 80–120ms, and
    // movement (tab indicator, menus, dialogs) within 160ms. MUI's default curve eases in, which
    // holds the first frames back, so the default is a decelerating curve that moves at once.
    transitions: {
      duration: { shortest: 80, shorter: 100, short: 120, standard: 160, complex: 200, enteringScreen: 160, leavingScreen: 120 },
      easing: { easeInOut: 'cubic-bezier(0, 0, 0.2, 1)' },
    },
    components: {
      MuiButtonBase: {
        defaultProps: { disableRipple: true },
        styleOverrides: {
          root: {
            '&:focus-visible': { outline: `2px solid ${palette.primary}`, outlineOffset: 1 },
            [forcedColors]: { '&:focus-visible': { outlineColor: 'Highlight' } },
          },
        },
      },
      MuiCssBaseline: {
        styleOverrides: {
          // A touchpad swipe past the end of the scrollable content would otherwise drag the whole window
          // (the WebView's overscroll and back/forward swipe) until the fingers lift.
          'html, body': { overscrollBehavior: 'none' },
          body: {
            minWidth: 360,
            ...baseText,
          },
          '*': {
            scrollbarColor: `${palette.borderStrong} transparent`,
            scrollbarWidth: 'thin',
          },
          '::selection': { backgroundColor: alpha(palette.primary, 0.3) },
          // GitLab text may be Arabic or Hebrew in an otherwise left-to-right page. Each paragraph takes
          // its direction from its own first letter, so such a title or comment reads and aligns right
          // to left while the interface text stays as it is.
          'p, li, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, figcaption, td, th, textarea, input': { unicodeBidi: 'plaintext' },
          // High contrast replaces background colours, so states drawn only with a fill or a bar need a shape.
          [forcedColors]: {
            ':focus-visible': { outlineColor: 'Highlight' },
            '[aria-current="true"], [aria-current="page"]': { outline: '2px solid Highlight', outlineOffset: -2 },
            '[data-kind="add"]:not(.split-number)': { borderInlineStart: '3px solid CanvasText' },
            '[data-kind="remove"]:not(.split-number)': { borderInlineStart: '3px dashed CanvasText' },
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
          size: 'small',
        },
        styleOverrides: {
          root: {
            borderRadius: 4,
            fontWeight: 500,
            textTransform: 'none',
            whiteSpace: 'nowrap',
            minHeight: 32,
            padding: '4px 12px',
            fontSize: '0.8125rem',
            // MUI's 1.75 line makes a 32.75px button, half a pixel off the 32px icon buttons beside it.
            lineHeight: gridLine(5),
            '&.MuiButton-sizeSmall': { minHeight: 32, padding: '4px 12px', fontSize: '0.8125rem', lineHeight: gridLine(5) },
            variants: [
              {
                props: { size: 'dense' },
                style: { '&&': { fontSize: '0.75rem', minHeight: 24, padding: '0 8px', '--edge-inset': '8px' }, '& .MuiButton-startIcon': { marginLeft: -2, marginRight: 4, '& > *:nth-of-type(1)': { fontSize: 14 } }, '& .MuiButton-endIcon': { marginLeft: 4, marginRight: -2, '& > *:nth-of-type(1)': { fontSize: 14 } } },
              },
              {
                props: { variant: 'quiet' },
                style: {
                  '&&': { color: palette.inkMuted, fontSize: '0.75rem', fontWeight: 400, minHeight: 24, minWidth: 0, padding: 0, textAlign: 'left', whiteSpace: 'normal', '--edge-inset': '0px' },
                  '&:hover': { backgroundColor: 'transparent', color: palette.ink },
                  '& .MuiButton-endIcon': { color: palette.inkMuted, marginLeft: 4, marginRight: 0, opacity: 0.6, '& > *:nth-of-type(1)': { fontSize: 14 } },
                  '&:hover .MuiButton-endIcon': { color: palette.ink, opacity: 1 },
                },
              },
            ],
          },
          // The ring sits apart from the fill in the text colour, so it shows even when the fill is the focus colour.
          // Disabled fills keep MUI's disabled colours, so a primary button never looks pressable while disabled.
          contained: { '&:focus-visible': { outlineColor: palette.ink, outlineOffset: 2 }, [forcedColors]: { '&:focus-visible': { outlineColor: 'Highlight' } }, '&.MuiButton-colorPrimary:not(.Mui-disabled)': { backgroundColor: palette.primaryFill, color: derived.onFill, '&:hover': { backgroundColor: palette.primaryFillHover } } },
          outlined: { '&.MuiButton-colorPrimary': { borderColor: palette.borderStrong, color: palette.ink, '&:hover': { borderColor: palette.borderStrong, backgroundColor: alpha(palette.ink, 0.05) } } },
          // A frameless button's padding, which edgeRow() takes back at the start or end of a row (components/edges).
          text: { '--edge-inset': '12px', '&.MuiButton-colorPrimary': { color: mode === 'dark' ? palette.primaryStrong : palette.primary } },
          startIcon: { marginRight: 8, '& > *:nth-of-type(1)': { fontSize: 16 } },
        },
      },
      MuiIconButton: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          root: { borderRadius: 4, color: palette.inkMuted, '&:hover': { backgroundColor: alpha(palette.ink, 0.07), color: palette.ink } },
          // Default and small icons are set to 18px, so the button stays 32px; an icon with fontSize="inherit" follows the button's own
          // font size, so `<IconButton sx={{ fontSize: 14 }}><Icon fontSize="inherit" /></IconButton>` gives a 14px icon.
          sizeSmall: { fontSize: 18, padding: 7, '--edge-inset': '7px', '& .MuiSvgIcon-fontSizeMedium, & .MuiSvgIcon-fontSizeSmall': { fontSize: 18 } },
        },
      },
      // MUI scales icon sizes by the 13px body size (13/14), which makes 18.57, 22.29 and 32.5px icons
      // and lifts the rows that hold them off the grid. These are MUI's own sizes, kept whole.
      MuiSvgIcon: {
        styleOverrides: { fontSizeSmall: { fontSize: 20 }, fontSizeMedium: { fontSize: 24 }, fontSizeLarge: { fontSize: 32 } },
      },
      // A divider takes no room: its line is drawn over the edge, so the rows after it stay on the grid.
      MuiDivider: {
        styleOverrides: {
          root: { border: 0, height: 0, position: 'relative', '&::after': { borderColor: palette.border, borderStyle: 'solid', borderWidth: '1px 0 0', content: '""', left: 0, pointerEvents: 'none', position: 'absolute', right: 0, top: 0 } },
          vertical: { height: 'auto', width: 0, '&::after': { borderWidth: '0 0 0 1px', bottom: 0, right: 'auto' } },
        },
      },
      MuiTooltip: {
        defaultProps: { disableInteractive: true, enterDelay: 350, slots: { transition: Fade } },
        styleOverrides: {
          tooltip: { backgroundColor: palette.tooltip, ...frame({ color: palette.borderStrong }), color: derived.tooltipInk, fontSize: '0.75rem', fontWeight: 400, lineHeight: gridLine(4), padding: '4px 8px' },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
            boxShadow: 'none',
            // Frames are drawn over the edge (see hairline.ts), so a framed box keeps the grid inside and after it.
            ...panelFrame({ color: palette.border }),
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
          outlined: { border: 0, ...panelFrame({ color: palette.border }) },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            fontWeight: 500,
            height: 20,
            fontSize: '0.6875rem',
            // An icon given fontSize="inherit" (the MR state glyph) would otherwise take the chip's 11px text size.
            '& .MuiChip-icon': { fontSize: 14 },
          },
          label: {
            lineHeight: gridLine(4),
            paddingLeft: 8,
            paddingRight: 8,
          },
          // Neutral chips are metadata such as labels; they recede behind titles and coloured states.
          outlined: { borderColor: palette.borderStrong, '&.MuiChip-colorDefault': { color: palette.inkMuted, fontWeight: 400 } },
          filled: { '&.MuiChip-colorPrimary': { backgroundColor: palette.primaryFill, color: derived.onFill } },
          icon: { fontSize: 14, marginLeft: 4 },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 4,
            minHeight: 32,
            padding: '4px 8px',
            '&.Mui-selected': {
              backgroundColor: selected,
              '&:hover': { backgroundColor: mode === 'dark' ? alpha(palette.ink, 0.12) : alpha(palette.primary, 0.14) },
            },
            [forcedColors]: { '&.Mui-selected': selectedOutline },
          },
        },
      },
      MuiListItemIcon: {
        styleOverrides: {
          root: {
            minWidth: 32,
            color: 'inherit',
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          // The first tab's label meets the edge line under edgeRow(), as a text button's does.
          root: { minHeight: 40, '--edge-inset': '12px' },
          indicator: { height: 2, borderRadius: 2, zIndex: 1, [forcedColors]: { forcedColorAdjust: 'none', backgroundColor: 'Highlight' } },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            fontSize: '0.8125rem',
            fontWeight: 500,
            lineHeight: gridLine(5),
            minHeight: 40,
            minWidth: 0,
            padding: '8px 12px',
            textTransform: 'none',
            color: palette.inkMuted,
            '&.Mui-selected': { color: palette.ink, fontWeight: 600 },
            '& .MuiTab-iconWrapper': { fontSize: 16 },
            // Inside the ring of the tab, so the scrolling tab bar does not clip it.
            '&:focus-visible': { outlineOffset: -2 },
          },
        },
      },
      MuiTextField: {
        defaultProps: {
          size: 'small',
        },
      },
      MuiFormControl: {
        defaultProps: { size: 'small' },
      },
      MuiSelect: {
        defaultProps: { size: 'small' },
      },
      // Every field marks its box with the app's own data-field, which the grid audit and tests find it by (D5).
      MuiInputBase: { defaultProps: { ...({ 'data-field': '' } as object) } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            backgroundColor: palette.raised,
            fontSize: '0.8125rem',
            lineHeight: gridLine(5),
            '& .MuiOutlinedInput-notchedOutline': { borderColor: palette.inputBorder },
            '&:hover:not(.Mui-focused, .Mui-error, .Mui-disabled) .MuiOutlinedInput-notchedOutline': { borderColor: palette.inkMuted },
            '&.MuiInputBase-sizeSmall .MuiSelect-select': { height: 20, lineHeight: '20px', minHeight: 0 },
            '&.MuiInputBase-multiline.MuiInputBase-sizeSmall': { paddingBottom: 6, paddingTop: 6 },
          },
          // A small field or select is 32px, the height of the buttons beside it, and a dense one is 28px, for
          // toolbars. MUI marks the size only on the root, so it is read from the owner state.
          input: ({ ownerState }) => {
            const inset = ownerState.multiline ? undefined : ownerState.size === 'small' ? 6 : ownerState.size === 'dense' ? 4 : undefined
            return inset === undefined ? {} : { height: 20, lineHeight: '20px', paddingBottom: inset, paddingTop: inset }
          },
        },
      },
      MuiInputLabel: {
        styleOverrides: { root: { fontSize: '0.8125rem', lineHeight: gridLine(5) } },
      },
      // MUI's own 2.5px around an autocomplete's text made a 37px field; the root's 6px alone keeps it 32px.
      MuiAutocomplete: {
        defaultProps: { size: 'small' },
        styleOverrides: { inputRoot: { '&.MuiInputBase-sizeSmall .MuiAutocomplete-input': { paddingBottom: 0, paddingTop: 0 } } },
      },
      // Menus and popovers otherwise take a height-based "auto" time, which grows with long menus.
      // Overlays fade in place; MUI's default also scales them from their anchor.
      MuiPopover: {
        defaultProps: { slots: { transition: Fade }, transitionDuration: { enter: 160, exit: 100 } },
      },
      MuiMenu: {
        defaultProps: { slots: { transition: Fade }, transitionDuration: { enter: 160, exit: 100 } },
        styleOverrides: { paper: { ...frame({ color: palette.border }), boxShadow: derived.shadowPopup } },
      },
      MuiSnackbar: {
        defaultProps: { slots: { transition: Fade } },
      },
      MuiMenuItem: {
        styleOverrides: { root: { fontSize: '0.8125rem', minHeight: 32, [forcedColors]: { '&.Mui-selected': selectedOutline } } },
      },
      MuiDialog: {
        styleOverrides: { paper: { backgroundColor: palette.surface, borderRadius: 8, ...frame({ color: palette.border }) } },
      },
      MuiDialogTitle: {
        styleOverrides: { root: { fontSize: '0.9375rem', fontWeight: 600, padding: '16px 24px 8px', '&:has(+ .MuiDialogContent-dividers)': hairline('bottom', { color: palette.border }) } },
      },
      MuiDialogContent: {
        styleOverrides: { dividers: { border: 0 } },
      },
      MuiDialogActions: {
        styleOverrides: { root: { '.MuiDialogContent-dividers + &': hairline('top', { color: palette.border }) } },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            alignItems: 'center',
            border: 0,
            ...frame({ color: 'transparent' }),
            fontSize: '0.8125rem',
            padding: '0 12px',
            '&.MuiAlert-colorError': { outlineColor: alpha(palette.error, 0.35) },
            '&.MuiAlert-colorWarning': { outlineColor: alpha(palette.warning, 0.35) },
            '&.MuiAlert-colorInfo': { outlineColor: alpha(palette.info, 0.35) },
            '&.MuiAlert-colorSuccess': { outlineColor: alpha(palette.success, 0.35) },
            // A toast floats over lists and diffs, so it needs its own opaque surface.
            '.MuiSnackbar-root &': { backgroundColor: palette.raised, boxShadow: derived.shadowToast },
            // A milestone notice is filled with the success colour instead.
            '.MuiSnackbar-root &.MuiAlert-filled.MuiAlert-colorSuccess': { backgroundColor: palette.success, color: onMain, outlineColor: palette.success },
          },
          icon: { fontSize: 18, padding: '8px 0' },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            borderColor: palette.border,
            color: palette.inkMuted,
            fontSize: '0.75rem',
            fontWeight: 500,
            lineHeight: gridLine(5),
            // The same height as the buttons in the toolbars they share.
            minHeight: 32,
            padding: '4px 12px',
            textTransform: 'none',
            // The inset bar marks the choice by shape as well as by colour.
            '&.Mui-selected': { backgroundColor: alpha(palette.ink, 0.1), boxShadow: `inset 0 -2px 0 ${palette.primary}`, color: palette.ink, fontWeight: 600 },
            [forcedColors]: { '&.Mui-selected': selectedOutline },
          },
        },
      },
      // A small checkbox or radio is a 32px square with an 18px box, and its label pulls it back so the
      // box sits on the column's edge and the label text starts 24px in (`pl: 3` for text under it). A small
      // switch pads its track by the same 7px, so it lines up the same way.
      MuiCheckbox: {
        defaultProps: { size: 'small' },
        styleOverrides: { sizeSmall: { padding: 7, '& .MuiSvgIcon-root': { fontSize: 18 } } },
      },
      MuiRadio: {
        defaultProps: { size: 'small' },
        styleOverrides: { sizeSmall: { padding: 7, '& .MuiSvgIcon-root': { fontSize: 18 } } },
      },
      MuiFormControlLabel: {
        styleOverrides: { root: { marginLeft: -8 } },
      },
      // Without flex gap a spaced Stack zeroes its children's margins, so offsets such as a back
      // button's negative margin or a helper text's spacing were silently dropped.
      MuiStack: {
        defaultProps: { useFlexGap: true },
      },
      MuiSwitch: {
        defaultProps: { size: 'small' },
      },
    },
  })
}
