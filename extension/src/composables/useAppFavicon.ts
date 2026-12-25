import { onMounted, onUnmounted } from 'vue'

// The reader puts its own icon in the tab while it is open and gives the host
// back the one it had on the way out. Both halves have to be right: getting the
// URL wrong leaves a broken icon, and forgetting to undo it leaves ours behind
// in somebody else's tab.

export const ICON_SELECTOR = "link[rel~='icon']"
export const FAVICON_FILE = 'news-favicon.svg'

/**
 * Where the icon sits relative to the bundle asking for it.
 *
 * Resolved against the module URL rather than assembled from path segments.
 * The build puts the entry in `<app>/js/` and the icon in `<app>/`, so one
 * level up is the answer whether the host serves `/assets/apps/<id>/` or
 * `/assets/<id>/`. The previous version read the path apart looking for the
 * app id and kept the wrong segment, asking for a file that 404s (#120).
 */
export function faviconURL(moduleUrl: string = import.meta.url): string {
  try {
    return new URL(`../${FAVICON_FILE}`, moduleUrl).href
  } catch {
    // Only reachable if the module URL is not a URL at all, which no browser
    // does. An absolute path is still better than leaving the tab broken.
    return `/assets/apps/news/${FAVICON_FILE}`
  }
}

/** What the swap has to undo, so undoing it cannot be guessed wrong. */
export type FaviconState =
  | { kind: 'untouched' }
  /** The host had an icon; its href was replaced and has to go back. */
  | { kind: 'replaced'; link: HTMLLinkElement; href: string }
  /** The host had none; the element is ours and has to be removed. */
  | { kind: 'created'; link: HTMLLinkElement }

export function applyFavicon(doc: Document, href: string): FaviconState {
  const existing = doc.querySelector<HTMLLinkElement>(ICON_SELECTOR)
  if (existing) {
    const previous = existing.href
    existing.href = href
    return { kind: 'replaced', link: existing, href: previous }
  }

  const link = doc.createElement('link')
  link.rel = 'icon'
  link.href = href
  doc.head.appendChild(link)
  return { kind: 'created', link }
}

export function restoreFavicon(state: FaviconState): FaviconState {
  if (state.kind === 'replaced') state.link.href = state.href
  // Removed rather than reverted: there was nothing to revert to, and leaving
  // it is how the host ends up wearing our icon.
  if (state.kind === 'created') state.link.remove()
  return { kind: 'untouched' }
}

/** Swaps the icon for as long as the view is mounted. */
export function useAppFavicon(doc: Document = document) {
  let state: FaviconState = { kind: 'untouched' }

  onMounted(() => {
    state = applyFavicon(doc, faviconURL())
  })

  onUnmounted(() => {
    state = restoreFavicon(state)
  })

  return { current: () => state }
}
