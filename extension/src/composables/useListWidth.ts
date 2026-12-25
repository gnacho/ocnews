import { ref } from 'vue'

// The width of the headline column, dragged from the divider on its right.
//
// The bounds used to be written out in three places inside the view - the
// loader, the drag handler and the settings reply - so a change to one of them
// could leave the others accepting a width the drag could never produce. They
// live here once.
export const LIST_WIDTH_MIN = 240
export const LIST_WIDTH_MAX = 700
export const LIST_WIDTH_DEFAULT = 380
export const LIST_WIDTH_KEY = 'ocnews:listWidth'

/**
 * Reads a width that came from outside the app, from storage or from the
 * settings endpoint, and returns null when it is not one this app could have
 * stored. A null means "keep what you have", which is why it is not clamped to
 * the nearest bound: a stored 5000 is corruption, not a very wide column.
 */
export function readListWidth(raw: string | null | undefined): number | null {
  const v = parseInt(raw ?? '', 10)
  if (!Number.isFinite(v) || v < LIST_WIDTH_MIN || v > LIST_WIDTH_MAX) return null
  return v
}

/** Holds a dragged width inside the bounds. */
export function clampListWidth(v: number): number {
  return Math.max(LIST_WIDTH_MIN, Math.min(LIST_WIDTH_MAX, v))
}

/**
 * The column width, its drag, and the two places it is persisted.
 *
 * `persist` is passed in rather than reaching for the API client, so this can
 * be exercised without the host services: the view hands it
 * `api.updateSettings`. It is best-effort by contract - a rejection is
 * swallowed, because localStorage has already taken the value by then.
 */
export function useListWidth(persist: (width: number) => Promise<unknown>) {
  const width = ref(readListWidth(readStorage()) ?? LIST_WIDTH_DEFAULT)
  const resizing = ref(false)
  let startX = 0
  let startWidth = LIST_WIDTH_DEFAULT

  function readStorage(): string | null {
    try {
      return localStorage.getItem(LIST_WIDTH_KEY)
    } catch {
      // No storage inside the iframe: the default stands.
      return null
    }
  }

  function saveLocal() {
    try {
      localStorage.setItem(LIST_WIDTH_KEY, String(width.value))
    } catch {
      /* no storage */
    }
  }

  /**
   * Takes the width the settings endpoint reports, so it survives a refresh
   * even where localStorage is unavailable. Anything out of range is ignored.
   */
  function applyRemote(raw: string | null | undefined) {
    const v = readListWidth(raw)
    if (v === null) return
    width.value = v
    saveLocal()
  }

  // No guard on `resizing` here: this listener only exists for the length of a
  // drag, and the test that moves the pointer after mouseup proves it. The
  // view carried one, and it was unreachable.
  function onMove(e: MouseEvent) {
    width.value = clampListWidth(startWidth + (e.clientX - startX))
  }

  function stop() {
    if (!resizing.value) return
    resizing.value = false
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    window.removeEventListener('mousemove', onMove)
    window.removeEventListener('mouseup', stop)
    saveLocal()
    // Deliberately not awaited: the drag is over and the value is already
    // safe locally, so the write must not hold the pointer up.
    void Promise.resolve(persist(width.value)).catch(() => {
      /* best-effort: the local copy is already saved */
    })
  }

  function start(e: MouseEvent) {
    // Only the primary button drags; a right click here used to begin a resize
    // that no mouseup would ever finish.
    if (e.button !== 0) return
    resizing.value = true
    startX = e.clientX
    startWidth = width.value
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', stop)
  }

  return { width, resizing, start, stop, applyRemote }
}
