import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { describe, expect, it, vi } from 'vitest'

import {
  ESCAPE_ORDER,
  G_SEQUENCE_MS,
  dialogsOpen,
  type Dialog,
  type GoTarget,
  type KeyPress,
  type ShortcutContext,
  resolveShortcut,
  topmostDialog,
  useKeyboardShortcuts
} from './useKeyboardShortcuts'

const ALL_GO_TARGETS: readonly GoTarget[] = ['all', 'starred', 'podcasts']

/**
 * The open map is total, so a test that cares about one dialog still has to
 * say the rest are shut. That is the point: a dialog added to ESCAPE_ORDER and
 * not reported by the view is a compile error (#149).
 */
function opened(...dialogs: Dialog[]): Record<Dialog, boolean> {
  const open = {} as Record<Dialog, boolean>
  for (const dialog of ESCAPE_ORDER) open[dialog] = dialogs.includes(dialog)
  return open
}

function context(over: Partial<ShortcutContext> = {}): ShortcutContext {
  return {
    open: opened(),
    hasDetail: false,
    itemCount: 10,
    searchRunning: false,
    hasUnread: true,
    goTargets: ALL_GO_TARGETS,
    gPressedAt: 0,
    now: 1_000_000,
    ...over
  }
}

function press(key: string, e: Partial<KeyPress> = {}, ctx: Partial<ShortcutContext> = {}) {
  return resolveShortcut({ key, ...e }, context(ctx))
}

describe('topmostDialog', () => {
  it('picks the frontmost one, not the first that happens to be set', () => {
    expect(topmostDialog({ settings: true, shortcuts: true })).toBe('shortcuts')
    expect(topmostDialog({ move: true, filter: true })).toBe('filter')
    expect(topmostDialog({ menu: true })).toBe('menu')
    expect(topmostDialog({})).toBeNull()
    expect(topmostDialog({ settings: false })).toBeNull()
  })

  it('can close every dialog it knows about', () => {
    for (const dialog of ESCAPE_ORDER) {
      expect(topmostDialog({ [dialog]: true })).toBe(dialog)
    }
  })
})

describe('dialogsOpen', () => {
  function registry(...openOnes: Dialog[]) {
    const reg = {} as Record<Dialog, { isOpen: () => boolean }>
    for (const dialog of ESCAPE_ORDER) reg[dialog] = { isOpen: () => openOnes.includes(dialog) }
    return reg
  }

  it('reads every dialog in the order, not only the ones that are open', () => {
    const open = dialogsOpen(registry('filter'))
    expect(Object.keys(open).sort()).toEqual([...ESCAPE_ORDER].sort())
    expect(open.filter).toBe(true)
    expect(open.rules).toBe(false)
  })

  it('asks the registry rather than trusting a cached value', () => {
    // The view's flags change on every click, so this is read per keypress.
    let shown = false
    const reg = registry()
    reg.settings = { isOpen: () => shown }
    expect(dialogsOpen(reg).settings).toBe(false)
    shown = true
    expect(dialogsOpen(reg).settings).toBe(true)
  })

  it('covers the three dialogs that used to be missing', () => {
    // #149: rules, autoRead and scraper were in neither ESCAPE_ORDER nor the
    // view's open object, so for the shortcuts they did not exist.
    for (const dialog of ['rules', 'autoRead', 'scraper'] as const) {
      expect(ESCAPE_ORDER).toContain(dialog)
      expect(dialogsOpen(registry(dialog))[dialog]).toBe(true)
      expect(topmostDialog(opened(dialog))).toBe(dialog)
    }
  })
})

describe('a dialog swallows the shortcuts behind it', () => {
  const BEHIND = ['j', 'k', 'n', 'p', 'o', 'enter', 'm', 'f', 'v', 'a', 'r', '/', 'g'] as const

  it('fires nothing from the screen behind while a dialog is open', () => {
    // #149: nine of the eleven dialogs focus nothing when they open, so the
    // focus sits on body and every one of these was live. `a` is the
    // account-wide mark-read call from #134, with no confirmation.
    for (const key of BEHIND) {
      const result = press(key, { targetTag: 'DIV' }, { open: opened('retention'), hasDetail: true })
      expect(result.action, `key ${key}`).toEqual({ kind: 'none' })
    }
  })

  it('fires them again once nothing is open', () => {
    expect(press('a', { targetTag: 'DIV' }, { open: opened() }).action).toEqual({ kind: 'markAllRead' })
    expect(press('r', { targetTag: 'DIV' }, { open: opened() }).action).toEqual({ kind: 'refresh' })
  })

  it('forgets a pending g sequence instead of completing it behind the dialog', () => {
    const result = resolveShortcut(
      { key: 'u', targetTag: 'DIV' },
      context({ open: opened('settings'), gPressedAt: 999_000, now: 999_500 })
    )
    expect(result.action).toEqual({ kind: 'none' })
    expect(result.gPressedAt).toBe(0)
  })

  it('still lets the help close with the same key that opened it', () => {
    expect(press('?', { targetTag: 'DIV' }, { open: opened('shortcuts') }).action).toEqual({
      kind: 'toggleShortcuts'
    })
  })

  it('does not open the help on top of another dialog', () => {
    for (const dialog of ESCAPE_ORDER.filter((d) => d !== 'shortcuts')) {
      expect(press('?', { targetTag: 'DIV' }, { open: opened(dialog) }).action).toEqual({
        kind: 'none'
      })
    }
  })

  it('closes the help with ? even when something else is open underneath', () => {
    // shortcuts is first in ESCAPE_ORDER, so it is the frontmost whenever it
    // is open, and ? agrees with what Escape would close. My first version of
    // this test assumed the menu was in front and asserted the opposite.
    expect(press('?', { targetTag: 'DIV' }, { open: opened('shortcuts', 'menu') }).action).toEqual({
      kind: 'toggleShortcuts'
    })
    expect(topmostDialog(opened('shortcuts', 'menu'))).toBe('shortcuts')
  })

  it('leaves Escape working, which is the way out', () => {
    for (const dialog of ESCAPE_ORDER) {
      expect(press('Escape', { targetTag: 'DIV' }, { open: opened(dialog) }).action).toEqual({
        kind: 'close',
        dialog
      })
    }
  })
})

describe('Escape', () => {
  it('closes the frontmost dialog and nothing else', () => {
    expect(press('Escape', {}, { open: opened('settings', 'move') }).action).toEqual({
      kind: 'close',
      dialog: 'settings'
    })
  })

  it('does nothing when there is no dialog to close and no search running', () => {
    expect(press('Escape').action).toEqual({ kind: 'none' })
  })

  it('clears a running search when no dialog is in front', () => {
    // The box used to be type="search", so Chromium cleared it on Escape by
    // itself - which changed the text through v-model without reloading, and
    // left the results of a search the header no longer named (#190). The key
    // is ours now, so it goes through clearSearch() and reloads.
    expect(press('Escape', {}, { searchRunning: true }).action).toEqual({ kind: 'clearSearch' })
  })

  it('clears the search while typing, which is where you are when you press it', () => {
    expect(press('Escape', { targetTag: 'INPUT' }, { searchRunning: true }).action).toEqual({
      kind: 'clearSearch'
    })
  })

  it('closes the dialog instead, and does not also clear the search behind it', () => {
    // Escape doing two things at once on two different layers is what #149
    // ruled out: the dialog is in front, so the dialog is what it closes.
    for (const dialog of ESCAPE_ORDER) {
      expect(press('Escape', {}, { open: opened(dialog), searchRunning: true }).action).toEqual({
        kind: 'close',
        dialog
      })
    }
  })

  it('still works while typing, which is how a dialog with a field is closed', () => {
    const r = press('Escape', { targetTag: 'INPUT' }, { open: opened('addFeed') })
    expect(r.action).toEqual({ kind: 'close', dialog: 'addFeed' })
  })

  it('forgets a pending g', () => {
    const r = press('Escape', {}, { gPressedAt: 999_999 })
    expect(r.gPressedAt).toBe(0)
  })
})

describe('keys that must not fire', () => {
  it.each(['INPUT', 'TEXTAREA', 'SELECT'])('stays out of the way inside %s', (targetTag) => {
    for (const key of ['j', 'k', 'a', 'r', '/', '?', 'm', 'f', 'v', 'g']) {
      expect(press(key, { targetTag }).action).toEqual({ kind: 'none' })
    }
  })

  it('stays out of the way in a contenteditable', () => {
    expect(press('j', { isContentEditable: true }).action).toEqual({ kind: 'none' })
  })

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('leaves %s combinations alone', (mod) => {
    // Ctrl+R has to keep reloading the page, not refresh the feeds.
    expect(press('r', { [mod]: true }).action).toEqual({ kind: 'none' })
    expect(press('a', { [mod]: true }).action).toEqual({ kind: 'none' })
  })

  it('does not lose a pending g to a key it ignores', () => {
    // The g is still pending afterwards, so g, Ctrl+something, u still jumps.
    expect(press('x', { ctrlKey: true }, { gPressedAt: 500 }).gPressedAt).toBe(500)
    expect(press('x', { targetTag: 'INPUT' }, { gPressedAt: 500 }).gPressedAt).toBe(500)
  })
})

describe('moving through the list', () => {
  it.each([
    ['j', 1],
    ['n', 1],
    ['ArrowDown', 1],
    ['k', -1],
    ['p', -1],
    ['ArrowUp', -1]
  ] as const)('%s moves %i and swallows the key', (key, delta) => {
    const r = press(key)
    expect(r.action).toEqual({ kind: 'navigate', delta })
    expect(r.preventDefault).toBe(true)
  })

  it('moves even with an empty list, because the view decides that', () => {
    // Kept deliberately: navList already returns early with no items, and
    // duplicating that rule here would be a second place to get it wrong.
    expect(press('j', {}, { itemCount: 0 }).action).toEqual({ kind: 'navigate', delta: 1 })
  })

  it('takes uppercase too', () => {
    expect(press('J').action).toEqual({ kind: 'navigate', delta: 1 })
    expect(press('K').action).toEqual({ kind: 'navigate', delta: -1 })
  })
})

describe('o and Enter step into the list', () => {
  it('only when no article is open and there is something to open', () => {
    expect(press('o').action).toEqual({ kind: 'navigate', delta: 1 })
    expect(press('o', {}, { hasDetail: true }).action).toEqual({ kind: 'none' })
    expect(press('o', {}, { itemCount: 0 }).action).toEqual({ kind: 'none' })
  })

  it('but Enter keeps away from buttons and links', () => {
    // Enter there would fire the control's own click as well.
    expect(press('Enter').action).toEqual({ kind: 'navigate', delta: 1 })
    expect(press('Enter', { targetTag: 'BUTTON' }).action).toEqual({ kind: 'none' })
    expect(press('Enter', { targetTag: 'A' }).action).toEqual({ kind: 'none' })
  })

  it('does not swallow the key when it declines to act', () => {
    // Otherwise Enter on a link would do nothing at all.
    expect(press('Enter', { targetTag: 'BUTTON' }).preventDefault).toBe(false)
    expect(press('o', {}, { hasDetail: true }).preventDefault).toBe(false)
  })
})

describe('keys that need an open article', () => {
  it.each([
    ['m', 'toggleUnread'],
    ['f', 'toggleStarred'],
    ['v', 'openOriginal']
  ] as const)('%s does nothing without one', (key, kind) => {
    expect(press(key, {}, { hasDetail: true }).action).toEqual({ kind })
    expect(press(key).action).toEqual({ kind: 'none' })
  })

  it('swallows only v, which would otherwise be typed somewhere', () => {
    expect(press('v', {}, { hasDetail: true }).preventDefault).toBe(true)
    expect(press('m', {}, { hasDetail: true }).preventDefault).toBe(false)
    expect(press('f', {}, { hasDetail: true }).preventDefault).toBe(false)
  })
})

describe('the rest of the table', () => {
  it('marks everything read only when something is unread', () => {
    expect(press('a').action).toEqual({ kind: 'markAllRead' })
    expect(press('a', {}, { hasUnread: false }).action).toEqual({ kind: 'none' })
  })

  it('offers to mark read when there is no count to compare, as in a search', () => {
    // The key used to ask `unreadCount > 0`. A search has no honest count
    // (#188), so asking for one here turned the key off on the one view where
    // marking read was just fixed (#178).
    expect(press('a', {}, { hasUnread: true, itemCount: 0 }).action).toEqual({
      kind: 'markAllRead'
    })
  })

  it('refreshes, searches and shows the cheat sheet', () => {
    expect(press('r').action).toEqual({ kind: 'refresh' })
    expect(press('/').action).toEqual({ kind: 'focusSearch' })
    expect(press('/').preventDefault).toBe(true)
    expect(press('?').action).toEqual({ kind: 'toggleShortcuts' })
  })

  it('ignores a key that means nothing', () => {
    for (const key of ['q', 'z', '1', 'F5', 'Tab', 'Shift']) {
      expect(press(key).action).toEqual({ kind: 'none' })
      expect(press(key).preventDefault).toBe(false)
    }
  })
})

describe('the g sequence', () => {
  const now = 1_000_000

  it('remembers g without doing anything', () => {
    const r = press('g')
    expect(r.action).toEqual({ kind: 'none' })
    expect(r.gPressedAt).toBe(now)
  })

  it.each([
    ['u', 'all'],
    ['b', 'starred'],
    ['p', 'podcasts']
  ] as const)('g then %s jumps to %s', (key, target) => {
    const r = press(key, {}, { gPressedAt: now - 100 })
    expect(r.action).toEqual({ kind: 'go', target })
    expect(r.preventDefault).toBe(true)
    expect(r.gPressedAt).toBe(0)
  })

  it('gives the second key one and a half seconds, no more', () => {
    // Spelled out rather than derived from G_SEQUENCE_MS: a test that measures
    // the window against the very constant it is checking passes whatever that
    // constant says, which is no test at all.
    expect(G_SEQUENCE_MS).toBe(1500)
  })

  it('expires, and then the second key means what it normally means', () => {
    // p on its own moves up the list, so a stale g must not turn it into a jump.
    const stale = press('p', {}, { gPressedAt: now - 1500 })
    expect(stale.action).toEqual({ kind: 'navigate', delta: -1 })

    const late = press('p', {}, { gPressedAt: now - 5000 })
    expect(late.action).toEqual({ kind: 'navigate', delta: -1 })

    const fresh = press('p', {}, { gPressedAt: now - 1499 })
    expect(fresh.action).toEqual({ kind: 'go', target: 'podcasts' })
  })

  it('falls through when the second key is not a jump at all', () => {
    // g then j still moves down, rather than being swallowed by the sequence.
    const r = press('j', {}, { gPressedAt: now - 100 })
    expect(r.action).toEqual({ kind: 'navigate', delta: 1 })
    expect(r.gPressedAt).toBe(0)
  })

  it('does not jump to an entry the sidebar is not offering', () => {
    // Podcasts only appears when there are podcast feeds; without it, p keeps
    // moving up the list instead of jumping nowhere.
    const r = press('p', {}, { gPressedAt: now - 100, goTargets: ['all', 'starred'] })
    expect(r.action).toEqual({ kind: 'navigate', delta: -1 })
  })

  it('does not chain: g g u is not a jump', () => {
    const first = press('g')
    const second = resolveShortcut({ key: 'g' }, context({ gPressedAt: first.gPressedAt }))
    // The second g re-arms rather than being read as the sequence's letter.
    expect(second.action).toEqual({ kind: 'none' })
    expect(second.gPressedAt).toBe(now)
  })
})

describe('useKeyboardShortcuts on a mounted view', () => {
  // These go through a real component and real keydown events on window,
  // because the wiring is the half that a pure test of resolveShortcut cannot
  // reach: the listener, its removal, and reading the context fresh.
  const handlers = () => ({
    close: vi.fn(),
    navigate: vi.fn(),
    go: vi.fn(),
    toggleUnread: vi.fn(),
    toggleStarred: vi.fn(),
    openOriginal: vi.fn(),
    markAllRead: vi.fn(),
    refresh: vi.fn(),
    focusSearch: vi.fn(),
    clearSearch: vi.fn(),
    toggleShortcuts: vi.fn()
  })

  function mountWith(
    ctx: () => Omit<ShortcutContext, 'gPressedAt' | 'now'>,
    h: ReturnType<typeof handlers>
  ) {
    return mount(
      defineComponent({
        setup(): () => null {
          useKeyboardShortcuts(ctx, h)
          return () => null
        }
      })
    )
  }

  const baseContext = (over: Partial<ShortcutContext> = {}) => ({
    open: opened(),
    hasDetail: false,
    itemCount: 10,
    searchRunning: false,
    hasUnread: true,
    goTargets: ALL_GO_TARGETS,
    ...over
  })

  function type(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init })
    window.dispatchEvent(event)
    return event
  }

  it('acts on a real keypress and calls only the matching handler', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext(), h)

    type('j')
    expect(h.navigate).toHaveBeenCalledWith({ kind: 'navigate', delta: 1 })
    expect(h.refresh).not.toHaveBeenCalled()

    type('r')
    expect(h.refresh).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('prevents the default only where it said it would', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext(), h)

    expect(type('j').defaultPrevented).toBe(true)
    expect(type('r').defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('stops listening once the view is gone', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext(), h)

    type('j')
    expect(h.navigate).toHaveBeenCalledTimes(1)

    wrapper.unmount()
    type('j')
    // Still one: a second view would otherwise double every keystroke.
    expect(h.navigate).toHaveBeenCalledTimes(1)
  })

  it('reads the context again on every keypress instead of capturing it once', () => {
    const h = handlers()
    let hasDetail = false
    const wrapper = mountWith(() => baseContext({ hasDetail }), h)

    type('m')
    expect(h.toggleUnread).not.toHaveBeenCalled()

    // Opening an article must change what m does, without remounting.
    hasDetail = true
    type('m')
    expect(h.toggleUnread).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('carries the g sequence across two separate keypresses', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext(), h)

    type('g')
    expect(h.go).not.toHaveBeenCalled()

    type('u')
    expect(h.go).toHaveBeenCalledWith({ kind: 'go', target: 'all' })
    wrapper.unmount()
  })

  it('lets the g window expire in real time', () => {
    vi.useFakeTimers()
    const h = handlers()
    const wrapper = mountWith(() => baseContext(), h)

    type('g')
    vi.advanceTimersByTime(1501)
    type('u')
    // u on its own means nothing, so the jump must not arrive late.
    expect(h.go).not.toHaveBeenCalled()

    wrapper.unmount()
    vi.useRealTimers()
  })

  it('reads the event target, so a keypress in a field is left alone', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext({ open: opened('addFeed') }), h)

    const input = document.createElement('input')
    document.body.appendChild(input)

    // Typing j in the url field of the add-feed dialog must type a j.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
    expect(h.navigate).not.toHaveBeenCalled()

    // Escape is the exception, and it is the only way out of that dialog
    // from the keyboard.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(h.close).toHaveBeenCalledWith({ kind: 'close', dialog: 'addFeed' })

    input.remove()
    wrapper.unmount()
  })

  it('closes the frontmost dialog from a real Escape', () => {
    const h = handlers()
    const wrapper = mountWith(() => baseContext({ open: opened('settings', 'move') }), h)

    type('Escape')
    expect(h.close).toHaveBeenCalledWith({ kind: 'close', dialog: 'settings' })
    wrapper.unmount()
  })

  it('exposes the handler it installed, for a view that needs it directly', () => {
    const h = handlers()
    let api: ReturnType<typeof useKeyboardShortcuts> | null = null
    const wrapper = mount(
      defineComponent({
        setup(): () => null {
          api = useKeyboardShortcuts(() => baseContext(), h)
          return () => null
        }
      })
    )
    expect(typeof api!.onKeydown).toBe('function')
    wrapper.unmount()
  })
})
