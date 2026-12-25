import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'

vi.mock('vue3-gettext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGettext: () => ({
    $gettext: (message: string) => message,
    $ngettext: (singular: string, plural: string, count: number) =>
      (count === 1 ? singular : plural).replace('%d', String(count))
  })
}))

import NoteList from './NoteList.vue'
import type { Feed, Item } from '../api'
import { failure, success, warning } from '../lib/notice'

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 1,
    guid: 'g1',
    guidHash: 'h1',
    url: 'https://example.test/1',
    title: 'Primera nota',
    author: null,
    pubDate: Math.floor(Date.now() / 1000) - 600,
    body: '<p>cuerpo de la <b>nota</b></p>',
    enclosureMime: null,
    enclosureLink: null,
    mediaThumbnail: null,
    feedId: 10,
    unread: true,
    starred: false,
    lastModified: 0,
    ...overrides
  }
}

const feeds: Feed[] = [
  {
    id: 10,
    url: 'https://example.test/rss',
    title: 'Ejemplo',
    faviconLink: 'https://example.test/favicon.ico',
    added: 0,
    folderId: null,
    unreadCount: 1,
    ordering: 0,
    link: '',
    pinned: false,
    updateErrorCount: 0,
    lastUpdateError: null,
    isPodcast: false
  }
]

const stubs = { 'oc-button': { template: '<button><slot /></button>' } }

function mountList(props: Record<string, unknown> = {}) {
  return mount(NoteList, {
    props: {
      items: [makeItem()],
      feeds,
      loading: false,
      notice: null,
      title: 'Todas',
      unread: { kind: 'count', value: 1 },
      searchActive: false,
      selectedId: null,
      moreAvailable: false,
      appending: false,
      width: 380,
      readState: 'unread' as const,
      oldestFirst: false,
      searchQuery: '',
      ...props
    },
    global: { stubs, mocks: { $gettext: (m: string) => m } }
  })
}

describe('NoteList', () => {
  it('shows the title, the unread badge and the mark-all button', () => {
    const wrapper = mountList()
    expect(wrapper.find('h1').text()).toContain('Todas')
    expect(wrapper.find('h1').text()).toContain('· 1')
    expect(wrapper.find('h1 button').exists()).toBe(true)
  })

  it('hides the unread badge and the mark-all button at zero', () => {
    const wrapper = mountList({ unread: { kind: 'count', value: 0 } })
    expect(wrapper.find('h1').text()).not.toContain('·')
    expect(wrapper.find('h1 button').exists()).toBe(false)
  })

  it('keeps the mark-all button without a badge when there is no count', () => {
    // A search cannot be counted since it paginates (#188), but there is still
    // something to mark - and both used to hang off the same `> 0`, so putting
    // the count at zero would have taken the button with it.
    const wrapper = mountList({ unread: { kind: 'unknown', hasUnread: true } })
    expect(wrapper.find('h1').text()).not.toContain('·')
    expect(wrapper.find('h1 button').exists()).toBe(true)
  })

  it('hides both when a search has nothing unread loaded', () => {
    const wrapper = mountList({ unread: { kind: 'unknown', hasUnread: false } })
    expect(wrapper.find('h1').text()).not.toContain('·')
    expect(wrapper.find('h1 button').exists()).toBe(false)
  })

  it('renders one row per article with its snippet, feed and relative time', () => {
    const wrapper = mountList()
    const rows = wrapper.findAll('[data-testid="note-row"]')
    expect(rows).toHaveLength(1)
    const text = rows[0].text()
    expect(text).toContain('Primera nota')
    expect(text).toContain('cuerpo de la nota')
    expect(text).toContain('Ejemplo')
    expect(text).toContain('10 minutes ago')
  })

  it('marks the selected row and dims the read ones', () => {
    const wrapper = mountList({ selectedId: 1, items: [makeItem({ unread: false })] })
    const row = wrapper.find('[data-testid="note-row"]')
    expect(row.attributes('style')).toContain('--news-hover-bg')
    expect(row.attributes('style')).toContain('opacity: 0.65')
  })

  it('emits select, toggleUnread and toggleStar with the article', async () => {
    const item = makeItem()
    const wrapper = mountList({ items: [item] })
    await wrapper.find('[data-testid="note-row"]').trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual([item])

    const buttons = wrapper.findAll('[data-testid="note-row"] button')
    await buttons[0].trigger('click')
    expect(wrapper.emitted('toggleUnread')?.[0]).toEqual([item])
    await buttons[1].trigger('click')
    expect(wrapper.emitted('toggleStar')?.[0]).toEqual([item])
  })

  it('shows the cluster badge only for duplicated stories', () => {
    const many = mountList({ items: [makeItem({ clusterSize: 2 })] })
    expect(many.find('[title="This story also appears in 1 other feed(s)"]').exists()).toBe(true)

    const single = mountList({ items: [makeItem({ clusterSize: 1 })] })
    expect(single.find('[title^="This story also appears"]').exists()).toBe(false)
  })

  it('renders the loading, error and empty states instead of the rows', () => {
    const loading = mountList({ loading: true, items: [] })
    expect(loading.text()).toContain('Loading…')
    expect(loading.find('[data-testid="note-row"]').exists()).toBe(false)

    const failed = mountList({ notice: failure('Sin red'), items: [] })
    expect(failed.text()).toContain('Sin red')
    expect(failed.text()).toContain('No articles')

    expect(mountList({ items: [] }).text()).toContain('No articles')
  })

  it('paints the banner in the colour of its tone', () => {
    // The banner has no icon and no heading, so the colour is the only signal
    // that something went wrong - and every message used to be red, including
    // "Share link copied" (#174).
    const colour = (notice: ReturnType<typeof failure>) =>
      mountList({ notice, items: [] }).find('[data-testid="notice"]').attributes('style') ?? ''

    expect(colour(failure('Could not load items'))).toContain('var(--news-error)')
    expect(colour(warning('Marked as read, but the list is stale'))).toContain('var(--news-warning)')
    expect(colour(success('Share link copied'))).toContain('var(--news-success)')
  })

  it('does not paint a success in the error colour', () => {
    const ok = mountList({ notice: success('Share link copied'), items: [] })
    const banner = ok.find('[data-testid="notice"]')
    expect(banner.attributes('style')).not.toContain('var(--news-error)')
    expect(banner.attributes('data-tone')).toBe('success')
    expect(banner.text()).toBe('Share link copied')
  })

  it('shows no banner at all when there is nothing to say', () => {
    expect(mountList({ notice: null, items: [] }).find('[data-testid="notice"]').exists()).toBe(
      false
    )
  })

  it('shows no banner for a notice with no text, whatever its tone', () => {
    // An object is always truthy, so a plain v-if would paint an empty bar
    // where the old empty string painted nothing.
    expect(
      mountList({ notice: success(''), items: [] }).find('[data-testid="notice"]').exists()
    ).toBe(false)
  })

  it('is a plain text box, so the browser adds no clear button of its own', () => {
    // type="search" gave Chromium and Safari their own cross, and Chromium
    // clears on Escape too - both changed the text through v-model without
    // reloading, leaving the results of a search the header no longer named
    // (#190). We already draw a labelled clear button; the native one was a
    // duplicate that happened to be broken.
    const input = mountList().find('input[aria-label="Search articles"]')
    expect(input.attributes('type')).toBe('text')
  })

  it('emits the search actions and keeps the query in sync', async () => {
    const wrapper = mountList()
    const input = wrapper.find('input[aria-label="Search articles"]')
    await input.setValue('cafe')
    expect(wrapper.emitted('update:searchQuery')?.at(-1)).toEqual(['cafe'])

    await input.trigger('keydown.enter')
    expect(wrapper.emitted('search')).toHaveLength(1)

    await wrapper.find('input[aria-label="Search articles"]').setValue('algo')
    const clear = wrapper.findAll('button').find((b) => b.attributes('title') === 'Clear search')
    await clear!.trigger('click')
    expect(wrapper.emitted('clearSearch')).toHaveLength(1)
  })

  it('offers load more only when there is more to load', async () => {
    expect(mountList().findAll('button').some((b) => b.text() === 'Load more')).toBe(false)
    const wrapper = mountList({ moreAvailable: true })
    const more = wrapper.findAll('button').find((b) => b.text() === 'Load more')!
    await more.trigger('click')
    expect(wrapper.emitted('loadMore')).toHaveLength(1)
  })

  it('refuses a second press while the page is loading, and says so', () => {
    // Both requests went out with the same offset, and mergePage concatenates
    // without deduplicating, so the whole page appeared twice with repeated
    // ids in :key (#162). The refusal has to be visible, or pressing again
    // just looks broken.
    const wrapper = mountList({ moreAvailable: true, appending: true })
    const more = wrapper.findAll('button').find((b) => b.text() === 'Loading...')!
    expect(more).toBeDefined()
    expect(more.attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('button').some((b) => b.text() === 'Load more')).toBe(false)
  })

  it('offers the button again once the page has arrived', () => {
    const wrapper = mountList({ moreAvailable: true, appending: false })
    const more = wrapper.findAll('button').find((b) => b.text() === 'Load more')!
    expect(more.attributes('disabled')).toBeUndefined()
  })

  it('exposes focusSearch for the keyboard shortcuts', () => {
    const wrapper = mount(NoteList, {
      props: {
        items: [makeItem()],
        feeds,
        loading: false,
        notice: null,
        title: 'Todas',
        unread: { kind: 'count', value: 1 },
        searchActive: false,
        selectedId: null,
        moreAvailable: false,
        appending: false,
        width: 380,
        readState: 'unread' as const,
        oldestFirst: false,
        searchQuery: ''
      },
      global: { stubs, mocks: { $gettext: (m: string) => m } },
      attachTo: document.body
    })
    const input = wrapper.find('input[aria-label="Search articles"]').element as HTMLInputElement
    ;(document.activeElement as HTMLElement | null)?.blur()
    ;(wrapper.vm as unknown as { focusSearch: () => void }).focusSearch()
    expect(document.activeElement).toBe(input)
    wrapper.unmount()
  })
})

// #107: the selector used to be a boolean - Unread / All - and "All" is not a
// read view: on an account whose feeds publish all day the unread items fill
// the whole first page, so it showed the same rows as "Unread" and looked
// broken. The third option is the one that answers "what have I read".
describe('NoteList read state selector', () => {
  it('offers the three states, in the order they narrow', () => {
    const select = mountList().findAll('select')[0]
    expect(select.findAll('option').map((o) => o.attributes('value'))).toEqual([
      'unread',
      'read',
      'all'
    ])
  })

  it('reports the chosen state to the view instead of mutating its own copy', async () => {
    const wrapper = mountList()
    const select = wrapper.findAll('select')[0]

    await select.setValue('read')
    await select.setValue('all')

    expect(wrapper.emitted('update:readState')).toEqual([['read'], ['all']])
  })

  it('shows the state it was given, so a reload does not lie about the filter', () => {
    const select = mountList({ readState: 'read' as const }).findAll('select')[0]
    expect((select.element as HTMLSelectElement).value).toBe('read')
  })
})

describe('keeping the selected row in view', () => {
  // happy-dom does not implement scrollIntoView, which is also why the
  // component calls it optionally rather than assuming it exists.
  /** Records which row was scrolled to, not only that something was. */
  function spyRows() {
    const calls: Array<{ id: string | null; options?: ScrollIntoViewOptions }> = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value(this: HTMLElement, options?: ScrollIntoViewOptions) {
        calls.push({ id: this.getAttribute('data-item-id'), options })
      }
    })
    return calls
  }

  const three = [makeItem({ id: 1 }), makeItem({ id: 2 }), makeItem({ id: 3 })]

  it('scrolls to the row when the selection moves, asking for the nearest edge', async () => {
    // #151: j/k changed the selection and the list never moved, so the
    // highlight went off screen and no row looked selected at all. 'nearest'
    // is what keeps an already visible row from jumping.
    const wrapper = mountList({ items: three, selectedId: 1 })
    await nextTick()
    const calls = spyRows()
    await wrapper.setProps({ selectedId: 3 })
    await nextTick()
    // The row matters, not just that something scrolled: querying the first
    // [data-item-id] instead of the selected one always scrolls to the top.
    expect(calls).toEqual([{ id: '3', options: { block: 'nearest' } }])
  })

  it('waits for the render, so a row from a list that just arrived is found', async () => {
    // Changing feed replaces the items and the selection at once, and without
    // the nextTick the new row is not in the DOM yet. This is the case the
    // mutation that removes it has to fail on.
    const wrapper = mountList({ items: three, selectedId: 1 })
    await nextTick()
    const calls = spyRows()
    await wrapper.setProps({ items: [makeItem({ id: 77 })], selectedId: 77 })
    await nextTick()
    expect(calls).toEqual([{ id: '77', options: { block: 'nearest' } }])
  })

  it('does nothing when the selection is cleared', async () => {
    const wrapper = mountList({ items: three, selectedId: 2 })
    await nextTick()
    const calls = spyRows()
    await wrapper.setProps({ selectedId: null })
    await nextTick()
    expect(calls).toHaveLength(0)
  })

  it('marks the selected row for assistive technology', async () => {
    const wrapper = mountList({ items: three, selectedId: 2 })
    const rows = wrapper.findAll('[data-testid="note-row"]')
    expect(rows.map((r) => r.attributes('aria-current'))).toEqual([undefined, 'true', undefined])
    await wrapper.setProps({ selectedId: 3 })
    const after = wrapper.findAll('[data-testid="note-row"]')
    expect(after.map((r) => r.attributes('aria-current'))).toEqual([undefined, undefined, 'true'])
  })
})
