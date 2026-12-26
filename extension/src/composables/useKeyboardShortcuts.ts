import { onMounted, onUnmounted } from 'vue'

// The global keyboard handler (#34), split in two: deciding what a keypress
// means is a pure function, and carrying it out stays in the view. That split
// is the point - the decision has a dozen branches that depend on which dialog
// is open and whether an article is being read, and none of it could be
// exercised without mounting the whole screen.

/** Every dialog Escape can close, in the order it closes them. */
export const ESCAPE_ORDER = [
  'shortcuts',
  'filter',
  'rules',
  'autoRead',
  'shares',
  'scraper',
  'retention',
  'settings',
  'discoverPicker',
  'addFeed',
  'textPrompt',
  'move',
  'credentials',
  'menu'
] as const

export type Dialog = (typeof ESCAPE_ORDER)[number]

/** The sidebar entries `g` can jump to, keyed by the letter that follows it. */
export const GO_KEYS = { u: 'all', b: 'starred', p: 'podcasts' } as const

export type GoTarget = (typeof GO_KEYS)[keyof typeof GO_KEYS]

/** How long after `g` the second key still counts as part of the sequence. */
export const G_SEQUENCE_MS = 1500

export type ShortcutAction =
  | { kind: 'none' }
  | { kind: 'close'; dialog: Dialog }
  | { kind: 'navigate'; delta: 1 | -1 }
  | { kind: 'go'; target: GoTarget }
  | { kind: 'toggleUnread' }
  | { kind: 'toggleStarred' }
  | { kind: 'openOriginal' }
  | { kind: 'markAllRead' }
  | { kind: 'refresh' }
  | { kind: 'focusSearch' }
  | { kind: 'clearSearch' }
  | { kind: 'toggleShortcuts' }

/** The parts of a KeyboardEvent this decision depends on. */
export interface KeyPress {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  targetTag?: string
  isContentEditable?: boolean
}

export interface ShortcutContext {
  /**
   * Qué hay abierto ahora mismo.
   *
   * Total a propósito: añadir un diálogo a ESCAPE_ORDER sin informarlo desde la
   * vista es un error de compilación. Tres se habían quedado fuera y para los
   * atajos no existían (#149).
   */
  open: Record<Dialog, boolean>
  hasDetail: boolean
  itemCount: number
  /**
   * Si hay una búsqueda en marcha, para que Escape la pueda quitar.
   *
   * La caja era `type="search"`, así que el navegador ponía su propia cruz y en
   * Chromium Escape también la vaciaba - pero por ahí `v-model` cambiaba el
   * texto SIN recargar la lista, que se quedaba con los resultados de una
   * búsqueda que la cabecera ya no nombraba (#190). Ahora la caja es `text` y
   * Escape se decide aquí, donde los diálogos ya van por delante.
   */
  searchRunning: boolean
  /**
   * Si queda algo sin leer en lo que se está enseñando.
   *
   * Era `unreadCount: number` y la tecla preguntaba `> 0`. Una búsqueda no
   * tiene cifra honesta desde que pagina (#188), así que lo que se pasa es la
   * respuesta a la pregunta que esta tecla hace de verdad.
   */
  hasUnread: boolean
  /** Which `g` targets the sidebar actually offers right now. */
  goTargets: readonly GoTarget[]
  /** When `g` was last pressed, or 0. */
  gPressedAt: number
  now: number
}

export interface ShortcutResult {
  action: ShortcutAction
  preventDefault: boolean
  /** What `gPressedAt` should be for the next keypress. */
  gPressedAt: number
}

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

function isTyping(e: KeyPress): boolean {
  return TYPING_TAGS.has(e.targetTag ?? '') || e.isContentEditable === true
}

/**
 * Reads the open flags off a registry of dialogs.
 *
 * The view keeps one entry per dialog with how to read and how to close it, so
 * the list is written once instead of three times.
 */
export function dialogsOpen(
  registry: Record<Dialog, { isOpen: () => boolean }>
): Record<Dialog, boolean> {
  const open = {} as Record<Dialog, boolean>
  for (const dialog of ESCAPE_ORDER) open[dialog] = registry[dialog].isOpen()
  return open
}

/** The frontmost open dialog, which is the one Escape closes. */
export function topmostDialog(open: Partial<Record<Dialog, boolean>>): Dialog | null {
  return ESCAPE_ORDER.find((d) => open[d]) ?? null
}

export function resolveShortcut(e: KeyPress, ctx: ShortcutContext): ShortcutResult {
  const keep = (action: ShortcutAction, preventDefault = false): ShortcutResult => ({
    action,
    preventDefault,
    gPressedAt: ctx.gPressedAt
  })
  const settle = (action: ShortcutAction, preventDefault = false): ShortcutResult => ({
    action,
    preventDefault,
    gPressedAt: 0
  })

  // Escape works while typing too, because that is how a dialog with a field
  // in it gets closed.
  if (e.key === 'Escape') {
    // Un diálogo delante se lleva Escape entero: cerrarlo Y quitar la búsqueda
    // de la pantalla de atrás con la misma tecla es justo lo que #149 prohibió.
    const dialog = topmostDialog(ctx.open)
    if (dialog) return settle({ kind: 'close', dialog })
    return settle(ctx.searchRunning ? { kind: 'clearSearch' } : { kind: 'none' })
  }

  if (isTyping(e)) return keep({ kind: 'none' })
  if (e.ctrlKey || e.metaKey || e.altKey) return keep({ kind: 'none' })

  const key = e.key.toLowerCase()

  // Con un diálogo delante, los atajos de la pantalla de atrás no corren: `a`
  // marcaba leída la cuenta entera y `j`/`k` cambiaban el artículo abierto
  // detrás del modal (#149). Nueve de los once diálogos no enfocan nada al
  // abrirse, así que el foco se queda en body y esto pasaba sin más.
  const frontmost = topmostDialog(ctx.open)
  if (frontmost) {
    // La ayuda se abre y se cierra con la misma tecla: ese es su sentido.
    const togglesHelp = key === '?' && frontmost === 'shortcuts'
    if (!togglesHelp) return settle({ kind: 'none' })
  }

  // `g` then a letter. A `g` that is not followed in time is simply forgotten,
  // and a second key that is not a jump target falls through to the table
  // below rather than being swallowed.
  if (ctx.gPressedAt && ctx.now - ctx.gPressedAt < G_SEQUENCE_MS) {
    const target = GO_KEYS[key as keyof typeof GO_KEYS]
    if (target && ctx.goTargets.includes(target)) {
      return settle({ kind: 'go', target }, true)
    }
  }
  if (key === 'g') {
    return { action: { kind: 'none' }, preventDefault: false, gPressedAt: ctx.now }
  }

  const hasItems = ctx.itemCount > 0
  // `o` and Enter only step into the list while no article is open, so they do
  // not fight with whatever the reader is doing.
  const stepsIntoList = !ctx.hasDetail && hasItems

  switch (key) {
    case 'j':
    case 'n':
    case 'arrowdown':
      return settle({ kind: 'navigate', delta: 1 }, true)
    case 'k':
    case 'p':
    case 'arrowup':
      return settle({ kind: 'navigate', delta: -1 }, true)
    case 'o':
      return stepsIntoList ? settle({ kind: 'navigate', delta: 1 }, true) : settle({ kind: 'none' })
    case 'enter':
      // Not on a button or a link: Enter there would fire their click as well.
      return stepsIntoList && e.targetTag !== 'BUTTON' && e.targetTag !== 'A'
        ? settle({ kind: 'navigate', delta: 1 }, true)
        : settle({ kind: 'none' })
    case 'm':
      return settle(ctx.hasDetail ? { kind: 'toggleUnread' } : { kind: 'none' })
    case 'f':
      return settle(ctx.hasDetail ? { kind: 'toggleStarred' } : { kind: 'none' })
    case 'v':
      return ctx.hasDetail ? settle({ kind: 'openOriginal' }, true) : settle({ kind: 'none' })
    case 'a':
      return settle(ctx.hasUnread ? { kind: 'markAllRead' } : { kind: 'none' })
    case 'r':
      return settle({ kind: 'refresh' })
    case '/':
      return settle({ kind: 'focusSearch' }, true)
    case '?':
      return settle({ kind: 'toggleShortcuts' })
    default:
      return settle({ kind: 'none' })
  }
}

export type ShortcutHandlers = {
  [K in ShortcutAction['kind'] as Exclude<K, 'none'>]: (
    action: Extract<ShortcutAction, { kind: K }>
  ) => void
}

/**
 * Installs the handler on window for as long as the view is mounted.
 *
 * The context is read through a getter on every keypress rather than captured
 * once, since which dialog is open changes constantly.
 */
export function useKeyboardShortcuts(
  context: () => Omit<ShortcutContext, 'gPressedAt' | 'now'>,
  handlers: ShortcutHandlers
) {
  let gPressedAt = 0

  function onKeydown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null
    const result = resolveShortcut(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTag: target?.tagName,
        isContentEditable: target?.isContentEditable
      },
      { ...context(), gPressedAt, now: Date.now() }
    )

    gPressedAt = result.gPressedAt
    if (result.preventDefault) e.preventDefault()
    if (result.action.kind === 'none') return

    const handler = handlers[result.action.kind] as (a: ShortcutAction) => void
    handler(result.action)
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onUnmounted(() => window.removeEventListener('keydown', onKeydown))

  return { onKeydown }
}
