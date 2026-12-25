import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  LIST_WIDTH_DEFAULT,
  LIST_WIDTH_KEY,
  LIST_WIDTH_MAX,
  LIST_WIDTH_MIN,
  clampListWidth,
  readListWidth,
  useListWidth
} from './useListWidth'

// Node 22 ships its own localStorage, disabled unless --localstorage-file is
// given, and it shadows the one happy-dom would provide: both
// globalThis.localStorage and window.localStorage come out undefined here even
// though Storage is defined. So the tests install a storage of their own, which
// also makes the unavailable case easy to reproduce.
function fakeStorage(onAccess?: () => void): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => {
      onAccess?.()
      return data.get(k) ?? null
    },
    setItem: (k: string, v: string) => {
      onAccess?.()
      data.set(k, v)
    },
    removeItem: (k: string): void => {
      data.delete(k)
    },
    clear: (): void => data.clear(),
    key: (i: number): string | null => [...data.keys()][i] ?? null,
    get length(): number {
      return data.size
    }
  }
}

function drag(start: (e: MouseEvent) => void, from: number, to: number, button = 0) {
  start(new MouseEvent('mousedown', { clientX: from, button }))
  window.dispatchEvent(new MouseEvent('mousemove', { clientX: to }))
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage())
  document.body.style.cursor = ''
  document.body.style.userSelect = ''
})

afterEach(() => {
  // A drag left hanging would keep its listeners on window and move the next
  // test's column.
  window.dispatchEvent(new MouseEvent('mouseup'))
  vi.unstubAllGlobals()
})

describe('readListWidth', () => {
  it('rejects anything this app could not have stored', () => {
    // Not clamped to the nearest bound on purpose: a stored 5000 is corruption,
    // not a very wide column, and the caller keeps what it already had.
    expect(readListWidth(null)).toBeNull()
    expect(readListWidth(undefined)).toBeNull()
    expect(readListWidth('')).toBeNull()
    expect(readListWidth('wide')).toBeNull()
    expect(readListWidth('5000')).toBeNull()
    expect(readListWidth('0')).toBeNull()
    expect(readListWidth(String(LIST_WIDTH_MIN - 1))).toBeNull()
    expect(readListWidth(String(LIST_WIDTH_MAX + 1))).toBeNull()
  })

  it('accepts the bounds themselves', () => {
    expect(readListWidth(String(LIST_WIDTH_MIN))).toBe(LIST_WIDTH_MIN)
    expect(readListWidth(String(LIST_WIDTH_MAX))).toBe(LIST_WIDTH_MAX)
    expect(readListWidth('420')).toBe(420)
  })
})

describe('clampListWidth', () => {
  it('holds a dragged width inside the bounds', () => {
    expect(clampListWidth(10)).toBe(LIST_WIDTH_MIN)
    expect(clampListWidth(9000)).toBe(LIST_WIDTH_MAX)
    expect(clampListWidth(420)).toBe(420)
  })
})

describe('useListWidth', () => {
  it('starts from storage, and from the default when there is none', () => {
    expect(useListWidth(vi.fn()).width.value).toBe(LIST_WIDTH_DEFAULT)

    localStorage.setItem(LIST_WIDTH_KEY, '512')
    expect(useListWidth(vi.fn()).width.value).toBe(512)

    localStorage.setItem(LIST_WIDTH_KEY, '5000')
    expect(useListWidth(vi.fn()).width.value).toBe(LIST_WIDTH_DEFAULT)
  })

  it('survives a storage that throws', () => {
    // The extension runs in an iframe, where localStorage can be unavailable.
    vi.stubGlobal(
      'localStorage',
      fakeStorage(() => {
        throw new Error('denied')
      })
    )

    const col = useListWidth(vi.fn())
    expect(col.width.value).toBe(LIST_WIDTH_DEFAULT)
    expect(() => col.applyRemote('400')).not.toThrow()
    expect(col.width.value).toBe(400)
  })

  it('works where localStorage does not exist at all', () => {
    // Which is exactly the shape of this test environment before the stub.
    vi.stubGlobal('localStorage', undefined)

    const col = useListWidth(vi.fn())
    expect(col.width.value).toBe(LIST_WIDTH_DEFAULT)
    expect(() => col.applyRemote('400')).not.toThrow()
    expect(col.width.value).toBe(400)
  })

  it('follows the pointer and stays inside the bounds', () => {
    const col = useListWidth(vi.fn())

    drag(col.start, 100, 150)
    expect(col.width.value).toBe(LIST_WIDTH_DEFAULT + 50)

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: -9000 }))
    expect(col.width.value).toBe(LIST_WIDTH_MIN)

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 9000 }))
    expect(col.width.value).toBe(LIST_WIDTH_MAX)
  })

  it('ignores a button that is not the primary one', () => {
    // A right click used to begin a resize that no mouseup would finish.
    const col = useListWidth(vi.fn())

    drag(col.start, 100, 300, 2)

    expect(col.resizing.value).toBe(false)
    expect(col.width.value).toBe(LIST_WIDTH_DEFAULT)
  })

  it('saves to both places when the drag ends, and gives the cursor back', () => {
    const persist = vi.fn().mockResolvedValue(undefined)
    const col = useListWidth(persist)

    drag(col.start, 100, 200)
    expect(col.resizing.value).toBe(true)
    expect(document.body.style.cursor).toBe('col-resize')

    window.dispatchEvent(new MouseEvent('mouseup'))

    expect(col.resizing.value).toBe(false)
    expect(document.body.style.cursor).toBe('')
    expect(document.body.style.userSelect).toBe('')
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBe(String(LIST_WIDTH_DEFAULT + 100))
    expect(persist).toHaveBeenCalledWith(LIST_WIDTH_DEFAULT + 100)
  })

  it('does not move the column once the drag is over', () => {
    const col = useListWidth(vi.fn())

    drag(col.start, 100, 200)
    window.dispatchEvent(new MouseEvent('mouseup'))
    const settled = col.width.value
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 600 }))

    expect(col.width.value).toBe(settled)
  })

  it('does nothing when stopped without a drag', () => {
    // The view calls stop() when it unmounts, whether or not the divider was
    // ever dragged. Without the guard that would save and persist a width
    // nobody chose, and clear a cursor the app did not set.
    const persist = vi.fn().mockResolvedValue(undefined)
    const col = useListWidth(persist)
    document.body.style.cursor = 'wait'

    col.stop()

    expect(persist).not.toHaveBeenCalled()
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBeNull()
    expect(document.body.style.cursor).toBe('wait')
  })

  it('does not persist twice when mouseup arrives twice', () => {
    const persist = vi.fn().mockResolvedValue(undefined)
    const col = useListWidth(persist)

    drag(col.start, 100, 200)
    window.dispatchEvent(new MouseEvent('mouseup'))
    window.dispatchEvent(new MouseEvent('mouseup'))

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not let a failed write break the drag', async () => {
    // The local copy is already saved by then, so the rejection is swallowed.
    const persist = vi.fn().mockRejectedValue(new Error('offline'))
    const col = useListWidth(persist)

    drag(col.start, 100, 200)
    expect(() => window.dispatchEvent(new MouseEvent('mouseup'))).not.toThrow()
    await Promise.resolve()

    expect(col.width.value).toBe(LIST_WIDTH_DEFAULT + 100)
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBe(String(LIST_WIDTH_DEFAULT + 100))
  })

  it('takes the width the settings endpoint reports, and ignores a bad one', () => {
    const col = useListWidth(vi.fn())

    col.applyRemote('640')
    expect(col.width.value).toBe(640)
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBe('640')

    col.applyRemote('5000')
    col.applyRemote(null)
    col.applyRemote(undefined)
    col.applyRemote('wide')
    expect(col.width.value).toBe(640)
  })
})
