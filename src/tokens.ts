/**
 * The design tokens: colours, type and the grid, defined once (D6 of docs/base-ui-migration.md).
 * `npm run tokens:css` writes them as CSS custom properties to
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

export const columnWidths = {
  navigator: 240, side: 340, sideNarrow: 280, settings: 220, detail: 160, thread: 28,
  blame: 72, lineNumber: 44, linePair: 88, fold: 16,
} as const
export const widthThresholds = {
  windowSmall: 600, windowMedium: 900, windowLarge: 1200, navCollapse: 1000,
  discussion: 960, discussionWide: 1168, overview: 1200,
  diffTree: 820, diffTreeSplit: 1100, diffOutline: 952, diffOutlineSplit: 1080, lineOrigin: 780, lineOriginSplit: 1140,
} as const

const motion = {
  fast: 100, base: 160, slow: 240, instant: 0, stagger: 35,
  celebration: 320, ring: 600, ringDelay: 120, flash: 2000,
  spinner: 1400, stateSpin: 1600, cursor: 1100,
}
const easing = {
  linear: 'linear', inOut: 'ease-in-out',
  enter: 'cubic-bezier(0, 0, 0.2, 1)', move: 'cubic-bezier(0.2, 0, 0, 1)',
  bounce: 'cubic-bezier(0.34, 1.56, 0.64, 1)', blink: 'steps(2, start)',
}
const layers = {
  behind: -1, raised: 1, sticky: 2, paneOverlay: 3, navOverlay: 1200, navControls: 1201,
  popup: 1300, toast: 1400, tooltip: 1500, dev: 1501,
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

/** The line height of each text role, in grid steps, so a mark can be sized to a role's first line (ui/Row). */
export const typeLines = { body: 5, code: 5, groupLabel: 4, iconCount: 4, itemTitle: 6, lead: 6, markdownHeading: 7, markdownSection: 6, markdownTitle: 9, meta: 5, paneTitle: 6, sectionHeading: 5, sectionSubheading: 5 } as const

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

export const themeColors = { light: tokens.light.canvas, dark: tokens.dark.canvas } as const

/** A colour at an opacity, written as MUI's alpha() writes it: `rgba(r, g, b, a)`. Takes #rrggbb. */
export function alpha(hex: string, opacity: number) {
  const [r, g, b] = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${opacity})`
}

/** Colours derived from the tokens, used by the CSS. */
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
    choiceHover: alpha(palette.primary, 0.04),
    iconHover: alpha(palette.ink, 0.07),
    togglePressed: alpha(palette.ink, 0.1),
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

/**
 * The type of the text roles (src/ui/Text.tsx), named by role (D2 of docs/base-ui-migration.md). Each line height
 * is `typeLines` in grid steps. A size serves more than one role: `meta` is also the size of a small hint, a
 * term and a short status, `body` that of a row's small title and a definition's value.
 */
export const typeScale: Record<keyof typeof typeLines, TypeRole> = {
  code: { fontSize: '0.8125rem' },
  paneTitle: { fontSize: '1.125rem', fontWeight: 700, letterSpacing: '-0.01em' },
  sectionHeading: { fontSize: '0.9375rem', fontWeight: 600, letterSpacing: 0 },
  sectionSubheading: { fontSize: '0.8125rem', fontWeight: 600 },
  lead: { fontSize: '0.875rem' },
  body: { fontSize: '0.8125rem' },
  // Titles of list rows, so they stand out from the metadata around them.
  itemTitle: { fontSize: '0.9375rem', fontWeight: 600 },
  meta: { fontSize: '0.75rem', letterSpacing: 0 },
  groupLabel: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.06em' },
  iconCount: { fontSize: '0.6875rem', fontWeight: 700, letterSpacing: 0 },
  markdownTitle: { fontSize: '1.625rem', fontWeight: 700 },
  markdownHeading: { fontSize: '1.25rem', fontWeight: 600 },
  markdownSection: { fontSize: '1.0625rem', fontWeight: 600 },
}

/** The base text of the page: the body size on a five-step line. */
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
  variables.body = flat.inkBody
  variables.muted = flat.inkMuted
  variables['line-subtle'] = alpha(flat.ink, 0.08)
  variables['line-default'] = flat.border
  variables['line-strong'] = flat.borderStrong
  variables.pressed = alpha(flat.ink, 0.16)
  return variables
}

/** The custom properties that do not change with the mode or the locale. */
export function sharedVariables(): Record<string, string> {
  const variables: Record<string, string> = { ...motionVariables(false), 'font-code': codeFontFamily, 'text-base-size': baseText.fontSize, 'text-base-line': baseText.lineHeight, 'text-bold-weight': String(boldWeight) }
  for (const [key, value] of Object.entries(layers)) variables['z-' + kebab(key)] = String(value)
  for (const [key, value] of Object.entries(easing)) variables['ease-' + kebab(key)] = value
  for (const [key, value] of Object.entries(columnWidths)) variables['size-column-' + kebab(key)] = value + 'px'
  const sizes = {
    'space-line': 1, 'space-half': 2,
    'space-1': 4, 'space-2': 8, 'space-3': 12, 'space-4': 16, 'space-5': 24, 'space-6': 32,
    'radius-sm': 4, 'radius-md': 8, 'size-control-sm': 24, 'size-control-md': 32, 'size-field-sm': 28,
    'size-chip': 20, 'size-tab': 40, 'size-tab-emoji': 36, 'size-reaction': 28,
    'size-icon-xs': 14, 'size-icon-sm': 16, 'size-icon-md': 18, 'size-icon-lg': 20,
    'size-icon-xl': 24, 'size-icon-2xl': 32, 'size-icon-3xl': 40,
  }
  for (const [key, value] of Object.entries(sizes)) variables[key] = value + 'px'
  // This delay prevents placeholder flashes even when animations are disabled.
  variables['delay-reveal'] = '200ms'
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

function motionVariables(reduced: boolean) {
  const variables: Record<string, string> = {}
  for (const [name, ms] of Object.entries(motion)) variables['motion-' + kebab(name)] = (reduced ? 0 : ms) + 'ms'
  variables['motion-repeat'] = reduced ? '0' : 'infinite'
  variables['motion-flash-end'] = reduced ? 'color-mix(in srgb, var(--primary) 12%, transparent)' : 'transparent'
  return variables
}

const toneColors = { neutral: 'ink-muted', primary: 'primary', success: 'success', warning: 'warning', danger: 'error', info: 'info', merged: 'accent' }

/** The text of src/ui/tokens.css. */
export function tokensCss() {
  return [
    '/* Generated from src/tokens.ts by `npm run tokens:css`. Do not edit. */\n',
    '@layer tokens {',
    block(':root', { ...sharedVariables(), 'font-sans': fontFamily('ja') }),
    ...cjkLocales.filter((locale) => locale !== 'ja').map((locale) => block(`:root:lang(${locale})`, { 'font-sans': fontFamily(locale) })),
    block(':root[data-theme="light"]', colorVariables('light')),
    block(':root[data-theme="dark"]', colorVariables('dark')),
    ...Object.entries(toneColors).map(([tone, color]) => block('[data-tone="' + tone + '"]', {
      'tone-fg': 'var(--' + color + ')',
      'tone-soft': 'color-mix(in srgb, var(--tone-fg) 10%, transparent)',
      'tone-line': 'color-mix(in srgb, var(--tone-fg) 32%, transparent)',
      'tone-solid': tone === 'primary' ? 'var(--primary-fill)' : 'var(--tone-fg)',
      'tone-on': tone === 'primary' ? 'var(--on-fill)' : 'var(--on-main)',
    })),
    '@media (prefers-reduced-motion: reduce) {',
    block(':root', motionVariables(true)),
    '}',
    '}\n',
  ].join('\n')
}
