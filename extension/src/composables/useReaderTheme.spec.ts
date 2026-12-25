import { mount } from '@vue/test-utils'
import { defineComponent, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DARK_QUERY,
  READER_FONTS,
  READER_WIDTHS,
  THEME_DEFAULTS,
  isKnownTheme,
  readerStyleFor,
  resolveTheme,
  themeClassFor,
  useReaderTheme,
  type ReaderThemeApi
} from './useReaderTheme'

describe('resolveTheme', () => {
  it('follows the system only when asked to', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('ignores the system once a theme is chosen', () => {
    // The whole point of picking dark is that it stays dark in daylight.
    expect(resolveTheme('dark', false)).toBe('dark')
    expect(resolveTheme('light', true)).toBe('light')
  })

  it('passes an unknown value through instead of guessing light', () => {
    // The setting is a free string from the server, and a build that does not
    // know a theme should not quietly answer something else.
    expect(resolveTheme('sepia', false)).toBe('sepia')
    expect(resolveTheme('', true)).toBe('')
  })
})

describe('themeClassFor', () => {
  it('names the class the stylesheet expects', () => {
    expect(themeClassFor('dark')).toBe('news-theme-dark')
    expect(themeClassFor('light')).toBe('news-theme-light')
  })

  it('knows which themes it actually styles', () => {
    expect(isKnownTheme('dark')).toBe(true)
    expect(isKnownTheme('light')).toBe(true)
    expect(isKnownTheme('system')).toBe(false)
    expect(isKnownTheme('sepia')).toBe(false)
  })
})

describe('readerStyleFor', () => {
  it('maps each width the settings dialog offers', () => {
    expect(readerStyleFor('dark', 'narrow', 'default', '15').maxWidth).toBe('52ch')
    expect(readerStyleFor('dark', 'normal', 'default', '15').maxWidth).toBe('72ch')
    expect(readerStyleFor('dark', 'wide', 'default', '15').maxWidth).toBe('100%')
  })

  it('maps each font the settings dialog offers', () => {
    expect(readerStyleFor('dark', 'wide', 'serif', '15').fontFamily).toBe(READER_FONTS.serif)
    expect(readerStyleFor('dark', 'wide', 'sans', '15').fontFamily).toBe(READER_FONTS.sans)
    expect(readerStyleFor('dark', 'wide', 'mono', '15').fontFamily).toBe(READER_FONTS.mono)
  })

  it('leaves the font to the host on default, rather than naming one', () => {
    expect(readerStyleFor('dark', 'wide', 'default', '15').fontFamily).toBe('')
  })

  it('falls back to the full width and the host font on a value it does not know', () => {
    // A setting saved by a newer build must not collapse the column to nothing.
    const s = readerStyleFor('dark', 'enormous', 'comic', '15')
    expect(s.maxWidth).toBe('100%')
    expect(s.fontFamily).toBe('')
  })

  it('puts px on the size and falls back when it is empty', () => {
    expect(readerStyleFor('dark', 'wide', 'default', '19').fontSizePx).toBe('19px')
    expect(readerStyleFor('dark', 'wide', 'default', '').fontSizePx).toBe('15px')
  })

  it('takes the colours from the theme for the themes it styles', () => {
    for (const theme of ['dark', 'light']) {
      const s = readerStyleFor(theme, 'wide', 'default', '15')
      expect(s.bg).toBe('var(--news-bg)')
      expect(s.fg).toBe('var(--news-fg)')
      expect(s.class).toBe(`news-theme-${theme}`)
    }
  })

  it('leaves the colours alone for a theme it does not style', () => {
    // Blank, not a default: the host's own colours are a better answer than
    // ours fighting whatever an unknown theme is doing.
    const s = readerStyleFor('sepia', 'wide', 'default', '15')
    expect(s.bg).toBe('')
    expect(s.fg).toBe('')
  })

  it('never leaves the reader with a background but no text colour', () => {
    // The pairing is what matters: one without the other is unreadable.
    for (const theme of ['dark', 'light', 'system', 'sepia', '']) {
      const s = readerStyleFor(theme, 'wide', 'default', '15')
      expect(Boolean(s.bg)).toBe(Boolean(s.fg))
    }
  })

  it('fills every field the reader pane asks for', () => {
    expect(Object.keys(readerStyleFor('dark', 'wide', 'default', '15')).sort()).toEqual([
      'bg',
      'class',
      'fg',
      'fontFamily',
      'fontSizePx',
      'maxWidth'
    ])
  })
})

describe('useReaderTheme', () => {
  // A media query of our own, so the system preference can be changed mid-test
  // the way the OS would.
  let listeners: Array<(e: MediaQueryListEvent) => void>
  let matches: boolean
  let removed: number
  let queried: string[]

  function setSystemDark(value: boolean) {
    matches = value
    for (const l of listeners) l({ matches: value } as MediaQueryListEvent)
  }

  beforeEach(() => {
    listeners = []
    matches = false
    removed = 0
    queried = []
    vi.stubGlobal('matchMedia', (query: string) => {
      queried.push(query)
      return {
        get matches() {
          return matches
        },
        media: query,
        addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.push(l),
        removeEventListener: () => {
          removed += 1
        }
      } as unknown as MediaQueryList
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  function mountTheme() {
    let api!: ReaderThemeApi
    const wrapper = mount(
      defineComponent({
        setup(): () => null {
          api = useReaderTheme()
          return () => null
        }
      })
    )
    return { api, wrapper }
  }

  it('starts on the documented defaults', () => {
    const { api, wrapper } = mountTheme()
    expect(api.userTheme.value).toBe(THEME_DEFAULTS.theme)
    expect(api.userWidth.value).toBe(THEME_DEFAULTS.readerMaxWidth)
    expect(api.userFont.value).toBe(THEME_DEFAULTS.readerFont)
    expect(api.userFontSize.value).toBe(THEME_DEFAULTS.readerFontSize)
    wrapper.unmount()
  })

  it('asks about the preference the browser actually reports', () => {
    const { wrapper } = mountTheme()
    expect(queried).toEqual([DARK_QUERY])
    wrapper.unmount()
  })

  it('reads the system preference as it stands when it starts', () => {
    matches = true
    const { api, wrapper } = mountTheme()
    expect(api.systemDark.value).toBe(true)
    expect(api.effectiveTheme.value).toBe('dark')
    wrapper.unmount()
  })

  it('follows the system changing while the app is open', async () => {
    const { api, wrapper } = mountTheme()
    expect(api.themeClass.value).toBe('news-theme-light')

    setSystemDark(true)
    await nextTick()
    // This is the reason for the listener: switching the OS to dark at dusk
    // should not need a reload.
    expect(api.themeClass.value).toBe('news-theme-dark')
    expect(api.readerStyle.value.class).toBe('news-theme-dark')
    wrapper.unmount()
  })

  it('stops following it once a theme is chosen', async () => {
    const { api, wrapper } = mountTheme()
    api.userTheme.value = 'light'
    setSystemDark(true)
    await nextTick()
    expect(api.effectiveTheme.value).toBe('light')
    wrapper.unmount()
  })

  it('stops listening when the view goes away', () => {
    const { wrapper } = mountTheme()
    expect(removed).toBe(0)
    wrapper.unmount()
    // Otherwise every remount leaves another listener writing to a dead ref.
    expect(removed).toBe(1)
  })

  it('rebuilds the reader style when a setting changes', async () => {
    const { api, wrapper } = mountTheme()
    expect(api.readerStyle.value.maxWidth).toBe('100%')

    api.userWidth.value = 'narrow'
    api.userFont.value = 'serif'
    api.userFontSize.value = '20'
    await nextTick()

    expect(api.readerStyle.value).toEqual({
      class: 'news-theme-light',
      maxWidth: READER_WIDTHS.narrow,
      fontFamily: READER_FONTS.serif,
      fontSizePx: '20px',
      bg: 'var(--news-bg)',
      fg: 'var(--news-fg)'
    })
    wrapper.unmount()
  })

  describe('applySettings', () => {
    it('takes what the server sent', () => {
      const { api, wrapper } = mountTheme()
      api.applySettings({
        theme: 'dark',
        readerMaxWidth: 'normal',
        readerFont: 'mono',
        readerFontSize: '18'
      })
      expect(api.effectiveTheme.value).toBe('dark')
      expect(api.readerStyle.value.maxWidth).toBe('72ch')
      expect(api.readerStyle.value.fontFamily).toBe(READER_FONTS.mono)
      expect(api.readerStyle.value.fontSizePx).toBe('18px')
      wrapper.unmount()
    })

    it('fills in the defaults for whatever the server left out', () => {
      // An account that never opened the settings dialog gets an empty object
      // back, and must still read like the app's own default rather than
      // 0px text with no column width.
      const { api, wrapper } = mountTheme()
      api.applySettings({})
      expect(api.userTheme.value).toBe('system')
      expect(api.readerStyle.value.maxWidth).toBe('100%')
      expect(api.readerStyle.value.fontSizePx).toBe('15px')
      wrapper.unmount()
    })

    it('treats an empty string as absent, which is what the API sends', () => {
      const { api, wrapper } = mountTheme()
      api.applySettings({ theme: '', readerMaxWidth: '', readerFont: '', readerFontSize: '' })
      expect(api.userTheme.value).toBe('system')
      expect(api.userWidth.value).toBe('wide')
      expect(api.userFont.value).toBe('default')
      expect(api.userFontSize.value).toBe('15')
      wrapper.unmount()
    })

    it('can be called again when the settings are saved', () => {
      const { api, wrapper } = mountTheme()
      api.applySettings({ theme: 'dark', readerFontSize: '22' })
      api.applySettings({ theme: 'light' })
      // The second call is the whole settings object, so what it omits goes
      // back to the default rather than keeping the previous value.
      expect(api.userTheme.value).toBe('light')
      expect(api.userFontSize.value).toBe('15')
      wrapper.unmount()
    })
  })
})
