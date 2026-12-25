import { describe, expect, it } from 'vitest'

import type { Item, Selection } from '../api'
import { markReadItems, markReadRequest } from './markRead'

function item(id: number, unread = true, feedId = 7): Item {
  return { id, unread, feedId } as Item
}

const loaded = [item(30), item(29, false), item(28)]

describe('inside a feed', () => {
  it('marks that feed only', () => {
    expect(markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: 500, items: loaded })).toEqual({
      kind: 'feed',
      feedId: 3,
      newestItemId: 500
    })
  })

  it('does not fall back to the account-wide call', () => {
    // #134: the toolbar button always called POST /items/read, which marks
    // every unread article with id <= newestItemId across every feed. Reading
    // one feed wiped the unread state of feeds never opened, with no undo.
    const request = markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: 500, items: loaded })
    expect(request.kind).not.toBe('all')
  })
})

describe('inside a folder', () => {
  it('marks that folder only', () => {
    expect(markReadRequest({ kind: 'folder', id: 8 }, { newestItemId: 500, items: loaded })).toEqual({
      kind: 'folder',
      folderId: 8,
      newestItemId: 500
    })
  })

  it('does not fall back to the account-wide call either', () => {
    expect(markReadRequest({ kind: 'folder', id: 8 }, { newestItemId: 500, items: loaded }).kind).not.toBe(
      'all'
    )
  })
})

describe('in all articles', () => {
  it('is the one place the account-wide call belongs', () => {
    expect(markReadRequest({ kind: 'all' }, { newestItemId: 500, items: loaded })).toEqual({
      kind: 'all',
      newestItemId: 500
    })
  })
})

describe('the cursor', () => {
  it('is the one given, not the newest id on screen', () => {
    // The old code used Math.max over the loaded list. In Podcasts that list
    // is filtered client-side, and reading oldest-first it holds the OLDEST
    // articles, so it does not describe how far the user has got.
    const request = markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: 500, items: loaded })
    expect(request).toMatchObject({ newestItemId: 500 })
    expect(Math.max(...loaded.map((i) => i.id))).toBe(30)
  })

  it('is passed through even when it is zero', () => {
    // currentNewest() returns `f.newestItemId ?? 0`. Zero means no upper
    // bound, which for a scoped call is the whole feed - deliberate, and the
    // scope is what keeps it from touching anything else.
    expect(markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: 0, items: loaded })).toEqual({
      kind: 'feed',
      feedId: 3,
      newestItemId: 0
    })
  })
})

describe('in starred', () => {
  it('marks the unread articles on screen by id', () => {
    // No scoped endpoint exists for starred, and the account-wide one is the
    // bug being fixed, so the ids are sent explicitly.
    expect(markReadRequest({ kind: 'starred' }, { newestItemId: 500, items: loaded })).toEqual({
      kind: 'items',
      ids: [30, 28]
    })
  })

  it('leaves out the ones already read', () => {
    const request = markReadRequest({ kind: 'starred' }, { newestItemId: 500, items: loaded })
    expect(request).toEqual({ kind: 'items', ids: expect.not.arrayContaining([29]) })
  })

  it('does nothing when everything on screen is read', () => {
    const allRead = [item(30, false), item(29, false)]
    expect(markReadRequest({ kind: 'starred' }, { newestItemId: 500, items: allRead })).toEqual({
      kind: 'none'
    })
  })

  it('does nothing with an empty list', () => {
    expect(markReadRequest({ kind: 'starred' }, { newestItemId: 500, items: [] })).toEqual({
      kind: 'none'
    })
  })
})

describe('in podcasts', () => {
  it('marks the episodes on screen by id, and nothing else', () => {
    // The list here is already filtered to episodes, so sending its ids is
    // exact. An account-wide call with the newest episode as the cursor would
    // mark every older article in every feed.
    const episodes = [item(120, true, 42), item(90, false, 42), item(45, true, 42)]
    expect(markReadRequest({ kind: 'podcasts' }, { newestItemId: 500, items: episodes })).toEqual({
      kind: 'items',
      ids: [120, 45]
    })
  })

  it('does nothing when no episode is unread', () => {
    expect(
      markReadRequest({ kind: 'podcasts' }, { newestItemId: 500, items: [item(1, false, 42)] })
    ).toEqual({ kind: 'none' })
  })
})

describe('across every selection', () => {
  const everywhere: Array<[string, Selection]> = [
    ['all', { kind: 'all' }],
    ['starred', { kind: 'starred' }],
    ['podcasts', { kind: 'podcasts' }],
    ['feed', { kind: 'feed', id: 3 }],
    ['folder', { kind: 'folder', id: 8 }]
  ]

  it('answers for all five, by name', () => {
    const kinds = everywhere.map(([, selection]) =>
      markReadRequest(selection, { newestItemId: 500, items: loaded }).kind
    )
    expect(kinds).toEqual(['all', 'items', 'items', 'feed', 'folder'])
  })

  it('only one of them is account-wide', () => {
    const wide = everywhere.filter(
      ([, selection]) => markReadRequest(selection, { newestItemId: 500, items: loaded }).kind === 'all'
    )
    expect(wide.map(([name]) => name)).toEqual(['all'])
  })
})

describe('a selection it does not know', () => {
  it('asks for nothing rather than for the whole account', () => {
    // The important half of the guard: whatever it does with an unknown
    // selection, it must not be the account-wide call, which is #134.
    const alien = { kind: 'playlist', id: 1 } as unknown as Selection
    const request = markReadRequest(alien, { newestItemId: 500, items: loaded })
    expect(request?.kind).not.toBe('all')
  })
})

describe('which loaded items can be used', () => {
  const onScreen = { selection: { kind: 'feed', id: 3 } as Selection, items: loaded }

  it('uses the list on screen when it is the list being marked', () => {
    expect(markReadItems({ kind: 'feed', id: 3 }, onScreen)).toEqual(loaded)
  })

  it('uses nothing when marking something else', () => {
    // The list belongs to the current selection, so marking feed 9 from its
    // context menu while feed 3 is open would send feed 3's article ids (#168).
    expect(markReadItems({ kind: 'feed', id: 9 }, onScreen)).toEqual([])
  })

  it('does not confuse a folder with the feed of the same number', () => {
    expect(markReadItems({ kind: 'folder', id: 3 }, onScreen)).toEqual([])
  })

  it('works for the scopes that have no endpoint, which is the point of it', () => {
    // starred and podcasts are marked by id, so this is the only case where
    // the answer changes what gets sent.
    const starred = { selection: { kind: 'starred' } as Selection, items: loaded }
    expect(markReadItems({ kind: 'starred' }, starred)).toEqual(loaded)
    expect(markReadItems({ kind: 'podcasts' }, starred)).toEqual([])
  })

  it("feeds markReadRequest an empty scope rather than someone else's ids", () => {
    const request = markReadRequest(
      { kind: 'starred' },
      { newestItemId: 500, items: markReadItems({ kind: 'starred' }, onScreen) }
    )
    expect(request).toEqual({ kind: 'none' })
  })
})
