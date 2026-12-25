import { describe, expect, it } from 'vitest'

import type { Selection } from '../api'
import type { NavEntry } from './nav'
import { activeEntry, sameSelection, selectionFromRoute } from './selection'

function entry(over: Partial<NavEntry> & { key: string; kind: NavEntry['kind'] }): NavEntry {
  return { label: over.key, icon: {}, sel: { kind: 'all' }, unread: 0, ...over } as NavEntry
}

/** The sidebar as it is actually built: fixed entries, searches, then folders. */
const sidebar: NavEntry[] = [
  entry({ key: 'all', kind: 'all', label: 'All articles', sel: { kind: 'all' } }),
  entry({ key: 'starred', kind: 'starred', label: 'Starred', sel: { kind: 'starred' } }),
  entry({ key: 'podcasts', kind: 'podcasts', label: 'Podcasts', sel: { kind: 'podcasts' } }),
  entry({ key: 'search-1', kind: 'search', label: 'Rust releases', sel: { kind: 'all' }, searchQuery: 'rust' }),
  entry({ key: 'search-2', kind: 'search', label: 'Outages', sel: { kind: 'all' }, searchQuery: 'outage' }),
  entry({ key: 'folder-1', kind: 'folder', label: 'Tecnologia', sel: { kind: 'folder', id: 1 } }),
  entry({ key: 'feed-3', kind: 'feed', label: 'LWN', sel: { kind: 'feed', id: 3 } })
]

describe('selectionFromRoute', () => {
  it('reads a feed and a folder id', () => {
    expect(selectionFromRoute('news-feed', { feedId: '3' })).toEqual({ kind: 'feed', id: 3 })
    expect(selectionFromRoute('news-folder', { folderId: '12' })).toEqual({ kind: 'folder', id: 12 })
  })

  it('maps the fixed routes', () => {
    expect(selectionFromRoute('news-starred')).toEqual({ kind: 'starred' })
    expect(selectionFromRoute('news-podcasts')).toEqual({ kind: 'podcasts' })
  })

  it('falls back to all articles for the index and for anything unknown', () => {
    expect(selectionFromRoute('news')).toEqual({ kind: 'all' })
    expect(selectionFromRoute(undefined)).toEqual({ kind: 'all' })
    expect(selectionFromRoute(Symbol('news-feed'))).toEqual({ kind: 'all' })
  })

  it('takes the first value of a repeatable param', () => {
    expect(selectionFromRoute('news-feed', { feedId: ['7', '9'] })).toEqual({ kind: 'feed', id: 7 })
  })

  it('leaves a non-numeric id as NaN, which matches nothing', () => {
    // Deliberate: a wrong URL should highlight nothing rather than silently
    // show every article while the address bar claims to be on one feed.
    const selection = selectionFromRoute('news-feed', { feedId: 'abc' })
    expect(selection.kind).toBe('feed')
    expect(Number.isNaN((selection as { id: number }).id)).toBe(true)
    expect(activeEntry(sidebar, selection, '')).toBeUndefined()
  })

  it('does the same for a missing id', () => {
    expect(activeEntry(sidebar, selectionFromRoute('news-feed', {}), '')).toBeUndefined()
    expect(activeEntry(sidebar, selectionFromRoute('news-folder', { folderId: '' }), '')).toBeUndefined()
  })
})

describe('sameSelection', () => {
  it('matches the kinds that carry no id', () => {
    expect(sameSelection({ kind: 'all' }, { kind: 'all' })).toBe(true)
    expect(sameSelection({ kind: 'starred' }, { kind: 'starred' })).toBe(true)
    expect(sameSelection({ kind: 'all' }, { kind: 'starred' })).toBe(false)
  })

  it('matches a feed or folder by id', () => {
    expect(sameSelection({ kind: 'feed', id: 3 }, { kind: 'feed', id: 3 })).toBe(true)
    expect(sameSelection({ kind: 'feed', id: 3 }, { kind: 'feed', id: 4 })).toBe(false)
  })

  it('does not confuse a folder with a feed of the same id', () => {
    expect(sameSelection({ kind: 'feed', id: 1 }, { kind: 'folder', id: 1 })).toBe(false)
  })

  it('does not depend on the order the object was written in', () => {
    // The old comparison stringified both sides, so this was only safe by
    // coincidence: every Selection in the codebase happened to put kind first.
    const written: Selection = { kind: 'feed', id: 3 }
    const reversed = { id: 3, kind: 'feed' } as Selection
    expect(sameSelection(written, reversed)).toBe(true)
    expect(JSON.stringify(written)).not.toBe(JSON.stringify(reversed))
  })

  it('never matches a NaN id, not even against itself', () => {
    const nan: Selection = { kind: 'feed', id: NaN }
    expect(sameSelection(nan, nan)).toBe(false)
  })
})

describe('activeEntry', () => {
  describe('with no search running', () => {
    it('finds the entry the route points at', () => {
      expect(activeEntry(sidebar, { kind: 'starred' }, '')?.key).toBe('starred')
      expect(activeEntry(sidebar, { kind: 'feed', id: 3 }, '')?.key).toBe('feed-3')
      expect(activeEntry(sidebar, { kind: 'folder', id: 1 }, '')?.key).toBe('folder-1')
    })

    it('does not return a saved search for the plain index route', () => {
      // Saved searches carry sel: { kind: 'all' }, so they have to be excluded
      // or one of them could be returned for "All articles".
      expect(activeEntry(sidebar, { kind: 'all' }, '')?.key).toBe('all')
    })

    it('still does not, whatever order the sidebar is built in', () => {
      // The check above passes either way today, because buildNavEntries emits
      // `all` before the searches and `find` reaches it first. Caught by
      // mutation: removing the exclusion broke nothing. Pinning the property
      // rather than the current ordering, so a future reshuffle of the sidebar
      // cannot make the header announce a search the user never ran.
      const searchesFirst = [...sidebar].sort((a, b) =>
        a.kind === 'search' && b.kind !== 'search' ? -1 : b.kind === 'search' && a.kind !== 'search' ? 1 : 0
      )
      expect(searchesFirst[0].kind).toBe('search')
      expect(activeEntry(searchesFirst, { kind: 'all' }, '')?.key).toBe('all')
    })

    it('returns nothing when the route points at something not in the sidebar', () => {
      expect(activeEntry(sidebar, { kind: 'feed', id: 999 }, '')).toBeUndefined()
    })

    it('returns nothing for an empty sidebar', () => {
      expect(activeEntry([], { kind: 'all' }, '')).toBeUndefined()
    })
  })

  describe('with a saved search clicked', () => {
    // #127: clicking a saved search does not change the route, by design. The
    // old code derived the highlight from the route alone, so two entries
    // matched at once and `find` kept whichever came first - meaning the
    // search was never shown as selected from All articles, Starred or
    // Podcasts, and the header title never named it from anywhere.
    const from: Array<[string, Selection]> = [
      ['All articles', { kind: 'all' }],
      ['Starred', { kind: 'starred' }],
      ['Podcasts', { kind: 'podcasts' }],
      ['a folder', { kind: 'folder', id: 1 }],
      ['a feed', { kind: 'feed', id: 3 }]
    ]

    it.each(from)('is the selected entry when clicked from %s', (_where, selection) => {
      const active = activeEntry(sidebar, selection, 'rust')
      expect(active?.key).toBe('search-1')
      expect(active?.label).toBe('Rust releases')
    })

    it('picks the search that matches, not just any search', () => {
      expect(activeEntry(sidebar, { kind: 'all' }, 'outage')?.key).toBe('search-2')
    })

    it('ignores the whitespace a text field leaves behind', () => {
      expect(activeEntry(sidebar, { kind: 'all' }, '  rust  ')?.key).toBe('search-1')
    })
  })

  describe('with free text typed in the search box', () => {
    it('keeps the current place highlighted', () => {
      // Typing something that is not a saved search should not clear the
      // sidebar: the user is still reading inside that feed.
      expect(activeEntry(sidebar, { kind: 'feed', id: 3 }, 'kernel')?.key).toBe('feed-3')
      expect(activeEntry(sidebar, { kind: 'all' }, 'kernel')?.key).toBe('all')
    })

    it('does not match a saved search by a prefix of its query', () => {
      // 'rus' is not 'rust'; a partial match would highlight a search the user
      // has not actually run.
      expect(activeEntry(sidebar, { kind: 'all' }, 'rus')?.key).toBe('all')
    })

    it('treats a blank query as no search at all', () => {
      expect(activeEntry(sidebar, { kind: 'all' }, '   ')?.key).toBe('all')
    })
  })

  it('disagrees with the old pair of computeds exactly where #127 says', () => {
    // The old highlight and the old title, copied literally from the view.
    const oldKey = (selection: Selection, query: string) => {
      const searchActive = query.trim() !== ''
      const isActive = (e: NavEntry) =>
        e.kind === 'search'
          ? searchActive && query.trim() === e.searchQuery
          : JSON.stringify(e.sel) === JSON.stringify(selection)
      return sidebar.find(isActive)?.key ?? ''
    }
    const oldTitle = (selection: Selection) =>
      sidebar.find((e) => JSON.stringify(e.sel) === JSON.stringify(selection))?.label ?? 'News'

    const differences = []
    for (const query of ['', 'rust', 'outage', 'kernel']) {
      for (const selection of [
        { kind: 'all' },
        { kind: 'starred' },
        { kind: 'podcasts' },
        { kind: 'folder', id: 1 },
        { kind: 'feed', id: 3 }
      ] as Selection[]) {
        const now = activeEntry(sidebar, selection, query)
        const before = { key: oldKey(selection, query), title: oldTitle(selection) }
        if (before.key !== (now?.key ?? '') || before.title !== (now?.label ?? 'News')) {
          differences.push({ query, selection: selection.kind, before, now: now?.key })
        }
      }
    }

    // Every difference is a search being run, and nothing else changes.
    expect(differences.every((d) => d.query === 'rust' || d.query === 'outage')).toBe(true)
    // All five starting points were wrong before, which is the measurement in
    // the issue, and there are two saved searches to click.
    expect(differences).toHaveLength(10)
    expect(differences.every((d) => d.now?.startsWith('search-'))).toBe(true)
  })
})
