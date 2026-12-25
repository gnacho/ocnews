import { describe, expect, it } from 'vitest'

import type { Item, Selection } from '../api'
import type { PageMerge } from './itemQuery'
import {
  BATCH,
  effectiveReadState,
  fetchSelection,
  hasMore,
  itemLoadAction,
  mergePage,
  mergeSearchPage,
  pageCursor,
  visibleItems
} from './itemQuery'

function item(id: number, feedId = 7): Item {
  return { id, feedId, unread: true } as Item
}

/** The ids of a page that came back full, which is what means "there is more". */
function fullPageIds(): number[] {
  return Array.from({ length: BATCH }, (_, i) => 1000 - i)
}

/** A page as the server hands it over: newest first unless asked otherwise. */
function page(ids: number[], feedId = 7): Item[] {
  return ids.map((id) => item(id, feedId))
}

describe('effectiveReadState', () => {
  it('forces all in starred, whatever the filter says', () => {
    // A starred article you have already read is still starred; hiding it
    // there would be a new way to lose things.
    expect(effectiveReadState({ kind: 'starred' }, 'unread')).toBe('all')
    expect(effectiveReadState({ kind: 'starred' }, 'read')).toBe('all')
    expect(effectiveReadState({ kind: 'starred' }, 'all')).toBe('all')
  })

  it('passes the filter through everywhere else', () => {
    const elsewhere: Selection[] = [
      { kind: 'all' },
      { kind: 'podcasts' },
      { kind: 'feed', id: 3 },
      { kind: 'folder', id: 1 }
    ]
    for (const selection of elsewhere) {
      expect(effectiveReadState(selection, 'unread')).toBe('unread')
      expect(effectiveReadState(selection, 'read')).toBe('read')
    }
  })
})

describe('fetchSelection', () => {
  it('asks for everything when showing podcasts', () => {
    // The API has no podcast category; the filtering happens here.
    expect(fetchSelection({ kind: 'podcasts' })).toEqual({ kind: 'all' })
  })

  it('leaves every other selection alone', () => {
    const untouched: Selection[] = [
      { kind: 'all' },
      { kind: 'starred' },
      { kind: 'feed', id: 3 },
      { kind: 'folder', id: 1 }
    ]
    for (const selection of untouched) {
      expect(fetchSelection(selection)).toEqual(selection)
    }
  })
})

describe('pageCursor', () => {
  it('is the oldest id of the page, newest first', () => {
    expect(pageCursor(page([1000, 999, 998]), false)).toBe(998)
  })

  it('is the newest id of the page, oldest first', () => {
    expect(pageCursor(page([1, 2, 3]), true)).toBe(3)
  })

  it('has no cursor for an empty page', () => {
    // This is #132: Math.min(...[]) is Infinity and Math.max(...[]) is
    // -Infinity, both truthy, and String(Infinity) is "Infinity", which went
    // into the query string. The backend could not parse it, dropped the
    // cursor and served page one again - so load more repeated forever.
    expect(pageCursor([], false)).toBeUndefined()
    expect(pageCursor([], true)).toBeUndefined()
  })

  it('does not rely on the page arriving in order', () => {
    expect(pageCursor(page([998, 1000, 999]), false)).toBe(998)
    expect(pageCursor(page([3, 1, 2]), true)).toBe(3)
  })

  it('handles a page of one', () => {
    expect(pageCursor(page([42]), false)).toBe(42)
    expect(pageCursor(page([42]), true)).toBe(42)
  })
})

describe('hasMore', () => {
  it('is true on a full page', () => {
    expect(hasMore(page(Array.from({ length: BATCH }, (_, k) => 1000 - k)))).toBe(true)
  })

  it('is false on a short page', () => {
    expect(hasMore(page([3, 2, 1]))).toBe(false)
    expect(hasMore([])).toBe(false)
  })

  it('judges the page the server sent, not what survives filtering', () => {
    // In Podcasts a full page can contain no episodes at all, and there are
    // still more articles to look through.
    const full = page(Array.from({ length: BATCH }, (_, k) => 1000 - k))
    expect(visibleItems(full, { kind: 'podcasts' }, new Set([42]))).toHaveLength(0)
    expect(hasMore(full)).toBe(true)
  })
})

describe('visibleItems', () => {
  const mixed = [item(10, 42), item(9, 7), item(8, 42), item(7, 7)]

  it('keeps only episodes in podcasts', () => {
    expect(visibleItems(mixed, { kind: 'podcasts' }, new Set([42])).map((i) => i.id)).toEqual([10, 8])
  })

  it('keeps everything everywhere else', () => {
    for (const selection of [{ kind: 'all' }, { kind: 'starred' }, { kind: 'feed', id: 7 }] as Selection[]) {
      expect(visibleItems(mixed, selection, new Set([42]))).toHaveLength(4)
    }
  })

  it('shows nothing when no feed is a podcast', () => {
    expect(visibleItems(mixed, { kind: 'podcasts' }, new Set())).toHaveLength(0)
  })
})

describe('mergePage', () => {
  const podcastIds = new Set([42])

  it('appends to what was already shown', () => {
    const merged = mergePage({
      previous: page([1000, 999]),
      page: page([998, 997]),
      selection: { kind: 'all' },
      podcastIds,
      oldestFirst: false
    })
    expect(merged.items.map((i) => i.id)).toEqual([1000, 999, 998, 997])
  })

  it('starts from nothing when previous is empty', () => {
    const merged = mergePage({
      previous: [],
      page: page([3, 2, 1]),
      selection: { kind: 'all' },
      podcastIds,
      oldestFirst: false
    })
    expect(merged.items.map((i) => i.id)).toEqual([3, 2, 1])
  })

  it('takes the cursor from the page, not from what is shown', () => {
    // The whole of #132 in one assertion: a page of 50 with a single episode
    // near the top must still advance past the other 49.
    const fetched = [item(1000, 42), ...page(Array.from({ length: 49 }, (_, k) => 999 - k))]
    const merged = mergePage({
      previous: [],
      page: fetched,
      selection: { kind: 'podcasts' },
      podcastIds,
      oldestFirst: false
    })
    expect(merged.items.map((i) => i.id)).toEqual([1000])
    expect(merged.cursor).toBe(951)
    expect(merged.more).toBe(true)
  })

  it('has no cursor when the page came back empty, and stops asking', () => {
    const merged = mergePage({
      previous: page([3, 2, 1]),
      page: [],
      selection: { kind: 'all' },
      podcastIds,
      oldestFirst: false
    })
    expect(merged.cursor).toBeUndefined()
    expect(merged.more).toBe(false)
    expect(merged.items.map((i) => i.id)).toEqual([3, 2, 1])
  })

  it('keeps saying there is more when a full page yields no episodes', () => {
    const full = page(Array.from({ length: BATCH }, (_, k) => 1000 - k))
    const merged = mergePage({
      previous: [],
      page: full,
      selection: { kind: 'podcasts' },
      podcastIds,
      oldestFirst: false
    })
    expect(merged.items).toHaveLength(0)
    expect(merged.more).toBe(true)
    expect(merged.cursor).toBe(951)
  })
})

describe('paginating Podcasts end to end', () => {
  // #132 measured three catalogues. Replayed here against the server contract
  // as it behaves after #131: newest first, `id < offset`, BATCH per page.
  const PODCAST_FEED = 42

  function server(catalogue: Item[]) {
    return (cursor: number | undefined) =>
      catalogue.filter((i) => cursor === undefined || i.id < cursor).slice(0, BATCH)
  }

  /**
   * Presses load more until the button goes away, or gives up. Everything the
   * loop knows comes out of mergePage, so a cursor taken from the displayed
   * list again - which is the bug - fails here rather than passing quietly.
   */
  function readThrough(catalogue: Item[], maxClicks = 20) {
    const fetchPage = server(catalogue)
    const podcastIds = new Set([PODCAST_FEED])
    const selection: Selection = { kind: 'podcasts' }
    let merged: PageMerge = { items: [], cursor: undefined, more: true }
    let clicks = 0
    const cursors: Array<number | undefined> = []

    while (merged.more && clicks <= maxClicks) {
      merged = mergePage({
        previous: merged.items,
        page: fetchPage(merged.cursor),
        selection,
        podcastIds,
        oldestFirst: false
      })
      cursors.push(merged.cursor)
      clicks++
    }
    return { shown: merged.items.length, clicks, cursors, stuck: merged.more }
  }

  function catalogue(isPodcast: (id: number) => boolean, size = 300): Item[] {
    return Array.from({ length: size }, (_, k) => item(size - k, isPodcast(size - k) ? PODCAST_FEED : 7))
  }

  it('reaches every episode when they are spread out', () => {
    const result = readThrough(catalogue((id) => id % 10 === 0))
    expect(result.shown).toBe(30)
    expect(result.stuck).toBe(false)
  })

  it('reaches every episode when they are the newest articles', () => {
    // Scenario B: the cursor used to freeze at 281 because that was the oldest
    // episode on screen, and the button stayed forever.
    const result = readThrough(catalogue((id) => id > 280))
    expect(result.shown).toBe(20)
    expect(result.stuck).toBe(false)
    expect(new Set(result.cursors).size).toBe(result.cursors.length)
  })

  it('reaches every episode when none of them is in the first page', () => {
    // Scenario C: the user saw an empty list with a load more button that did
    // nothing, while 20 episodes sat in the catalogue.
    const result = readThrough(catalogue((id) => id <= 20))
    expect(result.shown).toBe(20)
    expect(result.stuck).toBe(false)
  })

  it('never sends the same cursor twice, in any of the three', () => {
    // The property behind all of the above: a cursor that repeats means the
    // next page is the page just fetched.
    for (const isPodcast of [(id: number) => id % 10 === 0, (id: number) => id > 280, (id: number) => id <= 20]) {
      const { cursors } = readThrough(catalogue(isPodcast))
      const defined = cursors.filter((c): c is number => c !== undefined)
      expect(new Set(defined).size).toBe(defined.length)
    }
  })

  it('reaches every episode reading oldest first too', () => {
    const catalogueAsc = catalogue((id) => id > 280)
    const fetchPage = (cursor: number | undefined) =>
      [...catalogueAsc]
        .sort((a, b) => a.id - b.id)
        .filter((i) => cursor === undefined || i.id > cursor)
        .slice(0, BATCH)
    let merged: PageMerge = { items: [], cursor: undefined, more: true }
    let clicks = 0
    while (merged.more && clicks <= 20) {
      merged = mergePage({
        previous: merged.items,
        page: fetchPage(merged.cursor),
        selection: { kind: 'podcasts' },
        podcastIds: new Set([PODCAST_FEED]),
        oldestFirst: true
      })
      clicks++
    }
    expect(merged.items).toHaveLength(20)
    expect(merged.more).toBe(false)
  })
})

describe('itemLoadAction', () => {
  it('loads from scratch with nothing in flight', () => {
    expect(itemLoadAction({ append: false, inFlight: false })).toEqual({ kind: 'load' })
  })

  it('lets a fresh load supersede one already in flight', () => {
    // #162: this is the case that has to work. Changing feed while the
    // previous one loads cannot be refused - refusing it would leave the list
    // showing the feed the user just left.
    expect(itemLoadAction({ append: true, inFlight: false })).toEqual({ kind: 'append' })
    expect(itemLoadAction({ append: false, inFlight: true })).toEqual({ kind: 'load' })
  })

  it('refuses a second page while one is being fetched', () => {
    // cursor only moves when a response arrives, so both requests went out
    // with the same offset and mergePage concatenated the page twice.
    expect(itemLoadAction({ append: true, inFlight: true })).toEqual({ kind: 'busy' })
  })
})

describe('mergeSearchPage', () => {
  it('reports that there is more when the page came back full', () => {
    // The view hard-coded moreAvailable to false, so a search over months of
    // articles ended at the first page with no way to ask for another (#176).
    const merged = mergeSearchPage({ previous: [], page: page(fullPageIds()), oldestFirst: false })
    expect(merged.more).toBe(true)
    expect(merged.cursor).toBe(Math.min(...fullPageIds()))
  })

  it('reports that there is no more when the page came back short', () => {
    const merged = mergeSearchPage({ previous: [], page: page([1000, 999]), oldestFirst: false })
    expect(merged.more).toBe(false)
  })

  it('has nothing to ask for when nothing came back', () => {
    const merged = mergeSearchPage({ previous: [], page: [], oldestFirst: false })
    expect(merged.cursor).toBeUndefined()
    expect(merged.more).toBe(false)
    expect(merged.items).toEqual([])
  })

  it('appends to what was already shown', () => {
    const merged = mergeSearchPage({
      previous: page([1000, 999]),
      page: page([998, 997]),
      oldestFirst: false
    })
    expect(merged.items.map((i) => i.id)).toEqual([1000, 999, 998, 997])
  })

  it('takes the cursor from the end of the page in each order', () => {
    const ids = [1000, 999, 998]
    expect(mergeSearchPage({ previous: [], page: page(ids), oldestFirst: false }).cursor).toBe(998)
    expect(mergeSearchPage({ previous: [], page: page(ids), oldestFirst: true }).cursor).toBe(1000)
  })

  it('does not filter the page by the current selection', () => {
    // The search is not scoped to the selection on the server, so dropping
    // rows here would show less than was asked for - which is why this is a
    // separate function and not a flag on mergePage.
    const merged = mergeSearchPage({ previous: [], page: page([1000, 999], 42), oldestFirst: false })
    expect(merged.items).toHaveLength(2)
  })
})
