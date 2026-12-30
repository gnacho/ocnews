import { describe, expect, it } from 'vitest'

import type { AutoReadRule, UserSettings } from '../api'

import { autoReadWithRule, settingsForm, settingsRequest } from './settings'

const stored: UserSettings = {
  theme: 'dark',
  readerMaxWidth: 'narrow',
  feedIntervalMin: '15',
  readerFont: 'serif',
  readerFontSize: '19',
  ntfyTopic: 'nacho-noticias-7f3a',
  linkHygiene: 'off',
  fetchFullText: true
}

describe('settingsForm', () => {
  it('shows what the server has, untouched', () => {
    expect(settingsForm(stored)).toEqual(stored)
  })

  it('fills in the defaults the backend stores as empty', () => {
    // The backend writes "" for the default of theme, width and font, so an
    // empty value means default rather than nothing.
    expect(
      settingsForm({
        theme: '',
        readerMaxWidth: '',
        feedIntervalMin: '',
        readerFont: '',
        readerFontSize: ''
      })
    ).toEqual({
      theme: 'system',
      readerMaxWidth: 'wide',
      feedIntervalMin: '',
      readerFont: 'default',
      readerFontSize: '15',
      ntfyTopic: '',
      linkHygiene: 'clean',
      fetchFullText: false
    })
  })

  it('keeps an empty ntfy topic empty, because that means notifications off', () => {
    expect(settingsForm({ ...stored, ntfyTopic: '' }).ntfyTopic).toBe('')
    expect(settingsForm({ ...stored, ntfyTopic: undefined }).ntfyTopic).toBe('')
  })

  it('does not carry readerListWidth into the form', () => {
    // The drag of the separator owns that value and this screen does not show
    // it, so it must not travel through here.
    expect(settingsForm({ ...stored, readerListWidth: '420' })).not.toHaveProperty(
      'readerListWidth'
    )
  })
})

describe('settingsRequest', () => {
  it('sends what the form is showing', () => {
    expect(settingsRequest(stored)).toEqual(stored)
  })

  it('trims the interval, which is typed by hand', () => {
    expect(settingsRequest({ ...stored, feedIntervalMin: '  30  ' }).feedIntervalMin).toBe('30')
  })

  it('trims the ntfy topic, also typed by hand', () => {
    // A trailing space in the topic is a different topic, and the
    // notification would go nowhere with nothing on screen to explain it.
    expect(settingsRequest({ ...stored, ntfyTopic: ' topic ' }).ntfyTopic).toBe('topic')
  })

  it('sends an empty topic as empty rather than dropping the field', () => {
    // The backend only writes fields that arrive, so omitting it would make
    // clearing the topic impossible.
    const body = settingsRequest({ ...stored, ntfyTopic: '' })
    expect(body).toHaveProperty('ntfyTopic')
    expect(body.ntfyTopic).toBe('')
    expect(settingsRequest({ ...stored, ntfyTopic: undefined }).ntfyTopic).toBe('')
  })

  it('never sends readerListWidth, which this screen does not own', () => {
    expect(settingsRequest({ ...stored, readerListWidth: '420' })).not.toHaveProperty(
      'readerListWidth'
    )
  })

  it('does not send an empty linkHygiene, which is not a valid value', () => {
    expect(settingsRequest({ ...stored, linkHygiene: '' }).linkHygiene).toBe('clean')
    expect(settingsRequest({ ...stored, linkHygiene: undefined }).linkHygiene).toBe('clean')
  })

  it('round-trips the stored settings unchanged', () => {
    // This is the property that matters: opening the dialog and saving without
    // touching anything must leave the account exactly as it was. The bug was
    // the form holding defaults instead of these values, and the save writing
    // all seven fields over the real ones.
    expect(settingsRequest(settingsForm(stored))).toEqual(stored)
  })
})

describe('autoReadWithRule', () => {
  const one: AutoReadRule = { id: 1, feedId: 0, titlePattern: 'sponsored' }
  const two: AutoReadRule = { id: 2, feedId: 7, titlePattern: '^Ad:' }

  it('adds the rule the server just created', () => {
    expect(autoReadWithRule([one], two)).toEqual([one, two])
  })

  it('works on an empty list', () => {
    expect(autoReadWithRule([], one)).toEqual([one])
  })

  it('does not duplicate a rule that is already in the list', () => {
    // Two responses for the same retried add carry the same id.
    expect(autoReadWithRule([one, two], two)).toEqual([one, two])
  })

  it('takes the newer copy of a rule with the same id', () => {
    const edited: AutoReadRule = { id: 2, feedId: 7, titlePattern: '^Advert:' }
    expect(autoReadWithRule([one, two], edited)).toEqual([one, edited])
  })

  it('keeps the list ordered by id, as the server returns it', () => {
    // A rule arriving out of order must not make the list reshuffle itself the
    // next time it is loaded from the server.
    expect(autoReadWithRule([two], one).map((r) => r.id)).toEqual([1, 2])
  })

  it('does not mutate the list it was given', () => {
    const list = [one]
    autoReadWithRule(list, two)
    expect(list).toEqual([one])
  })
})
