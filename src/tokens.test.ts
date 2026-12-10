import { describe, expect, it } from 'vitest'

import { createAppTheme } from './theme'
import { alpha, derivedTokens, type Mode, syntaxTokens, tokens, tokensCss } from './tokens'
import committedCss from './ui/tokens.css?raw'

/** The channels of #rrggbb, rgb() or rgba(), with the opacity last. */
function channels(color: string): [number, number, number, number] {
  if (color.startsWith('#')) return [...[1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16)), 1] as [number, number, number, number]
  const [r, g, b, a = 1] = color.replace(/^rgba?\(|\)$/gu, '').split(',').map(Number)
  return [r, g, b, a]
}

/** A translucent colour as it appears over an opaque background. */
function flatten(color: string, background: string) {
  const [r, g, b, opacity] = channels(color)
  const bottom = channels(background)
  return `rgb(${[r, g, b].map((value, index) => Math.round(value * opacity + bottom[index] * (1 - opacity))).join(', ')})`
}

/** The WCAG contrast ratio of two opaque colours. */
function getContrastRatio(first: string, second: string) {
  const luminance = (color: string) => {
    const [r, g, b] = channels(color).slice(0, 3).map((value) => {
      const channel = value / 255
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [light, dark] = [luminance(first), luminance(second)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** The custom properties of one block of the generated CSS, by name without `--`. */
function cssBlock(selector: string) {
  const start = committedCss.indexOf(`${selector} {`)
  const body = committedCss.slice(start, committedCss.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+): ([^;]+);/gu)].map((match) => [match[1], match[2]]))
}

describe.each<Mode>(['light', 'dark'])('%s token contrast', (mode) => {
  const palette = tokens[mode]
  const derived = derivedTokens(mode)
  const bases = [palette.canvas, palette.surface, palette.nav, palette.list, palette.raised]
  // Rows sit on the list and nav surfaces, selected or hovered.
  const surfaces = [...bases, ...[palette.nav, palette.list, palette.canvas].flatMap((base) => [flatten(derived.selected, base), flatten(derived.hover, base)])]

  it.each(['ink', 'inkMuted', 'primary', 'accent', 'success', 'warning', 'error', 'info'] as const)('%s is readable as small text on every surface', (name) => {
    for (const surface of surfaces) expect(getContrastRatio(palette[name], surface), `${palette[name]} on ${surface}`).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps white text readable on the primary fill', () => {
    for (const fill of [palette.primaryFill, palette.primaryFillHover]) expect(getContrastRatio(derived.onFill, fill), fill).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps the text on the main colours readable', () => {
    expect(getContrastRatio(derived.onMain, palette.primary)).toBeGreaterThanOrEqual(4.5)
    expect(getContrastRatio(derived.onMain, palette.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps initial avatars and search matches readable', () => {
    for (const tone of palette.avatar) expect(getContrastRatio(tone.text, tone.background), tone.text).toBeGreaterThanOrEqual(4.5)
    expect(getContrastRatio(palette.diff.searchMatchText, palette.diff.searchMatchBackground)).toBeGreaterThanOrEqual(4.5)
  })

  it('outlines inputs and editors at 3:1 against the surfaces around them', () => {
    for (const surface of bases) expect(getContrastRatio(palette.inputBorder, surface), `${palette.inputBorder} on ${surface}`).toBeGreaterThanOrEqual(3)
  })

  it('keeps syntax comments readable on the diff backgrounds', () => {
    for (const background of [palette.diff.addedBackground, palette.diff.deletedBackground]) {
      for (const color of [syntaxTokens[mode].comment, syntaxTokens[mode].title]) expect(getContrastRatio(color, background), `${color} on ${background}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps the place colours visible on the navigation and on their selected tint', () => {
    for (const colour of Object.values(palette.place)) {
      expect(getContrastRatio(colour, palette.nav)).toBeGreaterThanOrEqual(4.5)
      expect(getContrastRatio(colour, flatten(alpha(colour, 0.14), palette.nav))).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps a filled success notice readable', () => {
    expect(getContrastRatio(derived.onMain, palette.success)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('token CSS', () => {
  it('is up to date with src/tokens.ts (npm run tokens:css)', () => {
    expect(committedCss).toBe(tokensCss())
  })

  it.each<Mode>(['light', 'dark'])('shows the same colours as the MUI theme in the %s mode', (mode) => {
    const css = cssBlock(`:root[data-theme="${mode}"]`)
    const { palette } = createAppTheme(mode)
    const expected: Record<string, string> = {
      canvas: palette.background.default, surface: palette.background.paper, nav: palette.surface.nav, list: palette.surface.list, raised: palette.surface.raised,
      ink: palette.text.primary, 'ink-body': palette.text.body, 'ink-muted': palette.text.secondary, 'ink-disabled': palette.text.disabled,
      border: palette.divider, 'border-strong': palette.surface.borderStrong, 'input-border': palette.surface.inputBorder,
      primary: palette.primary.main, accent: palette.secondary.main, 'on-main': palette.primary.contrastText,
      success: palette.success.main, warning: palette.warning.main, error: palette.error.main, info: palette.info.main,
      selected: palette.action.selected, hover: palette.action.hover, focus: palette.action.focus, disabled: palette.action.disabled, 'disabled-background': palette.action.disabledBackground,
      'primary-fill': palette.fill.primary, 'primary-fill-hover': palette.fill.primaryHover, 'on-fill': palette.fill.primaryText,
      'diff-text': palette.diff.text, 'diff-added-background': palette.diff.addedBackground, 'diff-deleted-background': palette.diff.deletedBackground,
      'diff-added-text': palette.diff.addedText, 'diff-deleted-text': palette.diff.deletedText,
      'diff-search-match-background': palette.diff.searchMatchBackground, 'diff-search-match-text': palette.diff.searchMatchText,
      'syntax-keyword': palette.syntax.keyword, 'syntax-comment': palette.syntax.comment, 'syntax-title': palette.syntax.title,
      'place-merge-requests': palette.place.mergeRequests, 'place-projects': palette.place.projects, 'place-notifications': palette.place.notifications,
      'avatar-1-background': palette.avatar[0].background, 'avatar-4-text': palette.avatar[3].text,
    }
    for (const [name, value] of Object.entries(expected)) expect(css[name], name).toBe(value)
  })

  it('shows the same type as the MUI theme', () => {
    const css = cssBlock(':root')
    const typography = createAppTheme('light').typography as unknown as Record<string, Record<string, string | number | undefined>>
    expect(css['font-sans']).toBe(typography.fontFamily)
    expect(css['font-code']).toBe(typography.code.fontFamily)
    for (const role of ['h1', 'h2', 'h3', 'body1', 'body2', 'subtitle1', 'caption', 'overline', 'code', 'iconCount', 'markdownTitle', 'markdownHeading', 'markdownSection']) {
      const name = role.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)
      expect(css[`text-${name}-size`], role).toBe(typography[role].fontSize)
      expect(css[`text-${name}-line`], role).toBe(typography[role].lineHeight)
      // MUI gives a role without a weight its regular weight; the CSS leaves that to the inherited weight.
      if (css[`text-${name}-weight`] !== undefined) expect(css[`text-${name}-weight`], role).toBe(String(typography[role].fontWeight))
    }
    expect(cssBlock(':root:lang(ko)')['font-sans']).toBe(createAppTheme('light', 'ko').typography.fontFamily)
  })
})
