import type { Component } from 'vue'

import type { Feed, Folder, SavedSearch, Selection } from '../api'

export interface NavEntry {
  key: string
  kind: 'all' | 'starred' | 'podcasts' | 'search' | 'folder' | 'feed'
  label: string
  icon: Component
  sel: Selection
  unread: number
  error?: string
  depth?: number
  favicon?: string
  searchQuery?: string
  searchId?: number
  /** A folder with feeds or subfolders under it, so it can be folded. */
  hasChildren?: boolean
  /** The folder is folded: its descendants are not in the list. */
  collapsed?: boolean
}

/** The icons the sidebar draws, passed in so this file stays free of them. */
export interface NavIcons {
  all: Component
  starred: Component
  podcasts: Component
  search: Component
  folder: Component
  feed: Component
}

export interface NavInput {
  folders: Folder[]
  feeds: Feed[]
  savedSearches: SavedSearch[]
  totalUnread: number
  starredCount: number
  icons: NavIcons
  /** Translator, so the three fixed labels come out in the user's language. */
  t: (s: string) => string
  /** Folders the user folded: their descendants are left out of the nav. */
  collapsed?: Iterable<number>
}

/** Feeds with no folder are collected under this key. */
const NO_FOLDER = 0

function feedError(feed: Feed): string | undefined {
  if (feed.updateErrorCount <= 0) return undefined
  return feed.lastUpdateError ?? `${feed.updateErrorCount} errors`
}

function unreadOf(feeds: Feed[]): number {
  return feeds.reduce((total, feed) => total + feed.unreadCount, 0)
}

/**
 * Builds the sidebar, top to bottom: the three fixed entries, the saved
 * searches, then each root folder with its feeds and its subfolders, and
 * finally the feeds that belong to no folder.
 *
 * A folder counts as a root when it has no parent, and also when its parent
 * is not in the list at all. That second case matters: without it such a
 * folder belongs to no branch and disappears from the sidebar along with its
 * feeds, which is worse than showing it at the top (#122).
 */
export function buildNavEntries(input: NavInput): NavEntry[] {
  const { folders, feeds, savedSearches, icons, t } = input
  const collapsedIds = new Set(input.collapsed ?? [])

  const feedsByFolder = new Map<number, Feed[]>()
  for (const feed of feeds) {
    const key = feed.folderId ?? NO_FOLDER
    feedsByFolder.set(key, [...(feedsByFolder.get(key) ?? []), feed])
  }
  const folderFeeds = (id: number) => feedsByFolder.get(id) ?? []

  const byId = new Map(folders.map((f) => [f.id, f]))
  const parentOf = (folder: Folder) =>
    folder.parentId ? byId.get(folder.parentId) : undefined

  // A folder is drawn as a child only when its parent is itself at the top
  // level. Everything else goes to the top: a folder whose parent is missing,
  // and a third level, which the one-deep sidebar has no room for. Dropping
  // either would hide those folders and their feeds outright.
  const isChild = (folder: Folder) => {
    const parent = parentOf(folder)
    return parent !== undefined && parentOf(parent) === undefined
  }
  const isTopLevel = (folder: Folder) => !isChild(folder)

  const childrenOf = new Map<number, Folder[]>()
  for (const folder of folders) {
    if (!isChild(folder)) continue
    const parent = folder.parentId as number
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), folder])
  }

  const feedEntry = (feed: Feed, depth: number): NavEntry => ({
    key: `feed-${feed.id}`,
    kind: 'feed',
    label: feed.title,
    icon: icons.feed,
    sel: { kind: 'feed', id: feed.id },
    unread: feed.unreadCount,
    error: feedError(feed),
    depth,
    favicon: feed.faviconLink
  })

  const folderEntry = (
    folder: Folder,
    unread: number,
    depth: number | undefined,
    hasChildren: boolean
  ): NavEntry => ({
    key: `folder-${folder.id}`,
    kind: 'folder',
    label: folder.name,
    icon: icons.folder,
    sel: { kind: 'folder', id: folder.id },
    unread,
    ...(depth === undefined ? {} : { depth }),
    ...(hasChildren ? { hasChildren: true, collapsed: collapsedIds.has(folder.id) } : {})
  })

  const entries: NavEntry[] = [
    {
      key: 'all',
      kind: 'all',
      label: t('All articles'),
      icon: icons.all,
      sel: { kind: 'all' },
      unread: input.totalUnread
    },
    {
      key: 'starred',
      kind: 'starred',
      label: t('Starred'),
      icon: icons.starred,
      sel: { kind: 'starred' },
      unread: input.starredCount
    },
    {
      key: 'podcasts',
      kind: 'podcasts',
      label: t('Podcasts'),
      icon: icons.podcasts,
      sel: { kind: 'podcasts' },
      // Was a flat 0, so the row never showed a badge and the list header had
      // nothing to read either, even though the number is a sum over feeds
      // already in hand (#138).
      unread: unreadOf(input.feeds.filter((feed) => feed.isPodcast))
    }
  ]

  for (const search of savedSearches) {
    entries.push({
      key: `search-${search.id}`,
      kind: 'search',
      label: search.name,
      icon: icons.search,
      // A saved search reads across everything; the query is what narrows it.
      sel: { kind: 'all' },
      unread: 0,
      searchQuery: search.query,
      searchId: search.id
    })
  }

  for (const folder of folders.filter(isTopLevel)) {
    const children = childrenOf.get(folder.id) ?? []
    const ownFeeds = folderFeeds(folder.id)
    // The parent shows its own unread plus its children's. The feeds live in
    // the subfolder, so nothing is counted twice. A folded folder keeps the
    // whole count even though its descendants are not drawn.
    const ownUnread = unreadOf(ownFeeds)
    const childUnread = children.reduce((total, c) => total + unreadOf(folderFeeds(c.id)), 0)
    const folded = collapsedIds.has(folder.id)

    entries.push(folderEntry(folder, ownUnread + childUnread, undefined, ownFeeds.length > 0 || children.length > 0))
    if (folded) continue

    for (const feed of ownFeeds) entries.push(feedEntry(feed, 1))

    for (const child of children) {
      const childFeeds = folderFeeds(child.id)
      entries.push(folderEntry(child, unreadOf(childFeeds), 1, childFeeds.length > 0))
      if (collapsedIds.has(child.id)) continue
      for (const feed of childFeeds) entries.push(feedEntry(feed, 2))
    }
  }

  for (const feed of folderFeeds(NO_FOLDER)) entries.push(feedEntry(feed, 1))

  return entries
}

/**
 * Lo que la cabecera sabe de los no leídos.
 *
 * Es un tipo y no un número porque hay dos preguntas distintas colgando de él -
 * qué cifra pintar y si hay algo que marcar - y las dos salían de `> 0` sobre
 * el mismo entero, así que una búsqueda sin cifra honesta se llevaba por
 * delante el botón de marcar todo leído (#188).
 */
export type HeaderUnread =
  /** El servidor lo cuenta: la cifra es la suya. */
  | { kind: 'count'; value: number }
  /** No hay cifra que valga, pero sí se sabe si queda algo sin leer. */
  | { kind: 'unknown'; hasUnread: boolean }

/**
 * Lo que va junto al título de la lista.
 *
 * Sale de la misma entrada que resalta la barra lateral, no de un recuento
 * aparte: contar los artículos cargados daba como mucho 50 y chocaba con el
 * número del servidor que la barra lateral enseña al lado para lo mismo (#138).
 *
 * Las búsquedas eran la excepción: el servidor no cuenta una consulta, y
 * mientras se pedían 100 de una vez contar lo cargado era exacto. Desde que la
 * búsqueda pagina (#176) ya no lo es, y el número subía al desplazarse - 12,
 * 25, 37 - sin que la colección cambiara. Así que una búsqueda no da cifra:
 * dice solo si queda algo sin leer, que es lo único que de verdad se sabe.
 */
export function headerUnread(
  entry: NavEntry | undefined,
  loaded: Array<{ unread?: boolean }>
): HeaderUnread {
  if (!entry) return { kind: 'count', value: 0 }
  switch (entry.kind) {
    case 'search':
      return { kind: 'unknown', hasUnread: loaded.some((item) => item.unread) }
    case 'all':
    case 'starred':
    case 'podcasts':
    case 'feed':
    case 'folder':
      return { kind: 'count', value: entry.unread }
    default: {
      // Una clase de entrada nueva es un error de compilación aquí, no un
      // recuento que sale a cero sin que nadie se entere.
      const unhandled: never = entry.kind
      throw new Error(`unknown nav entry kind: ${String(unhandled)}`)
    }
  }
}

/**
 * Si hay algo que marcar como leído.
 *
 * Vive aquí y no en la plantilla para que el botón y la cifra no vuelvan a
 * depender de la misma comparación: la cifra puede no existir y el botón seguir
 * haciendo falta.
 */
export function hasUnread(unread: HeaderUnread): boolean {
  return unread.kind === 'count' ? unread.value > 0 : unread.hasUnread
}
