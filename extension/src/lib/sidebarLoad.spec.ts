import { describe, expect, it } from 'vitest'

import type { Feed, Folder, SavedSearch } from '../api'

import type { SidebarApi } from './sidebarLoad'
import { createSidebarLoad } from './sidebarLoad'

function feed(id: number, unreadCount: number): Feed {
  return { id, unreadCount } as Feed
}

/**
 * Un servidor cuyas respuestas resuelvo yo, para decidir el orden de llegada.
 * Cada llamada a `feeds()` fotografía el estado del momento, como haría el
 * servidor de verdad.
 */
function server() {
  let unread = 7
  let starred = 3
  let fail = false
  const pending: Array<() => void> = []
  const api: SidebarApi = {
    feeds: () =>
      new Promise((resolve, reject) => {
        // El estado Y el fallo se fotografían al PEDIR, no al contestar: el
        // servidor decide cuando recibe la petición, no cuando la entrega.
        const snapshot = { feeds: [feed(1, unread)], starredCount: starred }
        const broken = fail
        pending.push(() => (broken ? reject(new Error('HTTP 503')) : resolve(snapshot)))
      }),
    folders: () =>
      new Promise((resolve) => {
        const snapshot = { folders: [{ id: 9 } as Folder] }
        pending.push(() => resolve(snapshot))
      }),
    searches: () =>
      new Promise((resolve) => {
        const snapshot = { searches: [{ id: 4 } as SavedSearch] }
        pending.push(() => resolve(snapshot))
      })
  }
  return {
    api,
    set state(v: { unread?: number; starred?: number }) {
      unread = v.unread ?? unread
      starred = v.starred ?? starred
    },
    breaks: (v: boolean) => (fail = v),
    /** Resuelve todo lo pendiente, en el orden en que se pidió. */
    flushAll: async () => {
      const calls = pending.splice(0)
      calls.forEach((c) => c())
      await Promise.resolve()
      await Promise.resolve()
    },
    /** Resuelve solo lo que haya pedido una de las cargas. */
    flushSome: async (count: number) => {
      const calls = pending.splice(0, count)
      calls.forEach((c) => c())
      await Promise.resolve()
      await Promise.resolve()
    },
    rest: () => pending.length
  }
}

describe('a single load', () => {
  it('brings everything the sidebar paints', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    const promise = load.all()
    await s.flushAll()
    expect(await promise).toEqual({
      feeds: [feed(1, 7)],
      starredCount: 3,
      folders: [{ id: 9 }],
      searches: [{ id: 4 }]
    })
  })

  it('brings the counters only, which is all a read changes', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    const promise = load.counts()
    await s.flushAll()
    expect(await promise).toEqual({ feeds: [feed(1, 7)], starredCount: 3 })
  })

  it('asks for the folders and the searches only on the full load', () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    void load.counts()
    expect(s.rest()).toBe(1)
  })

  it('always wins when nothing else was asked for', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    const promise = load.counts()
    await s.flushAll()
    expect(await promise).not.toBeNull()
  })
})

describe('two counter refreshes racing', () => {
  it('ignores the earlier one when it lands last', async () => {
    // Reading with j fires one /feeds per article, without awaiting, so this
    // is the normal case: the badge used to settle on the state from an
    // article ago (#172).
    const s = server()
    const load = createSidebarLoad(s.api)
    s.state = { unread: 6 }
    const first = load.counts()
    s.state = { unread: 5 }
    const second = load.counts()

    await s.flushSome(2)
    expect(await second).toEqual({ feeds: [feed(1, 5)], starredCount: 3 })
    expect(await first).toBeNull()
  })

  it('applies the later one even when the earlier answered first', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    s.state = { unread: 6 }
    const first = load.counts()
    s.state = { unread: 5 }
    const second = load.counts()
    await s.flushAll()
    expect(await first).toBeNull()
    expect(await second).toEqual({ feeds: [feed(1, 5)], starredCount: 3 })
  })
})

describe('a refresh racing a full reload', () => {
  it('does not resurrect the counter after mark all read', async () => {
    // The worst one: open an article (refresh in flight), press "mark all
    // read" (full reload), and the badge went to 0 and climbed back up on its
    // own when the older refresh landed. A token inside refreshCounts alone
    // would not catch this, because the two racers are different functions.
    const s = server()
    const load = createSidebarLoad(s.api)
    s.state = { unread: 4 }
    const refresh = load.counts()
    s.state = { unread: 0 }
    const reload = load.all()

    await s.flushAll()
    expect(await reload).toMatchObject({ feeds: [feed(1, 0)] })
    expect(await refresh).toBeNull()
  })

  it('ignores a full reload that a newer refresh has overtaken', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    s.state = { unread: 4 }
    const reload = load.all()
    s.state = { unread: 0 }
    const refresh = load.counts()
    await s.flushAll()
    expect(await reload).toBeNull()
    expect(await refresh).toEqual({ feeds: [feed(1, 0)], starredCount: 3 })
  })
})

describe('failures', () => {
  it('lets the error out, because the startup and the dialogs report it', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    s.breaks(true)
    const promise = load.all()
    await s.flushAll()
    await expect(promise).rejects.toThrow('HTTP 503')
  })

  it('lets the error out of a counter refresh too', async () => {
    const s = server()
    const load = createSidebarLoad(s.api)
    s.breaks(true)
    const promise = load.counts()
    await s.flushAll()
    await expect(promise).rejects.toThrow('HTTP 503')
  })

  it('invalidates what was in flight even when the newer request fails', async () => {
    // A frozen counter beats a resurrected one: once something newer has been
    // asked for, the older answer no longer describes the server.
    const s = server()
    const load = createSidebarLoad(s.api)
    s.state = { unread: 4 }
    const older = load.counts()
    s.breaks(true)
    const newer = load.counts()

    await s.flushAll()
    await expect(newer).rejects.toThrow('HTTP 503')
    expect(await older).toBeNull()
  })
})
