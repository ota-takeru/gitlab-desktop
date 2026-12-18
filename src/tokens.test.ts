import { describe, expect, it } from 'vitest'

import { alpha, derivedTokens, fontFamily, grid, type Mode, syntaxTokens, tokens, tokensCss } from './tokens'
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

  it('sets every animation duration to zero under reduced motion and keeps the placeholder delay', () => {
    const reduced = committedCss.split('@media (prefers-reduced-motion: reduce)')[1]
    const durations = Object.entries(cssBlock(':root')).filter(([name, value]) => name.startsWith('motion-') && value.endsWith('ms'))
    expect(durations.length).toBeGreaterThan(0)
    for (const [name] of durations) expect(reduced).toContain('--' + name + ': 0ms;')
    expect(reduced).not.toContain('--delay-reveal:')
    expect(reduced).toContain('--motion-repeat: 0;')
  })

  it('gives every text role a line box of whole grid steps', () => {
    const lines = Object.entries(cssBlock(':root')).filter(([name]) => /^text-[\w-]+-line$/u.test(name))
    expect(lines.length).toBeGreaterThan(0)
    for (const [name, value] of lines) {
      expect(value, name).toMatch(/^\d+px$/u)
      expect(Number.parseInt(value, 10) % grid, name).toBe(0)
    }
  })
})

describe('language fonts', () => {
  it('puts the language font before the Japanese one for Chinese and Korean', () => {
    expect(fontFamily('zh-Hans').indexOf('Microsoft YaHei UI')).toBeLessThan(fontFamily('zh-Hans').indexOf('Yu Gothic UI'))
    expect(fontFamily('zh-Hant').indexOf('Microsoft JhengHei UI')).toBeLessThan(fontFamily('zh-Hant').indexOf('Yu Gothic UI'))
    expect(fontFamily('ko').indexOf('Malgun Gothic')).toBeLessThan(fontFamily('ko').indexOf('Yu Gothic UI'))
    expect(fontFamily('en')).toBe(fontFamily('ja'))
    expect(fontFamily('ja').indexOf('Yu Gothic UI')).toBeLessThan(fontFamily('ja').indexOf('Microsoft YaHei UI'))
  })
})
