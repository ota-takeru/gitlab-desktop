import { getContrastRatio, type PaletteMode } from '@mui/material/styles'
import { describe, expect, it } from 'vitest'

import { createAppTheme, grid } from './theme'

describe.each<PaletteMode>(['light', 'dark'])('%s theme', (mode) => {
  const theme = createAppTheme(mode)
  const { palette } = theme
  const bases = [palette.background.default, palette.background.paper, palette.surface.nav, palette.surface.list, palette.surface.raised]

  // The contrast of the colours themselves is tested on the tokens (src/tokens.test.ts).
  it('outlines inputs with the input border token, at 3:1 against the surfaces around them', () => {
    const root = theme.components?.MuiOutlinedInput?.styleOverrides?.root as Record<string, { borderColor: string }>
    const border = root['& .MuiOutlinedInput-notchedOutline'].borderColor
    expect(border).toBe(palette.surface.inputBorder)
    for (const surface of bases) expect(getContrastRatio(border, surface), `${border} on ${surface}`).toBeGreaterThanOrEqual(3)
  })

  it('orders the primary shades from dark to light', () => {
    const luminance = (color: string) => getContrastRatio(color, '#000000')
    expect(luminance(palette.primary.dark)).toBeLessThan(luminance(palette.primary.main))
    expect(luminance(palette.primary.light)).toBeGreaterThan(luminance(palette.primary.main))
  })

  it('follows the system reduced-motion setting', () => {
    expect(theme.motion.reducedMotion).toBe('system')
  })
})

describe('language fonts', () => {
  it('puts the language font before the Japanese one for Chinese and Korean', () => {
    const family = (locale: Parameters<typeof createAppTheme>[1]) => createAppTheme('dark', locale).typography.fontFamily ?? ''
    expect(family('zh-Hans').indexOf('Microsoft YaHei UI')).toBeLessThan(family('zh-Hans').indexOf('Yu Gothic UI'))
    expect(family('zh-Hant').indexOf('Microsoft JhengHei UI')).toBeLessThan(family('zh-Hant').indexOf('Yu Gothic UI'))
    expect(family('ko').indexOf('Malgun Gothic')).toBeLessThan(family('ko').indexOf('Yu Gothic UI'))
    expect(family('en')).toBe(family('ja'))
    expect(family('ja').indexOf('Yu Gothic UI')).toBeLessThan(family('ja').indexOf('Microsoft YaHei UI'))
  })
})

describe('layout grid', () => {
  it('gives every text variant a line box of whole grid steps', () => {
    const typography = createAppTheme('light').typography as unknown as Record<string, { fontSize?: string; lineHeight?: number | string }>
    for (const variant of ['h1', 'h2', 'h3', 'body1', 'body2', 'subtitle1', 'subtitle2', 'caption', 'overline', 'code']) {
      const lineHeight = String(typography[variant].lineHeight)
      expect(lineHeight, variant).toMatch(/^\d+px$/u)
      expect(Number.parseInt(lineHeight, 10) % grid, variant).toBe(0)
    }
  })

  it('draws the frames of content-sized surfaces over their edge, so they add no height', () => {
    const { components } = createAppTheme('light')
    // These have a border in MUI's own styles, so the override has to remove it, not just leave it out.
    const ownBorder = [components?.MuiPaper?.styleOverrides?.outlined, components?.MuiAlert?.styleOverrides?.root, components?.MuiDialogContent?.styleOverrides?.dividers, components?.MuiDivider?.styleOverrides?.root] as Record<string, unknown>[]
    for (const style of ownBorder) expect(style.border).toBe(0)
    const framed = [components?.MuiCard?.styleOverrides?.root, components?.MuiMenu?.styleOverrides?.paper, components?.MuiDialog?.styleOverrides?.paper] as Record<string, unknown>[]
    for (const style of framed) expect(style.border ?? 0).toBe(0)
  })
})
