import type { Selection } from '../api'
import type { NavEntry } from './nav'

// What counts as "selected" is the route plus the search box, not the route
// alone. Clicking a saved search deliberately leaves the URL where it is, so
// anything deriving the highlight from the route by itself gets it wrong.
//
// It used to be derived twice, by two computeds that disagreed: one of them
// could never match a saved search at all, and the other matched two entries
// at once and kept whichever came first in the list (#127). Both the sidebar
// highlight and the header title now come from the single answer below.

/** Route names the sidebar can select. */
export const ROUTE_SELECTIONS = {
  'news-starred': { kind: 'starred' },
  'news-podcasts': { kind: 'podcasts' }
} as const satisfies Record<string, Selection>

function firstParam(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  // vue-router types a repeatable param as string[].
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return undefined
}

/**
 * What the current URL points at.
 *
 * An id that is not a number stays NaN on purpose. Since NaN equals nothing,
 * not even itself, such a selection matches no entry: the sidebar highlights
 * nothing and the header falls back to its default, which is what a wrong URL
 * should look like. Quietly turning it into "all articles" would show a full
 * list while the address bar claims to be on one feed.
 */
export function selectionFromRoute(name: unknown, params: Record<string, unknown> = {}): Selection {
  if (name === 'news-feed') {
    return { kind: 'feed', id: Number(firstParam(params.feedId)) }
  }
  if (name === 'news-folder') {
    return { kind: 'folder', id: Number(firstParam(params.folderId)) }
  }
  if (typeof name === 'string' && name in ROUTE_SELECTIONS) {
    return ROUTE_SELECTIONS[name as keyof typeof ROUTE_SELECTIONS]
  }
  return { kind: 'all' }
}

/**
 * Whether two selections point at the same thing.
 *
 * Compared field by field. The previous version serialised both sides with
 * JSON.stringify, which only worked because every Selection in the codebase
 * happened to be written with `kind` before `id`.
 */
export function sameSelection(a: Selection, b: Selection): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'feed' || a.kind === 'folder') {
    return a.id === (b as { id: number }).id
  }
  return true
}

/**
 * The one entry the sidebar highlights and the header is named after.
 *
 * An active saved search wins over the route, because the route is exactly
 * what clicking it left untouched. A free-text search that matches no saved
 * search falls through, so typing in the box keeps the current place
 * highlighted instead of clearing it.
 */
export function activeEntry(
  entries: NavEntry[],
  selection: Selection,
  searchQuery: string
): NavEntry | undefined {
  const query = searchQuery.trim()
  if (query !== '') {
    const saved = entries.find((entry) => entry.kind === 'search' && entry.searchQuery === query)
    if (saved) return saved
  }
  // Saved searches carry sel: { kind: 'all' }, so they have to be excluded
  // here or one of them could be returned for the plain "All articles" route.
  return entries.find((entry) => entry.kind !== 'search' && sameSelection(entry.sel, selection))
}
