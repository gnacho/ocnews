import { mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'

import {
  FAVICON_FILE,
  ICON_SELECTOR,
  applyFavicon,
  faviconURL,
  restoreFavicon,
  useAppFavicon,
  type FaviconState
} from './useAppFavicon'

const HOST_ICON = 'https://drive.domatix.cloud/themes/opencloud/favicon.ico'

function iconLinks(): HTMLLinkElement[] {
  return [...document.head.querySelectorAll<HTMLLinkElement>(ICON_SELECTOR)]
}

afterEach(() => {
  document.head.innerHTML = ''
})

describe('faviconURL', () => {
  it('finds the icon next to the app, not next to the bundle', () => {
    // This is the live path, from the deployed config.json.
    expect(faviconURL('https://drive.domatix.cloud/assets/apps/news/js/remoteEntry-CQn3rS2S.mjs')).toBe(
      `https://drive.domatix.cloud/assets/apps/news/${FAVICON_FILE}`
    )
  })

  it('never asks for the path that 404s', () => {
    // The old derivation produced exactly this, measured against production:
    // 404 text/plain, while the path above answers 200 image/svg+xml. #120.
    expect(faviconURL('https://drive.domatix.cloud/assets/apps/news/js/remoteEntry.mjs')).not.toContain(
      `/assets/apps/${FAVICON_FILE}`
    )
  })

  it('works on a host that serves without the apps segment', () => {
    // The layout the old comment assumed. Both have to work, which is the
    // reason for resolving relatively instead of counting segments.
    expect(faviconURL('https://example.test/assets/news/js/remoteEntry.mjs')).toBe(
      `https://example.test/assets/news/${FAVICON_FILE}`
    )
  })

  it('keeps the hash out of it', () => {
    expect(faviconURL('https://example.test/assets/apps/news/js/remoteEntry-ABC123.mjs')).toBe(
      `https://example.test/assets/apps/news/${FAVICON_FILE}`
    )
  })

  it('stays on the host it was served from', () => {
    const url = faviconURL('https://other.example/assets/apps/news/js/a.mjs')
    expect(new URL(url).origin).toBe('https://other.example')
  })

  it('falls back to an absolute path when given something that is not a URL', () => {
    expect(faviconURL('not a url at all')).toBe(`/assets/apps/news/${FAVICON_FILE}`)
    expect(faviconURL('')).toBe(`/assets/apps/news/${FAVICON_FILE}`)
  })
})

describe('applyFavicon and restoreFavicon', () => {
  describe('when the host has an icon', () => {
    function withHostIcon() {
      const link = document.createElement('link')
      link.rel = 'icon'
      link.href = HOST_ICON
      document.head.appendChild(link)
      return link
    }

    it('replaces the href on the element the host already had', () => {
      const link = withHostIcon()
      const state = applyFavicon(document, '/news.svg')

      expect(state.kind).toBe('replaced')
      expect(link.href).toContain('/news.svg')
      // Replaced, not added: two icon links and the browser picks one.
      expect(iconLinks()).toHaveLength(1)
    })

    it('puts the host href back, exactly', () => {
      const link = withHostIcon()
      const state = applyFavicon(document, '/news.svg')
      restoreFavicon(state)

      expect(link.href).toBe(HOST_ICON)
      expect(iconLinks()).toHaveLength(1)
    })

    it('leaves the element in place when restoring', () => {
      const link = withHostIcon()
      restoreFavicon(applyFavicon(document, '/news.svg'))
      // Removing it would take the host's own icon with it.
      expect(document.head.contains(link)).toBe(true)
    })

    it('matches rel="shortcut icon" too, which is how older hosts write it', () => {
      const link = document.createElement('link')
      link.setAttribute('rel', 'shortcut icon')
      link.href = HOST_ICON
      document.head.appendChild(link)

      const state = applyFavicon(document, '/news.svg')
      expect(state.kind).toBe('replaced')
      restoreFavicon(state)
      expect(link.href).toBe(HOST_ICON)
    })
  })

  describe('when the host has none', () => {
    it('creates one', () => {
      const state = applyFavicon(document, '/news.svg')

      expect(state.kind).toBe('created')
      expect(iconLinks()).toHaveLength(1)
      expect(iconLinks()[0].rel).toBe('icon')
      expect(iconLinks()[0].href).toContain('/news.svg')
    })

    it('takes its own element away again', () => {
      // The bug in #120: the old restore returned early whenever there was no
      // saved href, which is precisely this case, so the news icon stayed in
      // the host's tab after leaving the app.
      const state = applyFavicon(document, '/news.svg')
      restoreFavicon(state)

      expect(iconLinks()).toHaveLength(0)
      expect(document.head.innerHTML).toBe('')
    })
  })

  it('does nothing when there was nothing to undo', () => {
    const before = document.head.innerHTML
    expect(restoreFavicon({ kind: 'untouched' })).toEqual({ kind: 'untouched' })
    expect(document.head.innerHTML).toBe(before)
  })

  it('reports itself undone, so a second restore is harmless', () => {
    const state = applyFavicon(document, '/news.svg')
    const after = restoreFavicon(state)
    expect(after).toEqual({ kind: 'untouched' })

    restoreFavicon(after)
    expect(iconLinks()).toHaveLength(0)
  })
})

describe('useAppFavicon', () => {
  function mountFavicon() {
    let api!: ReturnType<typeof useAppFavicon>
    const wrapper = mount(
      defineComponent({
        setup(): () => null {
          api = useAppFavicon(document)
          return () => null
        }
      })
    )
    return { api, wrapper }
  }

  it('does not touch the tab while the view is still setting up', () => {
    let duringSetup: FaviconState | null = null
    const wrapper = mount(
      defineComponent({
        setup(): () => null {
          const api = useAppFavicon(document)
          // Read inside setup, before onMounted has run: a component that is
          // created and thrown away without mounting must leave the tab alone.
          duringSetup = api.current()
          return () => null
        }
      })
    )

    expect(duringSetup).toEqual({ kind: 'untouched' })
    expect(iconLinks()).toHaveLength(1) // and by now it has run
    wrapper.unmount()
  })

  it('swaps on mount and undoes it on unmount, with a host icon', () => {
    const link = document.createElement('link')
    link.rel = 'icon'
    link.href = HOST_ICON
    document.head.appendChild(link)

    const { api, wrapper } = mountFavicon()
    expect(api.current().kind).toBe('replaced')
    expect(link.href).not.toBe(HOST_ICON)

    wrapper.unmount()
    expect(link.href).toBe(HOST_ICON)
    expect(api.current()).toEqual({ kind: 'untouched' })
  })

  it('swaps on mount and undoes it on unmount, with no host icon', () => {
    const { api, wrapper } = mountFavicon()
    expect(api.current().kind).toBe('created')
    expect(iconLinks()).toHaveLength(1)

    wrapper.unmount()
    expect(iconLinks()).toHaveLength(0)
  })

  it('does not pile up icons when the view is opened again', () => {
    for (let i = 0; i < 3; i += 1) {
      const { wrapper } = mountFavicon()
      expect(iconLinks()).toHaveLength(1)
      wrapper.unmount()
      expect(iconLinks()).toHaveLength(0)
    }
  })

  it('installs a URL that resolves, rather than a bare filename', () => {
    const { wrapper } = mountFavicon()
    const href = iconLinks()[0].href
    expect(href).toContain(FAVICON_FILE)
    expect(() => new URL(href)).not.toThrow()
    wrapper.unmount()
  })

  it('tells the caller what it is holding', () => {
    const { api, wrapper } = mountFavicon()
    const state: FaviconState = api.current()
    expect(['replaced', 'created']).toContain(state.kind)
    wrapper.unmount()
  })
})
