import { expect, it } from 'vitest'

import { cleanDay, cleanRecord } from './record'

const interaction = { at: 1000, blocking: 90.4, delay: 3, duration: 160, input: 'pointer', kind: 'interaction', layout: 20, presentation: 7, processing: 150, screen: 'mrChanges', script: 140, version: '1.2.3' }

it('keeps only the known fields, so no title, URL or text can be saved', () => {
  const record = cleanRecord({ ...interaction, title: 'Secret MR', url: 'https://gitlab.example.com/a/b', target: 'button#secret' })
  expect(record).toEqual({ ...interaction, blocking: 90 })
  const day = cleanDay({ abandoned: 0, blocking: 1, day: '2026-12-22', frames: 1, interactions: 2, longest: 3, project: 'secret', screen: 'mrList' })
  expect(JSON.stringify(day)).not.toContain('secret')
})

it('refuses names that are not on its lists', () => {
  expect(cleanRecord({ ...interaction, screen: 'group/project' })).toBeNull()
  expect(cleanRecord({ ...interaction, input: 'Secret MR' })).toBeNull()
  expect(cleanRecord({ ...interaction, kind: 'open', operation: '!42', from: 'saved' })).toBeNull()
  expect(cleanRecord({ ...interaction, version: 'Secret MR' })?.version).toBe('')
  expect(cleanDay({ day: 'Secret MR', screen: 'mrList' })).toBeNull()
})

it('turns what is not a duration into 0', () => {
  expect(cleanRecord({ ...interaction, delay: 'Secret MR', processing: Number.NaN, presentation: -4 })).toMatchObject({ delay: 0, presentation: 0, processing: 0 })
})
