import { computed, onMounted, onUnmounted, ref, type ComputedRef, type Ref } from 'vue'

import type { ReaderStyle } from '../components/ReaderPane.vue'

// The light/dark choice and the reader's own typography, which between them
// decide what every article looks like. All of it derives from four saved
// settings plus the system preference, so it is worth having as plain
// functions: a wrong value here is not a crash, it is black text on a black
// background, and nothing would have failed.

export const THEMES = ['light', 'dark'] as const
export type Theme = (typeof THEMES)[number]

/** What each setting falls back to when it is missing or empty. */
export const THEME_DEFAULTS = {
  theme: 'system',
  readerMaxWidth: 'wide',
  readerFont: 'default',
  readerFontSize: '15'
} as const

export const READER_WIDTHS: Record<string, string> = {
  narrow: '52ch',
  normal: '72ch',
  wide: '100%'
}

export const READER_FONTS: Record<string, string> = {
  default: '',
  serif: "Georgia, 'Times New Roman', serif",
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  mono: "ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace"
}

export const DARK_QUERY = '(prefers-color-scheme: dark)'

/** The settings this reads, as the API hands them over. */
export interface ThemeSettings {
  theme?: string
  readerMaxWidth?: string
  readerFont?: string
  readerFontSize?: string
}

/**
 * The theme actually in force. `system` follows the OS; anything else is
 * taken at its word, so a value this build does not know about passes
 * through rather than being silently turned into light.
 */
export function resolveTheme(userTheme: string, systemDark: boolean): string {
  if (userTheme === 'system') return systemDark ? 'dark' : 'light'
  return userTheme
}

export function isKnownTheme(theme: string): theme is Theme {
  return (THEMES as readonly string[]).includes(theme)
}

export function themeClassFor(theme: string): string {
  return `news-theme-${theme}`
}

export function readerStyleFor(
  theme: string,
  width: string,
  font: string,
  fontSize: string
): ReaderStyle {
  // Colours are left to the host for a theme we do not know, which is the only
  // honest answer: picking one of ours would fight whatever it is doing.
  const themed = isKnownTheme(theme)
  return {
    class: themeClassFor(theme),
    maxWidth: READER_WIDTHS[width] ?? READER_WIDTHS.wide,
    fontFamily: READER_FONTS[font] ?? READER_FONTS.default,
    fontSizePx: `${fontSize || THEME_DEFAULTS.readerFontSize}px`,
    bg: themed ? 'var(--news-bg)' : '',
    fg: themed ? 'var(--news-fg)' : ''
  }
}

export interface ReaderThemeApi {
  userTheme: Ref<string>
  userWidth: Ref<string>
  userFont: Ref<string>
  userFontSize: Ref<string>
  systemDark: Ref<boolean>
  effectiveTheme: ComputedRef<string>
  themeClass: ComputedRef<string>
  readerStyle: ComputedRef<ReaderStyle>
  /** Takes whatever the API returned, filling in the defaults in one place. */
  applySettings: (s: ThemeSettings) => void
}

/**
 * Holds the four settings and keeps `system` honest by listening to
 * `prefers-color-scheme`, so switching the OS to dark takes effect without a
 * reload.
 */
export function useReaderTheme(): ReaderThemeApi {
  const userTheme = ref<string>(THEME_DEFAULTS.theme)
  const userWidth = ref<string>(THEME_DEFAULTS.readerMaxWidth)
  const userFont = ref<string>(THEME_DEFAULTS.readerFont)
  const userFontSize = ref<string>(THEME_DEFAULTS.readerFontSize)

  const media = window.matchMedia(DARK_QUERY)
  const systemDark = ref(media.matches)

  function onMediaChange(e: MediaQueryListEvent | MediaQueryList) {
    systemDark.value = e.matches
  }

  onMounted(() => media.addEventListener('change', onMediaChange))
  onUnmounted(() => media.removeEventListener('change', onMediaChange))

  const effectiveTheme = computed(() => resolveTheme(userTheme.value, systemDark.value))

  return {
    userTheme,
    userWidth,
    userFont,
    userFontSize,
    systemDark,
    effectiveTheme,
    themeClass: computed(() => themeClassFor(effectiveTheme.value)),
    readerStyle: computed(() =>
      readerStyleFor(effectiveTheme.value, userWidth.value, userFont.value, userFontSize.value)
    ),
    applySettings: (s: ThemeSettings) => {
      userTheme.value = s.theme || THEME_DEFAULTS.theme
      userWidth.value = s.readerMaxWidth || THEME_DEFAULTS.readerMaxWidth
      userFont.value = s.readerFont || THEME_DEFAULTS.readerFont
      userFontSize.value = s.readerFontSize || THEME_DEFAULTS.readerFontSize
    }
  }
}
