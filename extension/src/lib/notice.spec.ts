import { describe, expect, it } from 'vitest'

import type { NoticeTone } from './notice'
import { failure, shown, success, toneVariable, warning } from './notice'

describe('the tone travels with the text', () => {
  it('marks a failure as an error', () => {
    expect(failure('Could not mark as read: HTTP 500')).toEqual({
      text: 'Could not mark as read: HTTP 500',
      tone: 'error'
    })
  })

  it('marks a success as a success, which used to come out red', () => {
    // "Share link copied" in the error colour is what made users press the
    // button again, and sharing is a toggle (#174).
    expect(success('Share link copied')).toEqual({
      text: 'Share link copied',
      tone: 'success'
    })
  })

  it('marks something done with a caveat as a warning', () => {
    // A change that happened while the screen stayed behind (#166) is neither
    // of the other two, and calling it an error is what led to repeating it.
    expect(warning('Marked as read, but the list could not be updated')).toEqual({
      text: 'Marked as read, but the list could not be updated',
      tone: 'warning'
    })
  })

  it('gives the three tones three different values', () => {
    const tones = [failure('a').tone, warning('a').tone, success('a').tone]
    expect(new Set(tones).size).toBe(3)
  })

  it('keeps the text untouched', () => {
    expect(success('Imported 38 feeds, 2 were already subscribed').text).toBe(
      'Imported 38 feeds, 2 were already subscribed'
    )
  })
})

describe('what counts as something to show', () => {
  it('shows a notice with text', () => {
    const notice = success('Share link copied')
    expect(shown(notice)).toBe(notice)
  })

  it('shows nothing when there is nothing', () => {
    expect(shown(null)).toBeNull()
  })

  it('shows nothing for an empty text, whatever its tone', () => {
    // An object is always truthy, so `v-if="notice"` would paint an empty red
    // bar where `v-if="error"` painted nothing. The check has to be this one.
    expect(shown(failure(''))).toBeNull()
    expect(shown(success(''))).toBeNull()
    expect(shown(warning(''))).toBeNull()
  })

  it('does not invent a tone for the empty case', () => {
    expect(shown({ text: '', tone: 'success' })).toBeNull()
  })
})

describe('the colour of each tone', () => {
  it('gives the three tones three different variables', () => {
    const vars = (['error', 'warning', 'success'] as NoticeTone[]).map(toneVariable)
    expect(new Set(vars).size).toBe(3)
  })

  it('keeps the error colour for errors only', () => {
    expect(toneVariable('error')).toBe('--news-error')
    expect(toneVariable('warning')).not.toBe('--news-error')
    expect(toneVariable('success')).not.toBe('--news-error')
  })

  it('uses variables that exist in the palette', () => {
    // A CSS variable that is not defined is not an error, it inherits, so a
    // typo here would be a banner in the wrong colour and nothing else.
    const defined = ['--news-error', '--news-warning', '--news-success']
    for (const tone of ['error', 'warning', 'success'] as NoticeTone[]) {
      expect(defined).toContain(toneVariable(tone))
    }
  })
})
