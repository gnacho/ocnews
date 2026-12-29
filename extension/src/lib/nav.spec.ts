import { describe, expect, it } from 'vitest'

import type { Feed, Folder, SavedSearch } from '../api'
import { buildNavEntries, hasUnread, headerUnread, type NavEntry, type NavIcons } from './nav'

// The icons are only carried through, so a marker per kind is enough and makes
// it obvious when one is handed to the wrong entry.
const icons = {
  all: 'ICON_ALL',
  starred: 'ICON_STARRED',
  podcasts: 'ICON_PODCASTS',
  search: 'ICON_SEARCH',
  folder: 'ICON_FOLDER',
  feed: 'ICON_FEED'
} as unknown as NavIcons

const t = (s: string) => `[${s}]`

function feed(over: Partial<Feed> & { id: number }): Feed {
  return {
    url: `https://example.test/${over.id}`,
    title: `Feed ${over.id}`,
    faviconLink: '',
    added: 0,
    folderId: null,
    unreadCount: 0,
    ordering: 0,
    link: '',
    pinned: false,
    updateErrorCount: 0,
    lastUpdateError: null,
    isPodcast: false,
    ...over
  } as Feed
}

function build(
  folders: Folder[],
  feeds: Feed[],
  extra: {
    savedSearches?: SavedSearch[]
    totalUnread?: number
    starredCount?: number
    collapsed?: number[]
  } = {}
): NavEntry[] {
  return buildNavEntries({
    folders,
    feeds,
    savedSearches: extra.savedSearches ?? [],
    totalUnread: extra.totalUnread ?? 0,
    starredCount: extra.starredCount ?? 0,
    icons,
    t,
    collapsed: extra.collapsed
  })
}

/** What the sidebar actually renders: the order, the nesting and the label. */
function outline(entries: NavEntry[]): string[] {
  return entries.map((e) => `${'  '.repeat(e.depth ?? 0)}${e.label}`)
}

function keys(entries: NavEntry[]): string[] {
  return entries.map((e) => e.key)
}

function duplicateKeys(entries: NavEntry[]): string[] {
  const seen = keys(entries)
  return [...new Set(seen.filter((k, i) => seen.indexOf(k) !== i))]
}

describe('the three fixed entries', () => {
  it('come first, in order, translated', () => {
    const entries = build([], [])
    expect(outline(entries)).toEqual(['[All articles]', '[Starred]', '[Podcasts]'])
    expect(keys(entries)).toEqual(['all', 'starred', 'podcasts'])
  })

  it('carry the counts they are given', () => {
    const entries = build([], [], { totalUnread: 42, starredCount: 7 })
    expect(entries[0].unread).toBe(42)
    expect(entries[1].unread).toBe(7)
    // Podcasts has no count of its own; showing the feed total there would be
    // wrong, since it is a view over feeds already counted elsewhere.
    expect(entries[2].unread).toBe(0)
  })

  it('each get their own icon', () => {
    const entries = build([], [])
    expect(entries.map((e) => e.icon)).toEqual(['ICON_ALL', 'ICON_STARRED', 'ICON_PODCASTS'])
  })

  it('select what their name says', () => {
    const entries = build([], [])
    expect(entries.map((e) => e.sel)).toEqual([
      { kind: 'all' },
      { kind: 'starred' },
      { kind: 'podcasts' }
    ])
  })
})

describe('saved searches', () => {
  const searches = [
    { id: 1, name: 'Rust releases', query: 'rust release' },
    { id: 2, name: 'Outages', query: 'outage' }
  ] as SavedSearch[]

  it('come after the fixed entries, in the order given', () => {
    const entries = build([], [], { savedSearches: searches })
    expect(outline(entries).slice(3)).toEqual(['Rust releases', 'Outages'])
  })

  it('read across everything, with the query as the filter', () => {
    const [search] = build([], [], { savedSearches: searches }).slice(3)
    expect(search.sel).toEqual({ kind: 'all' })
    expect(search.searchQuery).toBe('rust release')
    expect(search.searchId).toBe(1)
  })

  it('are not a folder, so they are not indented', () => {
    const [search] = build([], [], { savedSearches: searches }).slice(3)
    expect(search.depth).toBeUndefined()
    expect(search.kind).toBe('search')
  })
})

describe('folders and their feeds', () => {
  it('puts each feed under its folder, indented one level', () => {
    const entries = build(
      [{ id: 1, name: 'Noticias' } as Folder],
      [feed({ id: 10, folderId: 1, title: 'El Diario' })]
    )
    expect(outline(entries).slice(3)).toEqual(['Noticias', '  El Diario'])
  })

  it('sums the unread of the feeds it holds', () => {
    const entries = build(
      [{ id: 1, name: 'Noticias' } as Folder],
      [
        feed({ id: 10, folderId: 1, unreadCount: 3 }),
        feed({ id: 11, folderId: 1, unreadCount: 4 })
      ]
    )
    expect(entries[3].unread).toBe(7)
  })

  it('shows an empty folder with nothing under it', () => {
    const entries = build([{ id: 1, name: 'Vacia' } as Folder], [])
    expect(outline(entries).slice(3)).toEqual(['Vacia'])
    expect(entries[3].unread).toBe(0)
  })

  it('puts feeds with no folder at the end', () => {
    const entries = build(
      [{ id: 1, name: 'Noticias' } as Folder],
      [feed({ id: 10, folderId: 1, title: 'Dentro' }), feed({ id: 11, folderId: null, title: 'Suelto' })]
    )
    expect(outline(entries).slice(3)).toEqual(['Noticias', '  Dentro', '  Suelto'])
  })

  it('carries the favicon, which the byline uses', () => {
    const entries = build([], [feed({ id: 10, faviconLink: 'https://example.test/i.png' })])
    expect(entries[3].favicon).toBe('https://example.test/i.png')
  })
})

describe('a feed that is failing to update', () => {
  it('says what went wrong', () => {
    const entries = build([], [feed({ id: 10, updateErrorCount: 3, lastUpdateError: 'dns failure' })])
    expect(entries[3].error).toBe('dns failure')
  })

  it('counts the failures when it does not know what went wrong', () => {
    const entries = build([], [feed({ id: 10, updateErrorCount: 3, lastUpdateError: null })])
    expect(entries[3].error).toBe('3 errors')
  })

  it('says nothing while it is working', () => {
    const entries = build([], [feed({ id: 10, updateErrorCount: 0, lastUpdateError: 'stale message' })])
    // A message left over from an error that has since cleared must not keep
    // the feed marked as broken.
    expect(entries[3].error).toBeUndefined()
  })
})

describe('subfolders', () => {
  const tree = [
    { id: 1, name: 'Tecnologia', parentId: null },
    { id: 2, name: 'Rust', parentId: 1 }
  ] as Folder[]

  it('appears once, under its parent', () => {
    // #122: it used to be emitted by the loop over every folder and again by
    // the subfolder pass, so it showed up twice with the same key.
    const entries = build(tree, [feed({ id: 10, folderId: 2, title: 'TWiR', unreadCount: 5 })])
    expect(outline(entries).slice(3)).toEqual(['Tecnologia', '  Rust', '    TWiR'])
    expect(duplicateKeys(entries)).toEqual([])
  })

  it('never produces a duplicate key, whatever the shape', () => {
    const entries = build(
      [
        { id: 1, name: 'A', parentId: null },
        { id: 2, name: 'B', parentId: null },
        { id: 3, name: 'A1', parentId: 1 },
        { id: 4, name: 'A2', parentId: 1 },
        { id: 5, name: 'B1', parentId: 2 }
      ] as Folder[],
      [
        feed({ id: 10, folderId: 1 }),
        feed({ id: 11, folderId: 3 }),
        feed({ id: 12, folderId: 4 }),
        feed({ id: 13, folderId: 5 }),
        feed({ id: 14, folderId: null })
      ]
    )
    expect(duplicateKeys(entries)).toEqual([])
    expect(new Set(keys(entries)).size).toBe(entries.length)
  })

  it('sits directly below its own parent, not after an unrelated one', () => {
    // The other half of #122: the nested copies used to be pushed in a block
    // after every root folder, so an indented child rendered under whichever
    // folder happened to precede it. Indentation is all the sidebar has to
    // express nesting, so that pointed at the wrong parent.
    const entries = build(
      [
        { id: 1, name: 'Tecnologia', parentId: null },
        { id: 2, name: 'Prensa', parentId: null },
        { id: 3, name: 'Rust', parentId: 1 },
        { id: 4, name: 'Local', parentId: 2 }
      ] as Folder[],
      [feed({ id: 30, folderId: 3, title: 'TWiR' }), feed({ id: 40, folderId: 4, title: 'Diario Local' })]
    )

    expect(outline(entries).slice(3)).toEqual([
      'Tecnologia',
      '  Rust',
      '    TWiR',
      'Prensa',
      '  Local',
      '    Diario Local'
    ])
  })

  it('comes after the parent own feeds, not before them', () => {
    const entries = build(tree, [
      feed({ id: 10, folderId: 1, title: 'LWN' }),
      feed({ id: 20, folderId: 2, title: 'TWiR' })
    ])
    expect(outline(entries).slice(3)).toEqual(['Tecnologia', '  LWN', '  Rust', '    TWiR'])
  })

  it('adds its unread to the parent without counting anything twice', () => {
    const entries = build(tree, [
      feed({ id: 10, folderId: 1, unreadCount: 3 }),
      feed({ id: 20, folderId: 2, unreadCount: 5 })
    ])
    const [parent, , child] = entries.slice(3)
    expect(parent.unread).toBe(8)
    expect(child.unread).toBe(5)
  })

  it('leaves the parent counting only its own when the subfolder is empty', () => {
    const entries = build(tree, [feed({ id: 10, folderId: 1, unreadCount: 3 })])
    expect(entries[3].unread).toBe(3)
  })

  it('sends a third level back to the top instead of losing it', () => {
    // The sidebar is one level deep, so a grandchild has nowhere to go. Caught
    // while writing these tests: the first attempt walked only the children of
    // top-level folders, which made C and its feeds vanish from the sidebar
    // altogether. The old code at least showed it, and so does this.
    const entries = build(
      [
        { id: 1, name: 'A', parentId: null },
        { id: 2, name: 'B', parentId: 1 },
        { id: 3, name: 'C', parentId: 2 }
      ] as Folder[],
      [feed({ id: 10, folderId: 3, title: 'Dentro de C', unreadCount: 4 })]
    )

    expect(outline(entries).slice(3)).toEqual(['A', '  B', 'C', '  Dentro de C'])
    expect(duplicateKeys(entries)).toEqual([])
    // And its articles are still reachable, which is the part that matters.
    expect(entries.find((e) => e.label === 'C')!.unread).toBe(4)
  })
})

describe('folding folders', () => {
  const tree = [
    { id: 1, name: 'Tecnologia', parentId: null },
    { id: 2, name: 'Rust', parentId: 1 },
    { id: 3, name: 'Prensa', parentId: null }
  ] as Folder[]
  const feeds = [
    feed({ id: 10, folderId: 1, title: 'LWN', unreadCount: 2 }),
    feed({ id: 20, folderId: 2, title: 'TWiR', unreadCount: 5 }),
    feed({ id: 30, folderId: 3, title: 'Diario' }),
    feed({ id: 40, folderId: null, title: 'Suelto' })
  ]

  it('marks a folder with feeds or subfolders as foldable and an empty one as not', () => {
    const entries = build(tree, feeds)
    const folder = (name: string) => entries.find((e) => e.label === name)!
    expect(folder('Tecnologia').hasChildren).toBe(true)
    expect(folder('Rust').hasChildren).toBe(true)
    expect(folder('Prensa').hasChildren).toBe(true)
    expect(folder('Tecnologia').collapsed).toBe(false)

    const empty = build([{ id: 9, name: 'Vacia', parentId: null } as Folder], [])[3]
    expect(empty.hasChildren).toBeUndefined()
  })

  it('hides the feeds and subfolders of a folded folder, keeping its unread', () => {
    // The parent says 2 + 5; folding it must not make the badge lose the part
    // that is no longer drawn.
    const entries = build(tree, feeds, { collapsed: [1] })
    expect(outline(entries).slice(3)).toEqual(['Tecnologia', 'Prensa', '  Diario', '  Suelto'])
    expect(entries.find((e) => e.label === 'Tecnologia')).toMatchObject({
      collapsed: true,
      unread: 7
    })
  })

  it('folds a subfolder without touching its parent or siblings', () => {
    const entries = build(tree, feeds, { collapsed: [2] })
    expect(outline(entries).slice(3)).toEqual(['Tecnologia', '  LWN', '  Rust', 'Prensa', '  Diario', '  Suelto'])
    expect(entries.find((e) => e.label === 'Rust')!.collapsed).toBe(true)
  })

  it('does not swallow the feeds with no folder when the last folder is folded', () => {
    // These are appended with depth 1 but belong to no folder; hiding by depth
    // alone would make them disappear with the last folded folder.
    const entries = build(tree, feeds, { collapsed: [3] })
    expect(outline(entries).slice(3)).toEqual([
      'Tecnologia',
      '  LWN',
      '  Rust',
      '    TWiR',
      'Prensa',
      '  Suelto'
    ])
  })
})

describe('a subfolder whose parent is missing', () => {
  const orphan = [{ id: 2, name: 'Rust', parentId: 99 }] as Folder[]

  it('is still shown, at the top level', () => {
    // Keeping this was the point of the note in #122: filtering the top level
    // down to `!parentId` alone would drop the folder and its feeds from the
    // sidebar entirely, which is worse than the duplication being fixed.
    const entries = build(orphan, [feed({ id: 10, folderId: 2, title: 'TWiR' })])
    expect(outline(entries).slice(3)).toEqual(['Rust', '  TWiR'])
  })

  it('keeps its unread, so the articles are not hidden either', () => {
    const entries = build(orphan, [feed({ id: 10, folderId: 2, unreadCount: 5 })])
    expect(entries[3].unread).toBe(5)
  })

  it('is not indented, because there is nothing above it to be inside of', () => {
    expect(build(orphan, [])[3].depth).toBeUndefined()
  })
})

describe('what the whole sidebar looks like', () => {
  it('reads top to bottom in the documented order', () => {
    const entries = build(
      [
        { id: 1, name: 'Tecnologia', parentId: null },
        { id: 2, name: 'Rust', parentId: 1 },
        { id: 3, name: 'Prensa', parentId: null }
      ] as Folder[],
      [
        feed({ id: 10, folderId: 1, title: 'LWN' }),
        feed({ id: 20, folderId: 2, title: 'TWiR' }),
        feed({ id: 30, folderId: 3, title: 'El Diario' }),
        feed({ id: 40, folderId: null, title: 'Sin carpeta' })
      ],
      {
        savedSearches: [{ id: 1, name: 'Guardada', query: 'q' }] as SavedSearch[],
        totalUnread: 9,
        starredCount: 2
      }
    )

    expect(outline(entries)).toEqual([
      '[All articles]',
      '[Starred]',
      '[Podcasts]',
      'Guardada',
      'Tecnologia',
      '  LWN',
      '  Rust',
      '    TWiR',
      'Prensa',
      '  El Diario',
      '  Sin carpeta'
    ])
    expect(duplicateKeys(entries)).toEqual([])
  })

  it('shows just the three fixed entries for an empty account', () => {
    expect(build([], [])).toHaveLength(3)
  })

  it('does not mind feeds pointing at a folder that is gone', () => {
    // The feed is not in any folder's bucket, so it is simply not drawn rather
    // than crashing the sidebar.
    const entries = build([{ id: 1, name: 'Noticias' } as Folder], [feed({ id: 10, folderId: 77 })])
    expect(outline(entries).slice(3)).toEqual(['Noticias'])
  })
})

describe('the unread count of the podcasts entry', () => {
  it('adds up the podcast feeds', () => {
    const entries = build(
      [],
      [
        feed({ id: 10, isPodcast: true, unreadCount: 4 }),
        feed({ id: 11, isPodcast: false, unreadCount: 100 }),
        feed({ id: 12, isPodcast: true, unreadCount: 3 })
      ]
    )
    expect(entries.find((e) => e.kind === 'podcasts')?.unread).toBe(7)
  })

  it('leaves out the feeds that are not podcasts', () => {
    const entries = build([], [feed({ id: 10, isPodcast: false, unreadCount: 100 })])
    expect(entries.find((e) => e.kind === 'podcasts')?.unread).toBe(0)
  })

  it('is zero with no feeds at all', () => {
    expect(build([], []).find((e) => e.kind === 'podcasts')?.unread).toBe(0)
  })

  it('counts a podcast feed inside a folder too', () => {
    // The sum is over every podcast feed, wherever it is filed.
    const entries = build(
      [{ id: 1, name: 'Audio' } as Folder],
      [feed({ id: 10, folderId: 1, isPodcast: true, unreadCount: 5 })]
    )
    expect(entries.find((e) => e.kind === 'podcasts')?.unread).toBe(5)
  })
})

describe('headerUnread', () => {
  const loaded = [{ unread: true }, { unread: false }, { unread: true }]

  function entryOf(kind: NavEntry['kind'], unread: number): NavEntry {
    return { key: 'k', kind, label: 'l', icon: icons.all, sel: { kind: 'all' }, unread }
  }

  it('reads the number the sidebar shows, not the loaded articles', () => {
    // #138: counting the loaded list capped the header at the page size, so a
    // feed with 60 unread showed 50 next to a sidebar row showing 60.
    for (const kind of ['all', 'starred', 'podcasts', 'feed', 'folder'] as const) {
      expect(headerUnread(entryOf(kind, 60), loaded)).toEqual({ kind: 'count', value: 60 })
    }
  })

  it('gives a search no number at all', () => {
    // It used to count the loaded results, which was exact while a search
    // returned 100 at once. Since #176 it paginates at 50 like every other
    // list, so that number climbed as you scrolled - 12, 25, 37 - without the
    // collection changing. There is no server-side count for a query, so the
    // honest answer is that there is no number.
    expect(headerUnread(entryOf('search', 0), loaded)).toEqual({
      kind: 'unknown',
      hasUnread: true
    })
  })

  it('ignores the entry number for a search, and the loaded list for the rest', () => {
    // A saved search entry carries unread: 0 from buildNavEntries, so reading
    // it would show a zero over a list of unread results.
    expect(headerUnread(entryOf('search', 99), loaded)).toEqual({
      kind: 'unknown',
      hasUnread: true
    })
    expect(headerUnread(entryOf('feed', 0), loaded)).toEqual({ kind: 'count', value: 0 })
  })

  it('shows nothing when no entry matches', () => {
    // A deleted feed still named in the URL matches no entry; no badge is
    // better than a number for a scope that is not there.
    expect(headerUnread(undefined, loaded)).toEqual({ kind: 'count', value: 0 })
  })

  it('reports nothing unread for a search with an empty list', () => {
    expect(headerUnread(entryOf('search', 0), [])).toEqual({
      kind: 'unknown',
      hasUnread: false
    })
  })

  it('treats a missing unread flag as read', () => {
    expect(headerUnread(entryOf('search', 0), [{}, {}])).toEqual({
      kind: 'unknown',
      hasUnread: false
    })
    expect(headerUnread(entryOf('search', 0), [{}, { unread: true }])).toEqual({
      kind: 'unknown',
      hasUnread: true
    })
  })

  it('stops at the first unread rather than walking the whole page', () => {
    // Not an optimisation: it is the difference between asking "is there
    // something" and counting, and counting is what went stale.
    let read = 0
    const counted = [{ unread: true }, { unread: true }, { unread: true }].map((item) => ({
      get unread() {
        read += 1
        return item.unread
      }
    }))
    expect(headerUnread(entryOf('search', 0), counted)).toEqual({
      kind: 'unknown',
      hasUnread: true
    })
    expect(read).toBe(1)
  })

  it('refuses a kind it does not know rather than reporting zero', () => {
    // The guard is for data drift, not for the compiler alone: a kind that
    // reached here at runtime would otherwise fall out as a silent 0.
    const alien = { key: 'k', kind: 'playlist', label: 'l', icon: icons.all, sel: { kind: 'all' }, unread: 7 }
    expect(() => headerUnread(alien as unknown as NavEntry, loaded)).toThrow(/unknown nav entry kind/)
  })
})

describe('hasUnread', () => {
  // The button to mark everything read and the badge used to hang off the same
  // `unreadCount > 0`, so a search - which has no count - would have lost the
  // button along with the number (#188, and #178 is what put that button in the
  // search view in the first place).
  it('follows the number when there is one', () => {
    expect(hasUnread({ kind: 'count', value: 3 })).toBe(true)
    expect(hasUnread({ kind: 'count', value: 0 })).toBe(false)
  })

  it('answers without a number when there is none', () => {
    expect(hasUnread({ kind: 'unknown', hasUnread: true })).toBe(true)
    expect(hasUnread({ kind: 'unknown', hasUnread: false })).toBe(false)
  })

  it('does not read the count of something that has no count', () => {
    // If this ever reads `value` on the unknown case it gets undefined, and
    // `undefined > 0` is false: the button would vanish silently.
    expect(hasUnread({ kind: 'unknown', hasUnread: true } as never)).toBe(true)
  })
})
