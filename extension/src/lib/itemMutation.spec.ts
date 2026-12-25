import { describe, expect, it, vi } from 'vitest'

import type { ItemApi, ItemCall } from './itemMutation'
import {
  applyOptimistic,
  performItemCall,
  readOnOpenPlan,
  starPlan,
  unreadPlan
} from './itemMutation'

function fakeApi(): ItemApi & { calls: string[] } {
  const calls: string[] = []
  const record = (name: string) => (id: number) => {
    calls.push(`${name}(${id})`)
    return Promise.resolve()
  }
  return {
    calls,
    star: record('star'),
    unstar: record('unstar'),
    markRead: record('markRead'),
    markUnread: record('markUnread')
  }
}

describe('starPlan', () => {
  it('stars an article that is not starred', () => {
    expect(starPlan({ starred: false })).toEqual({
      patch: { starred: true },
      undo: { starred: false },
      call: 'star'
    })
  })

  it('unstars one that is', () => {
    expect(starPlan({ starred: true })).toEqual({
      patch: { starred: false },
      undo: { starred: true },
      call: 'unstar'
    })
  })

  it('treats a missing flag as not starred', () => {
    // The API omits `starred` on some payloads, and `!undefined` is true, so
    // the first press must star rather than unstar.
    expect(starPlan({})).toMatchObject({ patch: { starred: true }, call: 'star' })
  })
})

describe('unreadPlan', () => {
  it('marks a read article as unread', () => {
    expect(unreadPlan({ unread: false })).toEqual({
      patch: { unread: true },
      undo: { unread: false },
      call: 'markUnread'
    })
  })

  it('marks an unread one as read', () => {
    expect(unreadPlan({ unread: true })).toEqual({
      patch: { unread: false },
      undo: { unread: true },
      call: 'markRead'
    })
  })

  it('does not swap the call for the state', () => {
    // Easy to invert and hard to notice by hand: becoming unread is
    // markUnread, not markRead.
    expect(unreadPlan({ unread: false }).call).toBe('markUnread')
    expect(unreadPlan({ unread: true }).call).toBe('markRead')
  })
})

describe('readOnOpenPlan', () => {
  it('marks an unread article read', () => {
    expect(readOnOpenPlan({ unread: true })).toEqual({
      patch: { unread: false },
      undo: { unread: true },
      call: 'markRead'
    })
  })

  it('does nothing for one already read', () => {
    // Reopening should not call the server again, nor touch lastModified
    // there.
    expect(readOnOpenPlan({ unread: false })).toEqual({ patch: {}, undo: {}, call: 'none' })
  })

  it('never marks anything unread', () => {
    for (const unread of [true, false, undefined]) {
      expect(readOnOpenPlan({ unread }).call).not.toBe('markUnread')
    }
  })
})

describe('performItemCall', () => {
  it('reaches the matching method, by name', () => {
    const api = fakeApi()
    void performItemCall(api, 'star', 1)
    void performItemCall(api, 'unstar', 2)
    void performItemCall(api, 'markRead', 3)
    void performItemCall(api, 'markUnread', 4)
    expect(api.calls).toEqual(['star(1)', 'unstar(2)', 'markRead(3)', 'markUnread(4)'])
  })

  it('calls nothing at all for none', async () => {
    const api = fakeApi()
    await performItemCall(api, 'none', 7)
    expect(api.calls).toEqual([])
  })

  it('refuses a call it does not know rather than resolving quietly', () => {
    // The guard is for runtime drift, not only for the compiler: an unknown
    // call must not look like a successful no-op, because applyOptimistic
    // would then keep the optimistic state with nothing behind it.
    const api = fakeApi()
    expect(() => performItemCall(api, 'archive' as ItemCall, 1)).toThrow(/unknown item call/)
    expect(api.calls).toEqual([])
  })
})

describe('applyOptimistic', () => {
  it('paints the change before the server answers', async () => {
    const item = { id: 1, starred: false }
    let seenDuringCall: boolean | undefined
    await applyOptimistic(item, starPlan(item), () => {
      seenDuringCall = item.starred
      return Promise.resolve()
    })
    expect(seenDuringCall).toBe(true)
    expect(item.starred).toBe(true)
  })

  it('puts it back when the call fails, and hands the error over', async () => {
    // This is #135: the star stayed lit, nothing was said, and the rejected
    // promise was dropped on the floor because the caller is a @click.
    const item = { id: 1, starred: false }
    const boom = new Error('offline')
    const error = await applyOptimistic(item, starPlan(item), () => Promise.reject(boom))
    expect(item.starred).toBe(false)
    expect(error).toBe(boom)
  })

  it('returns no error when it worked', async () => {
    const item = { id: 1, starred: false }
    expect(await applyOptimistic(item, starPlan(item), () => Promise.resolve())).toBeUndefined()
  })

  it('puts back unread the same way', async () => {
    const item = { id: 1, unread: true }
    await applyOptimistic(item, unreadPlan(item), () => Promise.reject(new Error('500')))
    expect(item.unread).toBe(true)
  })

  it('restores the exact previous value, not a hardcoded one', async () => {
    // undefined is not false. Reverting to false would turn a missing flag
    // into a present one, which then renders as an explicit \"not starred\".
    const item: { starred?: boolean } = {}
    await applyOptimistic(item, starPlan(item), () => Promise.reject(new Error('x')))
    expect(item.starred).toBeUndefined()
    expect('starred' in item).toBe(true)
  })

  it('leaves the article alone when there is nothing to do', async () => {
    const item = { id: 1, unread: false }
    const perform = vi.fn(() => Promise.resolve())
    const error = await applyOptimistic(item, readOnOpenPlan(item), perform)
    expect(item).toEqual({ id: 1, unread: false })
    expect(perform).toHaveBeenCalledWith('none')
    expect(error).toBeUndefined()
  })

  it('does not swallow a failure of the none call', async () => {
    // Defensive: if 'none' ever stops being a no-op, a failure must still
    // surface rather than be assumed harmless.
    const item = { id: 1, unread: false }
    const boom = new Error('x')
    expect(await applyOptimistic(item, readOnOpenPlan(item), () => Promise.reject(boom))).toBe(boom)
  })

  it('survives a whole press, failure, press again', async () => {
    const item = { id: 1, starred: false }
    const api = fakeApi()
    await applyOptimistic(item, starPlan(item), () => Promise.reject(new Error('offline')))
    expect(item.starred).toBe(false)
    // The second press must try to star, not to unstar - which is what would
    // happen if the first one had left the flag on.
    const error = await applyOptimistic(item, starPlan(item), (c) => performItemCall(api, c, item.id))
    expect(error).toBeUndefined()
    expect(item.starred).toBe(true)
    expect(api.calls).toEqual(['star(1)'])
  })
})
