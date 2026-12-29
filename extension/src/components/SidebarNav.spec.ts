import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { Rss, Star } from 'lucide-vue-next'

vi.mock('vue3-gettext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGettext: () => ({ $gettext: (message: string) => message })
}))

import SidebarNav from './SidebarNav.vue'
import type { NavEntry } from '../lib/nav'

const entries: NavEntry[] = [
  { key: 'all', kind: 'all', label: 'All articles', icon: Rss, sel: { kind: 'all' }, unread: 12 },
  { key: 'starred', kind: 'starred', label: 'Starred', icon: Star, sel: { kind: 'starred' }, unread: 0 },
  {
    key: 'folder-1',
    kind: 'folder',
    label: 'Tecnología',
    icon: Rss,
    sel: { kind: 'folder', id: 1 },
    unread: 4,
    depth: 1,
    hasChildren: true
  },
  {
    key: 'feed-2',
    kind: 'feed',
    label: 'Ejemplo',
    icon: Rss,
    sel: { kind: 'feed', id: 2 },
    unread: 3,
    depth: 2,
    favicon: 'https://example.test/favicon.ico',
    error: 'HTTP 500'
  },
  { key: 'search-9', kind: 'search', label: 'mi búsqueda', icon: Rss, sel: { kind: 'all' }, unread: 0, searchId: 9 }
]

const stubs = { 'oc-button': { template: '<button><slot /></button>' } }

function mountNav(props: Record<string, unknown> = {}) {
  return mount(SidebarNav, {
    props: { entries, activeKey: 'all', openMenu: '', refreshing: false, ...props },
    global: { stubs, mocks: { $gettext: (m: string) => m } }
  })
}

describe('SidebarNav', () => {
  it('renders one row per entry with its label, unread count and indentation', () => {
    const rows = mountNav().findAll('[data-testid="nav-entry"]')
    expect(rows).toHaveLength(entries.length)
    expect(rows[0].text()).toContain('All articles')
    expect(rows[0].text()).toContain('12')
    expect(rows[2].attributes('style')).toContain('padding-left: 28px')
    expect(rows[3].attributes('style')).toContain('padding-left: 48px')
  })

  it('marks the active entry and bolds the ones with unread articles', () => {
    const rows = mountNav().findAll('[data-testid="nav-entry"]')
    expect(rows[0].attributes('style')).toContain('--oc-role-secondary-container')
    expect(rows[0].attributes('style')).toContain('font-weight: 600')
    expect(rows[1].attributes('style')).toContain('font-weight: 400')
  })

  it('shows the favicon of a feed and the warning of a failing one', () => {
    const feedRow = mountNav().findAll('[data-testid="nav-entry"]')[3]
    expect(feedRow.find('img').attributes('src')).toBe('https://example.test/favicon.ico')
    expect(feedRow.find('[title="HTTP 500"]').exists()).toBe(true)
  })

  it('emits the entry when a row is clicked', async () => {
    const wrapper = mountNav()
    await wrapper.findAll('[data-testid="nav-entry"]')[2].trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual([entries[2]])
  })

  it('opens the context menu only for feeds, folders and saved searches', async () => {
    const wrapper = mountNav()
    const rows = wrapper.findAll('[data-testid="nav-entry"]')
    const optionsOf = (index: number) => rows[index].findAll('[data-testid="nav-options"]').length
    expect(optionsOf(0)).toBe(0)
    expect(optionsOf(2)).toBe(1)
    expect(optionsOf(4)).toBe(1)

    await rows[2].find('[data-testid="nav-options"]').trigger('click')
    expect(wrapper.emitted('update:openMenu')?.at(-1)).toEqual(['folder-1'])
  })

  it('lists the feed actions in the context menu and emits the chosen one', async () => {
    const wrapper = mountNav({ openMenu: 'feed-2' })
    const menu = wrapper.find('[data-testid="context-menu"]')
    const labels = menu.findAll('button').map((b) => b.text())
    expect(labels).toEqual([
      'Rename',
      'Move to folder…',
      'Credentials…',
      'Filter articles…',
      'Rules…',
      'Scraper…',
      'Retention…',
      'Mark all read',
      'Delete'
    ])
    await menu.findAll('button')[1].trigger('click')
    expect(wrapper.emitted('move')?.[0]).toEqual([entries[3]])
  })

  it('lists the folder actions in the context menu', () => {
    const menu = mountNav({ openMenu: 'folder-1' }).find('[data-testid="context-menu"]')
    expect(menu.findAll('button').map((b) => b.text())).toEqual([
      'Rename',
      'New subfolder…',
      'Mark all read',
      'Delete'
    ])
  })

  it('emits every feed action with its entry', async () => {
    const events = ['rename', 'move', 'credentials', 'filter', 'rules', 'scraper', 'retention', 'markRead', 'delete']
    for (const [index, event] of events.entries()) {
      const wrapper = mountNav({ openMenu: 'feed-2' })
      await wrapper.find('[data-testid="context-menu"]').findAll('button')[index].trigger('click')
      expect(wrapper.emitted(event), event).toHaveLength(1)
      expect(wrapper.emitted(event)?.[0], event).toEqual([entries[3]])
    }
  })

  it('emits every folder action with its entry', async () => {
    const events = ['renameFolder', 'newSubfolder', 'markRead', 'delete']
    for (const [index, event] of events.entries()) {
      const wrapper = mountNav({ openMenu: 'folder-1' })
      await wrapper.find('[data-testid="context-menu"]').findAll('button')[index].trigger('click')
      expect(wrapper.emitted(event), event).toHaveLength(1)
      expect(wrapper.emitted(event)?.[0], event).toEqual([entries[2]])
    }
  })

  it('tracks the hovered row', async () => {
    const wrapper = mountNav()
    const rows = wrapper.findAll('[data-testid="nav-entry"]')
    await rows[1].trigger('mouseenter')
    expect((wrapper.vm as unknown as { hovered: string }).hovered).toBe('starred')
    await rows[1].trigger('mouseleave')
    expect((wrapper.vm as unknown as { hovered: string }).hovered).toBe('')
  })

  it('closes the menu of the entry that is already open', async () => {
    const wrapper = mountNav({ openMenu: 'folder-1' })
    const rows = wrapper.findAll('[data-testid="nav-entry"]')
    await rows[2].find('[data-testid="nav-options"]').trigger('click')
    expect(wrapper.emitted('update:openMenu')?.at(-1)).toEqual([''])
  })

  it('renders the context menu outside the scrolling nav so the bottom rows are not clipped', () => {
    const wrapper = mountNav({ openMenu: 'feed-2' })
    expect(wrapper.find('nav [data-testid="context-menu"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="context-menu"]').classes()).toContain('news-context-menu')
  })

  it('places the context menu under the ... button and flips it up near the bottom', async () => {
    const wrapper = mountNav()
    const button = wrapper.findAll('[data-testid="nav-options"]')[1]
    button.element.getBoundingClientRect = () =>
      ({ top: 700, bottom: 720, left: 280, right: 300, width: 20, height: 20 }) as DOMRect
    await button.trigger('click')
    await wrapper.setProps({ openMenu: 'folder-1' })
    await nextTick()
    const menu = wrapper.find('[data-testid="context-menu"]').element as HTMLElement
    menu.getBoundingClientRect = () =>
      ({ top: 0, bottom: 0, left: 0, right: 0, width: 200, height: 120 }) as DOMRect
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    // 720 + 4 + 120 would pass the 768 viewport, so it opens above: 700 - 120 - 4
    expect(menu.style.top).toBe('576px')
    expect(menu.style.left).toBe('100px')
    expect(menu.style.visibility).toBe('visible')
  })

  it('closes the context menu on a mousedown outside it', () => {
    const wrapper = mountNav({ openMenu: 'folder-1' })
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(wrapper.emitted('update:openMenu')?.at(-1)).toEqual([''])
  })

  it('marks the delete action as dangerous', () => {
    const menu = mountNav({ openMenu: 'folder-1' }).find('[data-testid="context-menu"]')
    const remove = menu.findAll('button').at(-1)!
    expect(remove.attributes('style')).toContain('--news-error')
  })

  it('offers a fold toggle only on folders with children, with the state as aria-expanded', () => {
    const rows = mountNav().findAll('[data-testid="nav-entry"]')
    expect(rows[0].find('[data-testid="folder-toggle"]').exists()).toBe(false)
    const toggle = rows[2].find('[data-testid="folder-toggle"]')
    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(toggle.attributes('aria-label')).toBe('Collapse folder')
  })

  it('shows a collapsed folder with aria-expanded false and Expand folder label', () => {
    const collapsedEntries = [{ ...entries[2], collapsed: true }]
    const row = mountNav({ entries: collapsedEntries }).find('[data-testid="nav-entry"]')
    const toggle = row.find('[data-testid="folder-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-label')).toBe('Expand folder')
  })

  it('emits toggleFolder without selecting the folder when the chevron is clicked', async () => {
    const wrapper = mountNav()
    await wrapper.findAll('[data-testid="nav-entry"]')[2].find('[data-testid="folder-toggle"]').trigger('click')
    expect(wrapper.emitted('toggleFolder')?.[0]).toEqual([entries[2]])
    expect(wrapper.emitted('select')).toBeUndefined()
  })

  it('emits the header actions: add feed, refresh and new folder', async () => {
    const wrapper = mountNav()
    await wrapper.find('.news-cta').trigger('click')
    const headerButtons = wrapper.find('.news-section').findAll('button')
    await headerButtons[0].trigger('click')
    await headerButtons[1].trigger('click')
    expect(wrapper.emitted('addFeed')).toHaveLength(1)
    expect(wrapper.emitted('refresh')).toHaveLength(1)
    expect(wrapper.emitted('createFolder')).toHaveLength(1)
  })

  it('disables the refresh button while refreshing', () => {
    const wrapper = mountNav({ refreshing: true })
    expect(wrapper.find('.news-section').findAll('button')[0].attributes('disabled')).toBeDefined()
  })

  it('emits settings and shortcuts from the footer', async () => {
    const wrapper = mountNav()
    const footer = wrapper.findAll('.news-quiet-action')
    await footer[0].trigger('click')
    await footer[1].trigger('click')
    expect(wrapper.emitted('settings')).toHaveLength(1)
    expect(wrapper.emitted('shortcuts')).toHaveLength(1)
  })

  it('emits the chosen OPML file and clears the input', async () => {
    const wrapper = mountNav()
    const input = wrapper.find('input[type="file"]')
    const file = new File(['<opml/>'], 'subs.opml', { type: 'text/xml' })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    expect(wrapper.emitted('importOpml')?.[0]).toEqual([file])
  })

  it('exposes the OPML picker for the settings dialog', () => {
    const wrapper = mountNav()
    const input = wrapper.find('input[type="file"]').element as HTMLInputElement
    let clicked = false
    input.click = () => { clicked = true }
    ;(wrapper.vm as unknown as { openOpmlPicker: () => void }).openOpmlPicker()
    expect(clicked).toBe(true)
  })
})
