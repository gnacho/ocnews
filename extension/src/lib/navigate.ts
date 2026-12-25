import type { NavEntry } from './nav'

// Qué pasa al pinchar una entrada de la barra lateral. Vivía dentro de select(),
// y de ahí salió #143: una búsqueda guardada ponía la caja de búsqueda, y
// cualquier otra entrada NO la quitaba, así que loadItems seguía sirviendo los
// resultados de la búsqueda con la URL ya apuntando a otro sitio.

export type SelectRequest =
  /** Una búsqueda guardada: no toca la ruta, solo la caja de búsqueda. */
  | { kind: 'search'; query: string }
  /**
   * Cualquier otra entrada: se va a su ruta.
   *
   * `clearSearch` dice si había una búsqueda en marcha que hay que quitar;
   * pinchar un feed significa \"enséñame esto\", y dejarla puesta hacía que la
   * cabecera y la lista contaran cosas distintas.
   */
  | { kind: 'navigate'; path: string; clearSearch: boolean }

const FIXED_PATHS = {
  all: '/news/',
  starred: '/news/starred',
  podcasts: '/news/podcasts'
} as const

/**
 * La ruta de una entrada, o la búsqueda que activa.
 *
 * @param searchRunning si ahora mismo hay texto en la caja de búsqueda.
 */
export function selectRequest(entry: NavEntry, searchRunning: boolean): SelectRequest {
  if (entry.kind === 'search') {
    return { kind: 'search', query: entry.searchQuery ?? '' }
  }
  return { kind: 'navigate', path: entryPath(entry), clearSearch: searchRunning }
}

function entryPath(entry: NavEntry): string {
  switch (entry.sel.kind) {
    case 'all':
    case 'starred':
    case 'podcasts':
      return FIXED_PATHS[entry.sel.kind]
    case 'feed':
      return `/news/feed/${entry.sel.id}`
    case 'folder':
      return `/news/folder/${entry.sel.id}`
    default: {
      // Una clase de selección nueva es un error de compilación, no una
      // navegación que cae en la portada sin que nadie se entere.
      const unhandled: never = entry.sel
      throw new Error(`unknown selection: ${JSON.stringify(unhandled)}`)
    }
  }
}
