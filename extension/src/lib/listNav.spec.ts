import { describe, expect, it } from 'vitest'

import type { ListNavState } from './listNav'
import { listNavStep, navigateList } from './listNav'

/** Una página llena con nada detrás, que es el caso corriente. */
function state(over: Partial<ListNavState> = {}): ListNavState {
  return { index: 10, count: 50, moreAvailable: false, appending: false, ...over }
}

describe('walking the loaded list', () => {
  it('moves one forward and one back', () => {
    expect(listNavStep(state({ index: 10 }), 1)).toEqual({ kind: 'open', index: 11 })
    expect(listNavStep(state({ index: 10 }), -1)).toEqual({ kind: 'open', index: 9 })
  })

  it('enters from the top going down and from the bottom going up', () => {
    expect(listNavStep(state({ index: -1 }), 1)).toEqual({ kind: 'open', index: 0 })
    expect(listNavStep(state({ index: -1 }), -1)).toEqual({ kind: 'open', index: 49 })
  })

  it('does nothing with an empty list', () => {
    expect(listNavStep(state({ count: 0, index: -1 }), 1)).toEqual({ kind: 'none' })
    expect(listNavStep(state({ count: 0, index: -1 }), -1)).toEqual({ kind: 'none' })
  })

  it('reaches both ends', () => {
    expect(listNavStep(state({ index: 1 }), -1)).toEqual({ kind: 'open', index: 0 })
    expect(listNavStep(state({ index: 48 }), 1)).toEqual({ kind: 'open', index: 49 })
  })
})

describe('standing still', () => {
  it('does not reopen the first article when going up from it', () => {
    // Opening clears the full body, so a key that should do nothing collapsed
    // the text the user had expanded (#182).
    expect(listNavStep(state({ index: 0 }), -1)).toEqual({ kind: 'none' })
  })

  it('does not reopen the last one when there is nothing more', () => {
    expect(listNavStep(state({ index: 49, moreAvailable: false }), 1)).toEqual({ kind: 'none' })
  })

  it('does not reopen the only article in the list', () => {
    const single = state({ count: 1, index: 0 })
    expect(listNavStep(single, 1)).toEqual({ kind: 'none' })
    expect(listNavStep(single, -1)).toEqual({ kind: 'none' })
  })

  it('treats a step of zero as not moving', () => {
    expect(listNavStep(state({ index: 10 }), 0)).toEqual({ kind: 'none' })
  })
})

describe('reaching the end of what is loaded', () => {
  it('asks for the next page instead of stopping', () => {
    // The keyboard used to stop at the last loaded article in silence, while
    // the mouse had a `Load more` row (#182).
    expect(listNavStep(state({ index: 49, moreAvailable: true }), 1)).toEqual({ kind: 'loadMore' })
  })

  it('does not ask twice while a page is on its way', () => {
    expect(listNavStep(state({ index: 49, moreAvailable: true, appending: true }), 1)).toEqual({
      kind: 'none'
    })
  })

  it('does not ask when going up, however little is loaded', () => {
    expect(listNavStep(state({ index: 0, moreAvailable: true }), -1)).toEqual({ kind: 'none' })
  })

  it('moves rather than loads while there is still list left', () => {
    expect(listNavStep(state({ index: 48, moreAvailable: true }), 1)).toEqual({
      kind: 'open',
      index: 49
    })
  })
})

describe('navigating a step for real', () => {
  /** The view's side of it: a list that grows when asked. */
  function view(initial: Partial<ListNavState> = {}) {
    const current = state(initial)
    const opened: number[] = []
    let loads = 0
    return {
      opened,
      get loads() {
        return loads
      },
      read: () => ({ ...current }),
      ops: {
        open: (index: number) => {
          opened.push(index)
          current.index = index
          return Promise.resolve()
        },
        loadMore: () => {
          loads += 1
          current.count += 50
          current.moreAvailable = false
          return Promise.resolve()
        }
      },
      /**
       * A server that keeps saying there is more and never delivers. Not
       * hypothetical: until #176 the search reported the opposite of the truth
       * about whether more existed, so the flag is not to be trusted.
       *
       * It counts its own calls and throws rather than letting a retry loop
       * hang the suite with no output.
       */
      lyingOps: {
        open: (index: number) => {
          opened.push(index)
          current.index = index
          return Promise.resolve()
        },
        loadMore: () => {
          loads += 1
          if (loads > 5) throw new Error(`loadMore called ${loads} times from one keypress`)
          return Promise.resolve()
        }
      },
      /** Pages that come back empty: the count does not move. */
      emptyOps: {
        open: (index: number) => {
          opened.push(index)
          current.index = index
          return Promise.resolve()
        },
        loadMore: () => {
          loads += 1
          current.moreAvailable = false
          return Promise.resolve()
        }
      }
    }
  }

  it('opens without loading anything when the article is already there', async () => {
    const v = view({ index: 10 })
    await navigateList(v.read, 1, v.ops)
    expect(v.opened).toEqual([11])
    expect(v.loads).toBe(0)
  })

  it('loads the next page and lands on the article it brought', async () => {
    const v = view({ index: 49, count: 50, moreAvailable: true })
    await navigateList(v.read, 1, v.ops)
    expect(v.loads).toBe(1)
    expect(v.opened).toEqual([50])
  })

  it('decides where to land with the list as it is after the load', async () => {
    // Reading the state once at the start would decide the landing with the
    // article count from before the page arrived, which is the index that did
    // not exist yet.
    const v = view({ index: 49, count: 50, moreAvailable: true })
    await navigateList(v.read, 1, v.ops)
    expect(v.opened).toEqual([50])
    expect(v.read().count).toBe(100)
  })

  it('opens nothing when the page it asked for comes back empty', async () => {
    const v = view({ index: 49, count: 50, moreAvailable: true })
    await navigateList(v.read, 1, v.emptyOps)
    expect(v.loads).toBe(1)
    expect(v.opened).toEqual([])
  })

  it('does not chain page after page from one keypress', async () => {
    const v = view({ index: 49, count: 50, moreAvailable: true })
    await navigateList(v.read, 1, v.emptyOps)
    expect(v.loads).toBe(1)
  })

  it('asks once even when the server keeps claiming there is more', async () => {
    // One keypress is one page. A server insisting there is more while sending
    // nothing - which is what the search did until #176 - must not turn a key
    // into a request loop.
    const v = view({ index: 49, count: 50, moreAvailable: true })
    await navigateList(v.read, 1, v.lyingOps)
    expect(v.loads).toBe(1)
    expect(v.opened).toEqual([])
  })

  it('opens nothing at all when there is nowhere to go', async () => {
    const v = view({ index: 0, count: 1 })
    await navigateList(v.read, -1, v.ops)
    expect(v.opened).toEqual([])
    expect(v.loads).toBe(0)
  })

  it('walks the whole archive one key at a time', async () => {
    const v = view({ index: -1, count: 3, moreAvailable: false })
    for (let i = 0; i < 5; i += 1) await navigateList(v.read, 1, v.ops)
    // Three articles, five presses: it stops at the last instead of reopening
    // it twice more.
    expect(v.opened).toEqual([0, 1, 2])
  })
})
