import { describe, expect, it } from 'vitest'

import type { Selection } from '../api'
import type { NavEntry } from './nav'
import { selectRequest } from './navigate'

function entry(over: Partial<NavEntry> & { kind: NavEntry['kind']; sel: Selection }): NavEntry {
  return {
    key: 'k',
    label: 'Label',
    icon: {} as NavEntry['icon'],
    unread: 0,
    ...over
  }
}

describe('where each entry goes', () => {
  const routes: Array<[string, Selection, string]> = [
    ['all', { kind: 'all' }, '/news/'],
    ['starred', { kind: 'starred' }, '/news/starred'],
    ['podcasts', { kind: 'podcasts' }, '/news/podcasts'],
    ['feed', { kind: 'feed', id: 10 }, '/news/feed/10'],
    ['folder', { kind: 'folder', id: 3 }, '/news/folder/3']
  ]

  it.each(routes)('%s goes to its own route', (kind, sel, path) => {
    const request = selectRequest(entry({ kind: kind as NavEntry['kind'], sel }), false)
    expect(request).toEqual({ kind: 'navigate', path, clearSearch: false })
  })

  it('carries the id, not the position', () => {
    // A feed and a folder can share a number; the path has to say which.
    expect(selectRequest(entry({ kind: 'feed', sel: { kind: 'feed', id: 1 } }), false)).toMatchObject({
      path: '/news/feed/1'
    })
    expect(selectRequest(entry({ kind: 'folder', sel: { kind: 'folder', id: 1 } }), false)).toMatchObject({
      path: '/news/folder/1'
    })
  })

  it('refuses a selection it does not know rather than landing on the front page', () => {
    const alien = entry({ kind: 'feed', sel: { kind: 'playlist', id: 1 } as unknown as Selection })
    expect(() => selectRequest(alien, false)).toThrow(/unknown selection/)
  })
})

describe('a saved search', () => {
  it('sets the query and goes to the route of its own selection', () => {
    // A saved search reads across everything - the entry carries
    // sel: { kind: 'all' } - and until #186 that meant "no route of its own",
    // so the route stayed on whatever feed you were standing in. Once the
    // search started travelling scoped to the selection (#179), that stale
    // route became the scope.
    const request = selectRequest(
      entry({ kind: 'search', sel: { kind: 'all' }, searchQuery: 'rust release' }),
      false
    )
    expect(request).toEqual({ kind: 'search', query: 'rust release', path: '/news/' })
  })

  it('replaces whatever was being searched before', () => {
    const request = selectRequest(
      entry({ kind: 'search', sel: { kind: 'all' }, searchQuery: 'wayland' }),
      true
    )
    expect(request).toEqual({ kind: 'search', query: 'wayland', path: '/news/' })
  })

  it('falls back to an empty query when the search carries none', () => {
    const request = selectRequest(entry({ kind: 'search', sel: { kind: 'all' } }), false)
    expect(request).toEqual({ kind: 'search', query: '', path: '/news/' })
  })

  it('takes the route from the entry, not from a constant', () => {
    // If a saved search ever carries a narrower scope, the route follows it
    // rather than silently disagreeing with it - which is the whole defect.
    expect(
      selectRequest(entry({ kind: 'search', sel: { kind: 'feed', id: 7 }, searchQuery: 'x' }), false)
    ).toEqual({ kind: 'search', query: 'x', path: '/news/feed/7' })
  })

  it('always carries a route, so the scope can never come from a stale one', () => {
    for (const q of ['rust', '', 'a b c']) {
      const request = selectRequest(
        entry({ kind: 'search', sel: { kind: 'all' }, searchQuery: q }),
        true
      )
      expect(request.kind).toBe('search')
      expect(request).toHaveProperty('path')
    }
  })
})

describe('clearing a running search', () => {
  const everywhere: Selection[] = [
    { kind: 'all' },
    { kind: 'starred' },
    { kind: 'podcasts' },
    { kind: 'feed', id: 10 },
    { kind: 'folder', id: 3 }
  ]

  it('asks to clear it from every entry that navigates', () => {
    // #143: clicking Starred with a search running changed the URL and
    // nothing else, because loadItems checks searchActive before anything.
    // With free text typed in, the header then said Starred while the list
    // showed the search results.
    for (const sel of everywhere) {
      expect(selectRequest(entry({ kind: 'feed', sel }), true)).toMatchObject({ clearSearch: true })
    }
  })

  it('asks for nothing when no search is running', () => {
    for (const sel of everywhere) {
      expect(selectRequest(entry({ kind: 'feed', sel }), false)).toMatchObject({ clearSearch: false })
    }
  })

  it('never reports clearSearch for a saved search, which sets one instead', () => {
    const request = selectRequest(entry({ kind: 'search', sel: { kind: 'all' }, searchQuery: 'x' }), true)
    expect(request).not.toHaveProperty('clearSearch')
  })
})
