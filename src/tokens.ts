/**
 * The design tokens: colours, type and the grid, defined once (D6 of docs/base-ui-migration.md).
 * The MUI theme (src/theme.ts) reads them, and `npm run tokens:css` writes them as CSS custom properties to
 * src/ui/tokens.css, where `data-theme="light"` or `"dark"` on the root element picks the mode.
 * This module imports nothing at run time, so Node can load it for the generator.
 */
import type { Locale } from './i18n/locales'

export type Mode = 'light' | 'dark'

export interface SyntaxPalette {
  keyword: string
  string: string
  comment: string
  number: string
  title: string
  type: string
  attribute: string
  tag: string
  variable: string
}

export interface DiffPalette {
  /** Code on unchanged lines; on the dark theme a step below comments, so they stand out from the code. */
  text: string
  addedBackground: string
  deletedBackground: string
  addedText: string
  deletedText: string
  /** Text matched by the in-diff search. */
  searchMatchBackground: string
  searchMatchText: string
}

/** Each place in the navigation has its own colour, so it is found by colour as well as by its icon and name. */
export interface PlacePalette {
  mergeRequests: string
  projects: string
  notifications: string
}

/** Initial avatars use quiet tints that never read as a state colour. */
export interface AvatarTone {
  background: string
  text: string
}

export interface Tokens {
  canvas: string
  nav: string
  list: string
  surface: string
  raised: string
  ink: string
  inkBody: string
  inkMuted: string
  border: string
  borderStrong: string
  /** Outline of text inputs; at least 3:1 against the input and the surfaces around it. */
  inputBorder: string
  primary: string
  primaryStrong: string
  /** Background of filled primary controls; white text must stay readable on it. */
  primaryFill: string
  /** Darker, opaque hover of the fill, so white text keeps its contrast. */
  primaryFillHover: string
  accent: string
  success: string
  warning: string
  error: string
  info: string
  tooltip: string
  diff: DiffPalette
  avatar: AvatarTone[]
  place: PlacePalette
}

/**
 * The layout grid. Every line box, control height and gap is a whole number of steps, so rows built
 * from text, chips and buttons share the same pixel edges instead of drifting by fractions of a pixel.
 */
export const grid = 4
/** A line height of whole grid steps, in px: a unitless ratio such as 1.45 × 12px leaves a 17.4px line. */
export const gridLine = (steps: number) => `${steps * grid}px`

/** The unread mark drawn over the taskbar button (lib/appBadge); the taskbar follows neither the app's light nor dark theme. */
export const appBadgeColors = { fill: '#e01e5a', text: '#ffffff' } as const

/** The line height of each text variant, in grid steps, so a mark can be sized to a variant's first line (components/rows). */
export const typeLines = { body1: 6, body2: 5, caption: 5, code: 5, h1: 6, h2: 5, h3: 5, iconCount: 4, markdownHeading: 7, markdownSection: 6, markdownTitle: 9, overline: 4, subtitle1: 6, subtitle2: 5 } as const

// GitHub-like token colours, readable on both the plain and the added/removed diff backgrounds.
export const syntaxTokens: Record<Mode, SyntaxPalette> = {
  light: { keyword: '#cf222e', string: '#0a3069', comment: '#57606a', number: '#0550ae', title: '#7339d0', type: '#953800', attribute: '#0550ae', tag: '#116329', variable: '#953800' },
  dark: { keyword: '#f0766d', string: '#94c0e4', comment: '#9da5b0', number: '#6eace4', title: '#bc97e4', type: '#e49550', attribute: '#6eace4', tag: '#72cf7b', variable: '#e49550' },
}

// Neutral grays, blue only for selection and the primary action.
export const tokens: Record<Mode, Tokens> = {
  light: {
    canvas: '#ffffff', nav: '#f1f3f5', list: '#f8f9fb', surface: '#ffffff', raised: '#ffffff',
    ink: '#1b1f24', inkBody: '#333a42', inkMuted: '#5d6672', border: '#e3e6ea', borderStrong: '#cfd4da', inputBorder: '#848c96',
    primary: '#2860c4', primaryStrong: '#1f56b8', primaryFill: '#2f6fde', primaryFillHover: '#2459b8', accent: '#6f45d8',
    success: '#1a7440', warning: '#8c5800', error: '#b5352f', info: '#0a6676', tooltip: '#24292f',
    diff: { text: '#1b1f24', addedBackground: '#e6f4ea', deletedBackground: '#fbe9eb', addedText: '#1a6b34', deletedText: '#a3242f', searchMatchBackground: '#fff0b3', searchMatchText: '#1b1f24' },
    avatar: [
      { background: '#e3e8f4', text: '#3a4a6b' },
      { background: '#e0efec', text: '#2f5a52' },
      { background: '#f2eadf', text: '#6b4f2a' },
      { background: '#ece5f3', text: '#58447a' },
    ],
    place: { mergeRequests: '#2860c4', projects: '#0b6e5f', notifications: '#9a5700' },
  },
  dark: {
    canvas: '#1a1c20', nav: '#0c0d0f', list: '#131417', surface: '#1a1c20', raised: '#2a2c32',
    ink: '#eceef1', inkBody: '#e2e5e9', inkMuted: '#a1a8b2', border: '#3a3d45', borderStrong: '#4d515a', inputBorder: '#7e848e',
    primary: '#7aa7ee', primaryStrong: '#a3c2f5', primaryFill: '#2e66c8', primaryFillHover: '#2858b0', accent: '#a990ea',
    success: '#5cbf8e', warning: '#dca54f', error: '#f07c7c', info: '#5bb8d4', tooltip: '#2a2c32',
    diff: { text: '#c6cad0', addedBackground: '#17392a', deletedBackground: '#452128', addedText: '#c6cad0', deletedText: '#c6cad0', searchMatchBackground: '#5c4a12', searchMatchText: '#eceef1' },
    avatar: [
      { background: '#2d3446', text: '#b9c6e4' },
      { background: '#263b37', text: '#a9d3c9' },
      { background: '#3d3428', text: '#e0c9a6' },
      { background: '#352f42', text: '#cdbfe6' },
    ],
    place: { mergeRequests: '#7aa7ee', projects: '#4fbfa9', notifications: '#e0a650' },
  },
}

/** A colour at an opacity, written as MUI's alpha() writes it: `rgba(r, g, b, a)`. Takes #rrggbb. */
export function alpha(hex: string, opacity: number) {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

/** Colours derived from the tokens, used by both the MUI theme and the CSS. */
export function derivedTokens(mode: Mode) {
  const palette = tokens[mode]
  const dark = mode === 'dark'
  return {
    /** A selected row or item. */
    selected: alpha(palette.primary, dark ? 0.18 : 0.1),
    /** A selected row under the pointer. */
    selectedHover: dark ? alpha(palette.ink, 0.12) : alpha(palette.primary, 0.14),
    hover: alpha(palette.ink, dark ? 0.05 : 0.04),
    focus: alpha(palette.primary, 0.2),
    disabled: alpha(palette.ink, 0.38),
    disabledBackground: alpha(palette.ink, 0.1),
    inkDisabled: alpha(palette.ink, 0.42),
    /** Text on the main colour: white on the light theme's dark blue, dark ink on the dark theme's light blue. */
    onMain: dark ? palette.nav : '#ffffff',
    /** Text and icons on a primary fill. */
    onFill: '#ffffff',
    tooltipInk: '#eef1f5',
    /** Selected text. */
    selection: alpha(palette.primary, 0.3),
    shadowPopup: `0 8px 24px ${alpha('#000000', dark ? 0.45 : 0.12)}`,
    shadowToast: `0 8px 24px ${alpha('#000000', dark ? 0.45 : 0.16)}`,
    /** A control raised over the content beneath it, such as a floating icon button. */
    shadowRaised: `0 3px 1px -2px ${alpha('#000000', 0.2)}, 0 2px 2px 0 ${alpha('#000000', 0.14)}, 0 1px 5px 0 ${alpha('#000000', 0.12)}`,
    /** The thumb of a switch. */
    shadowThumb: `0 2px 1px -1px ${alpha('#000000', 0.2)}, 0 1px 1px 0 ${alpha('#000000', 0.14)}, 0 1px 3px 0 ${alpha('#000000', 0.12)}`,
    /** A popover, and a menu that leaves the page usable: MUI's shadow 8. */
    shadowPopover: `0 5px 5px -3px ${alpha('#000000', 0.2)}, 0 8px 10px 1px ${alpha('#000000', 0.14)}, 0 3px 14px 2px ${alpha('#000000', 0.12)}`,
    /** A dialog: MUI's shadow 24. */
    shadowDialog: `0 11px 15px -7px ${alpha('#000000', 0.2)}, 0 24px 38px 3px ${alpha('#000000', 0.14)}, 0 9px 46px 8px ${alpha('#000000', 0.12)}`,
    /** The page behind a dialog. */
    backdrop: alpha('#000000', 0.5),
  }
}

// Han characters take a different form in each CJK language, so the language's own font comes first.
// Other languages start with the Japanese fonts for Japanese text from GitLab. The rest follow, so a
// character a font lacks, such as a simplified Chinese one in Japanese fonts, falls back the same way
// on every machine.
// App Sans JP, SC, TC and KR are Noto Sans CJK moved to Latin text's centre (public/boot.css,
// scripts/build-fonts.py); the system fonts after them only draw what those subsets leave out.
const japaneseFonts = '"App Sans JP", "Noto Sans JP", "Yu Gothic UI", Meiryo'
const cjkFonts: Partial<Record<Locale, string>> = {
  ja: japaneseFonts,
  'zh-Hans': '"App Sans SC", "Noto Sans SC", "Microsoft YaHei UI", "Microsoft YaHei"',
  'zh-Hant': '"App Sans TC", "Noto Sans TC", "Microsoft JhengHei UI", "Microsoft JhengHei"',
  ko: '"App Sans KR", "Noto Sans KR", "Malgun Gothic"',
}
/** The CJK locales whose own fonts come first; every other locale starts with the Japanese fonts. */
export const cjkLocales = Object.keys(cjkFonts) as Locale[]

/** The interface font stack for a locale. */
export function fontFamily(locale: Locale = 'ja') {
  const first = cjkFonts[locale] ?? japaneseFonts
  const languageFonts = [first, ...Object.values(cjkFonts).filter((fonts) => fonts !== first)].join(', ')
  // The balanced faces (public/boot.css) are Segoe UI with metrics that put Latin text in the middle of its line box.
  return `"Segoe UI Variable Balanced", "Segoe UI Balanced", Inter, "Segoe UI Variable Text", "Segoe UI", ${languageFonts}, system-ui, sans-serif`
}

export const codeFontFamily = '"Cascadia Code", "Cascadia Mono", "SFMono-Regular", Consolas, monospace'

interface TypeRole {
  fontSize?: string
  fontWeight?: number
  letterSpacing?: string | number
}

/** The text roles. Each line height is `typeLines` in grid steps. subtitle2 keeps MUI's size for the 13px base. */
export const typeScale: Record<keyof typeof typeLines, TypeRole> = {
  code: { fontSize: '0.8125rem' },
  h1: { fontSize: '1.125rem', fontWeight: 700, letterSpacing: '-0.01em' },
  h2: { fontSize: '0.9375rem', fontWeight: 600, letterSpacing: 0 },
  h3: { fontSize: '0.8125rem', fontWeight: 600 },
  body1: { fontSize: '0.875rem' },
  body2: { fontSize: '0.8125rem' },
  // Titles of list rows, so they stand out from the metadata around them.
  subtitle1: { fontSize: '0.9375rem', fontWeight: 600 },
  subtitle2: {},
  caption: { fontSize: '0.75rem', letterSpacing: 0 },
  overline: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.06em' },
  iconCount: { fontSize: '0.6875rem', fontWeight: 700, letterSpacing: 0 },
  markdownTitle: { fontSize: '1.625rem', fontWeight: 700 },
  markdownHeading: { fontSize: '1.25rem', fontWeight: 600 },
  markdownSection: { fontSize: '1.0625rem', fontWeight: 600 },
}

/** A text role as MUI typography: its size, weight and spacing, and its line height on the grid. */
export const typeStyle = (role: keyof typeof typeLines) => ({ ...typeScale[role], lineHeight: gridLine(typeLines[role]) })

/** The base text of the page: body2's size on a five-step line. */
export const baseText = { fontSize: '0.8125rem', lineHeight: gridLine(5) } as const

/** The weight of `strong` and `b`, and MUI's bold weight. */
export const boldWeight = 600

const kebab = (name: string) => name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)

/** The colour custom properties of a mode, by name without the leading `--`. */
export function colorVariables(mode: Mode): Record<string, string> {
  const { diff, avatar, place, ...flat } = tokens[mode]
  const variables: Record<string, string> = {}
  for (const [name, value] of Object.entries(flat)) variables[kebab(name)] = value
  for (const [name, value] of Object.entries(derivedTokens(mode))) variables[kebab(name)] = value
  for (const [name, value] of Object.entries(diff)) variables[`diff-${kebab(name)}`] = value
  for (const [name, value] of Object.entries(syntaxTokens[mode])) variables[`syntax-${kebab(name)}`] = value
  for (const [name, value] of Object.entries(place)) variables[`place-${kebab(name)}`] = value
  avatar.forEach((tone, index) => {
    variables[`avatar-${index + 1}-background`] = tone.background
    variables[`avatar-${index + 1}-text`] = tone.text
  })
  return variables
}

/** The custom properties that do not change with the mode or the locale. */
export function sharedVariables(): Record<string, string> {
  const variables: Record<string, string> = { grid: `${grid}px`, 'font-code': codeFontFamily, 'text-base-size': baseText.fontSize, 'text-base-line': baseText.lineHeight, 'text-bold-weight': String(boldWeight) }
  for (const role of Object.keys(typeScale) as (keyof typeof typeLines)[]) {
    const { fontSize, fontWeight, letterSpacing } = typeScale[role]
    const name = kebab(role)
    if (fontSize !== undefined) variables[`text-${name}-size`] = fontSize
    if (fontWeight !== undefined) variables[`text-${name}-weight`] = String(fontWeight)
    if (letterSpacing !== undefined) variables[`text-${name}-spacing`] = String(letterSpacing)
    variables[`text-${name}-line`] = gridLine(typeLines[role])
  }
  return variables
}

const block = (selector: string, variables: Record<string, string>) =>
  `${selector} {\n${Object.entries(variables).map(([name, value]) => `  --${name}: ${value};`).join('\n')}\n}\n`

/** The text of src/ui/tokens.css. */
export function tokensCss() {
  return [
    '/* Generated from src/tokens.ts by `npm run tokens:css`. Do not edit. */\n',
    block(':root', { ...sharedVariables(), 'font-sans': fontFamily('ja') }),
    ...cjkLocales.filter((locale) => locale !== 'ja').map((locale) => block(`:root:lang(${locale})`, { 'font-sans': fontFamily(locale) })),
    block(':root[data-theme="light"]', colorVariables('light')),
    block(':root[data-theme="dark"]', colorVariables('dark')),
  ].join('\n')
}
