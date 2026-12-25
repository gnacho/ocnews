import { describe, expect, it } from 'vitest'

import type { Item, Selection } from '../api'
import type { MarkReadTarget } from './markRead'
import { markReadItems, markReadRequest, markReadTarget } from './markRead'

function item(id: number, unread = true, feedId = 7): Item {
  return { id, unread, feedId } as Item
}

const loaded = [item(30), item(29, false), item(28)]

/** El corte, que ahora se pide en vez de recibirse hecho. */
function cut(newestItemId: number): () => Promise<number> {
  return () => Promise.resolve(newestItemId)
}

describe('inside a feed', () => {
  it('marks that feed only', async () => {
    expect(await markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: cut(500), items: loaded })).toEqual({
      kind: 'feed',
      feedId: 3,
      newestItemId: 500
    })
  })

  it('does not fall back to the account-wide call', async () => {
    // #134: the toolbar button always called POST /items/read, which marks
    // every unread article with id <= newestItemId across every feed. Reading
    // one feed wiped the unread state of feeds never opened, with no undo.
    const request = await markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: cut(500), items: loaded })
    expect(request.kind).not.toBe('all')
  })
})

describe('inside a folder', () => {
  it('marks that folder only', async () => {
    expect(await markReadRequest({ kind: 'folder', id: 8 }, { newestItemId: cut(500), items: loaded })).toEqual({
      kind: 'folder',
      folderId: 8,
      newestItemId: 500
    })
  })

  it('does not fall back to the account-wide call either', async () => {
    const request = await markReadRequest(
      { kind: 'folder', id: 8 },
      { newestItemId: cut(500), items: loaded }
    )
    expect(request.kind).not.toBe('all')
  })
})

describe('in all articles', () => {
  it('is the one place the account-wide call belongs', async () => {
    expect(await markReadRequest({ kind: 'all' }, { newestItemId: cut(500), items: loaded })).toEqual({
      kind: 'all',
      newestItemId: 500
    })
  })
})

describe('the cursor', () => {
  it('is the one given, not the newest id on screen', async () => {
    // The old code used Math.max over the loaded list. In Podcasts that list
    // is filtered client-side, and reading oldest-first it holds the OLDEST
    // articles, so it does not describe how far the user has got.
    const request = await markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: cut(500), items: loaded })
    expect(request).toMatchObject({ newestItemId: 500 })
    expect(Math.max(...loaded.map((i) => i.id))).toBe(30)
  })

  it('is passed through even when it is zero', async () => {
    // currentNewest() returns `f.newestItemId ?? 0`. Zero means no upper
    // bound, which for a scoped call is the whole feed - deliberate, and the
    // scope is what keeps it from touching anything else.
    expect(await markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: cut(0), items: loaded })).toEqual({
      kind: 'feed',
      feedId: 3,
      newestItemId: 0
    })
  })
})

describe('in starred', () => {
  it('marks the unread articles on screen by id', async () => {
    // No scoped endpoint exists for starred, and the account-wide one is the
    // bug being fixed, so the ids are sent explicitly.
    expect(await markReadRequest({ kind: 'starred' }, { newestItemId: cut(500), items: loaded })).toEqual({
      kind: 'items',
      ids: [30, 28]
    })
  })

  it('leaves out the ones already read', async () => {
    const request = await markReadRequest({ kind: 'starred' }, { newestItemId: cut(500), items: loaded })
    expect(request).toEqual({ kind: 'items', ids: expect.not.arrayContaining([29]) })
  })

  it('does nothing when everything on screen is read', async () => {
    const allRead = [item(30, false), item(29, false)]
    expect(await markReadRequest({ kind: 'starred' }, { newestItemId: cut(500), items: allRead })).toEqual({
      kind: 'none'
    })
  })

  it('does nothing with an empty list', async () => {
    expect(await markReadRequest({ kind: 'starred' }, { newestItemId: cut(500), items: [] })).toEqual({
      kind: 'none'
    })
  })
})

describe('in podcasts', () => {
  it('marks the episodes on screen by id, and nothing else', async () => {
    // The list here is already filtered to episodes, so sending its ids is
    // exact. An account-wide call with the newest episode as the cursor would
    // mark every older article in every feed.
    const episodes = [item(120, true, 42), item(90, false, 42), item(45, true, 42)]
    expect(await markReadRequest({ kind: 'podcasts' }, { newestItemId: cut(500), items: episodes })).toEqual({
      kind: 'items',
      ids: [120, 45]
    })
  })

  it('does nothing when no episode is unread', async () => {
    expect(
      await markReadRequest({ kind: 'podcasts' }, { newestItemId: cut(500), items: [item(1, false, 42)] })
    ).toEqual({ kind: 'none' })
  })
})

describe('what the header button acts on', () => {
  it('is the selection when no search is showing', () => {
    expect(markReadTarget({ kind: 'all' }, false)).toEqual({ kind: 'all' })
    expect(markReadTarget({ kind: 'feed', id: 3 }, false)).toEqual({ kind: 'feed', id: 3 })
  })

  it('is the search, not the selection, while a search is showing', () => {
    // The button sits above the results. Sending the selection marked the
    // whole feed, folder or - on "All articles" - the whole account (#178).
    expect(markReadTarget({ kind: 'all' }, true)).toEqual({ kind: 'search' })
    expect(markReadTarget({ kind: 'feed', id: 3 }, true)).toEqual({ kind: 'search' })
    expect(markReadTarget({ kind: 'folder', id: 8 }, true)).toEqual({ kind: 'search' })
  })

  it('does not let the scope through for any selection', async () => {
    const scoped = ['feed', 'folder', 'all']
    for (const sel of [
      { kind: 'all' },
      { kind: 'feed', id: 3 },
      { kind: 'folder', id: 8 },
      { kind: 'starred' },
      { kind: 'podcasts' }
    ] as Selection[]) {
      const request = await markReadRequest(markReadTarget(sel, true), {
        newestItemId: cut(500),
        items: loaded
      })
      expect(scoped).not.toContain(request.kind)
    }
  })
})

describe('in a search', () => {
  it('marks the results on screen by id, never the scope', async () => {
    // The header keeps its title, its count and its button while a search is
    // showing, and the button sent the scope: on "All articles" with twelve
    // results on screen it marked the entire account, with no undo (#178).
    expect(await markReadRequest({ kind: 'search' }, { newestItemId: cut(500), items: loaded })).toEqual({
      kind: 'items',
      ids: [30, 28]
    })
  })

  it('does nothing when every result is already read', async () => {
    const allRead = [item(30, false), item(29, false)]
    expect(await markReadRequest({ kind: 'search' }, { newestItemId: cut(500), items: allRead })).toEqual({
      kind: 'none'
    })
  })

  it('does not ask the server where to cut, because it does not cut', async () => {
    // currentNewest() is a GET /feeds. Asking for it in a branch that marks by
    // id meant a failing /feeds stopped a mark that never needed it.
    let asked = 0
    await markReadRequest(
      { kind: 'search' },
      {
        newestItemId: () => {
          asked += 1
          return Promise.resolve(500)
        },
        items: loaded
      }
    )
    expect(asked).toBe(0)
  })

  it('is the same for starred and podcasts, which also have no scope', async () => {
    let asked = 0
    const counting = () => {
      asked += 1
      return Promise.resolve(500)
    }
    await markReadRequest({ kind: 'starred' }, { newestItemId: counting, items: loaded })
    await markReadRequest({ kind: 'podcasts' }, { newestItemId: counting, items: loaded })
    expect(asked).toBe(0)
  })

  it('does ask for it where the cut is what bounds the call', async () => {
    let asked = 0
    const counting = () => {
      asked += 1
      return Promise.resolve(500)
    }
    await markReadRequest({ kind: 'feed', id: 3 }, { newestItemId: counting, items: loaded })
    await markReadRequest({ kind: 'folder', id: 8 }, { newestItemId: counting, items: loaded })
    await markReadRequest({ kind: 'all' }, { newestItemId: counting, items: loaded })
    expect(asked).toBe(3)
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

  const kindOf = async (target: MarkReadTarget) =>
    (await markReadRequest(target, { newestItemId: cut(500), items: loaded })).kind

  it('answers for all five, by name', async () => {
    const kinds = []
    for (const [, selection] of everywhere) kinds.push(await kindOf(selection))
    expect(kinds).toEqual(['all', 'items', 'items', 'feed', 'folder'])
  })

  it('only one of them is account-wide', async () => {
    const wide = []
    for (const [name, selection] of everywhere) {
      if ((await kindOf(selection)) === 'all') wide.push(name)
    }
    expect(wide).toEqual(['all'])
  })

  it('a search is never the account-wide call, whatever is selected', async () => {
    // This is the one that costs: on "All articles" with a search showing, the
    // header button sent POST /items/read and marked the entire account (#178).
    expect(await kindOf({ kind: 'search' })).toBe('items')
  })
})

describe('a selection it does not know', () => {
  it('asks for nothing rather than for the whole account', async () => {
    // The important half of the guard: whatever it does with an unknown
    // selection, it must not be the account-wide call, which is #134.
    const alien = { kind: 'playlist', id: 1 } as unknown as MarkReadTarget
    const request = await markReadRequest(alien, { newestItemId: cut(500), items: loaded })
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

  it('uses the list on screen for a search, whatever is selected', () => {
    // A search IS the list on screen: there is no other list to compare it to,
    // and sameSelection() has nothing to match a search against.
    expect(markReadItems({ kind: 'search' }, onScreen)).toEqual(loaded)
    const starred = { selection: { kind: 'starred' } as Selection, items: loaded }
    expect(markReadItems({ kind: 'search' }, starred)).toEqual(loaded)
  })

  it("feeds markReadRequest an empty scope rather than someone else's ids", async () => {
    const request = await markReadRequest(
      { kind: 'starred' },
      { newestItemId: cut(500), items: markReadItems({ kind: 'starred' }, onScreen) }
    )
    expect(request).toEqual({ kind: 'none' })
  })
})
