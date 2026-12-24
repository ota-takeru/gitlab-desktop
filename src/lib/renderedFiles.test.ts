import { describe, expect, it } from 'vitest'
import { isMediaPath, renderedFileKind } from './renderedFiles'

describe('rendered file kinds', () => {
  it('tells files that can be shown rendered by their extension', () => {
    for (const [path, kind] of [
      ['README.md', 'markdown'], ['a/guide.mkd', 'markdown'], ['page.HTM', 'html'], ['logo.svg', 'svg'], ['img/a.PNG', 'image'], ['b.jpeg', 'image'], ['favicon.ico', 'image'], ['demo.mp4', 'video'], ['a/b.MOV', 'video'], ['c.webm', 'video'],
      ['src/png', null], ['a.png.txt', null], ['a.ts', null], ['', null], [null, null],
    ] as const) expect(renderedFileKind(path), String(path)).toBe(kind)
  })

  it('reads the text of an SVG, but not of other images or of videos', () => {
    expect(isMediaPath('a.png')).toBe(true)
    expect(isMediaPath('a.mp4')).toBe(true)
    expect(isMediaPath('a.svg')).toBe(false)
  })
})
