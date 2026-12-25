import { describe, expect, it } from 'vitest'

import {
  fullBodyAction,
  fullBodyFailureApplies,
  fullBodyResult,
  isCurrentRequest
} from './fullBody'

describe('fullBodyAction', () => {
  it('asks for the extraction of the article on screen', () => {
    expect(fullBodyAction({ itemId: 7, shown: false, loading: false })).toEqual({
      kind: 'fetch',
      itemId: 7
    })
  })

  it('goes back to the feed summary when the full text is already up', () => {
    expect(fullBodyAction({ itemId: 7, shown: true, loading: false })).toEqual({ kind: 'collapse' })
  })

  it('does not start a second extraction while one is running', () => {
    // #157: fullBody stays empty while loading, so every press started another
    // server-side download of the original page.
    expect(fullBodyAction({ itemId: 7, shown: false, loading: true })).toEqual({ kind: 'busy' })
  })

  it('collapsing wins over loading, so the summary is never stuck', () => {
    // Both true means a reload was triggered over text already shown; the
    // press the user just made is the collapse.
    expect(fullBodyAction({ itemId: 7, shown: true, loading: true })).toEqual({ kind: 'collapse' })
  })

  it('does nothing with no article open', () => {
    expect(fullBodyAction({ itemId: null, shown: false, loading: false })).toEqual({ kind: 'ignore' })
    expect(fullBodyAction({ itemId: null, shown: true, loading: true })).toEqual({ kind: 'ignore' })
  })

  it('treats article 0 as an article, not as nothing open', () => {
    // An id of 0 is falsy, and the old code tested the object rather than the
    // id, so this is the shape a `!itemId` check would get wrong.
    expect(fullBodyAction({ itemId: 0, shown: false, loading: false })).toEqual({
      kind: 'fetch',
      itemId: 0
    })
  })
})

describe('fullBodyResult', () => {
  it('shows the text when it belongs to the article on screen', () => {
    expect(fullBodyResult(7, 7, '<p>full text</p>')).toEqual({
      kind: 'show',
      body: '<p>full text</p>'
    })
  })

  it('throws away a response for an article the reader has left', () => {
    // #157: this rendered item 1's body under item 2's headline, byline and
    // date, with nothing on screen to suggest it.
    expect(fullBodyResult(1, 2, '<p>full text of item 1</p>')).toEqual({ kind: 'stale' })
  })

  it('throws it away when the reader was closed altogether', () => {
    expect(fullBodyResult(1, null, '<p>full text</p>')).toEqual({ kind: 'stale' })
  })

  it('reports an empty body instead of leaving the screen as it was', () => {
    // Reachable through a feed's CSS selector pointing at a container whose
    // bulk is a script: goquery's Text() counts it, the sanitiser drops it,
    // and the handler answers 200 with "".
    expect(fullBodyResult(7, 7, '')).toEqual({ kind: 'empty' })
    expect(fullBodyResult(7, 7, '   \n\t ')).toEqual({ kind: 'empty' })
  })

  it('checks whose response it is before checking whether it is empty', () => {
    // A stale empty response must not raise an error about the article the
    // user is reading now.
    expect(fullBodyResult(1, 2, '')).toEqual({ kind: 'stale' })
  })

  it('does not mistake whitespace inside real markup for emptiness', () => {
    expect(fullBodyResult(7, 7, '<p> </p>').kind).toBe('show')
  })
})

describe('fullBodyFailureApplies', () => {
  it('reports the failure only on the article it was asked about', () => {
    expect(fullBodyFailureApplies(7, 7)).toBe(true)
    expect(fullBodyFailureApplies(1, 2)).toBe(false)
    expect(fullBodyFailureApplies(1, null)).toBe(false)
  })

  it('works for article 0', () => {
    expect(fullBodyFailureApplies(0, 0)).toBe(true)
  })
})

describe('isCurrentRequest', () => {
  it('only lets the latest request touch the loading indicator', () => {
    expect(isCurrentRequest(3, 3)).toBe(true)
    expect(isCurrentRequest(2, 3)).toBe(false)
  })

  it('covers coming back to the same article while its first fetch is in flight', () => {
    // Comparing the article id is not enough here: both requests are for the
    // same article, and the first to finish would clear the other's spinner.
    let latest = 0
    const first = ++latest
    const second = ++latest
    expect(isCurrentRequest(first, latest)).toBe(false)
    expect(isCurrentRequest(second, latest)).toBe(true)
  })
})

describe('the sequence that caused the bug', () => {
  it('leaves the reader showing nothing from the article it left', () => {
    // 1. open item 1 and press the button
    let current: number | null = 1
    const action = fullBodyAction({ itemId: current, shown: false, loading: false })
    expect(action).toEqual({ kind: 'fetch', itemId: 1 })

    // 2. move to item 2 while it loads
    current = 2

    // 3. item 1's extraction arrives
    expect(fullBodyResult(1, current, '<p>FULL TEXT OF ITEM 1</p>')).toEqual({ kind: 'stale' })

    // 4. and pressing the button on item 2 still works
    expect(fullBodyAction({ itemId: current, shown: false, loading: false })).toEqual({
      kind: 'fetch',
      itemId: 2
    })
  })
})
