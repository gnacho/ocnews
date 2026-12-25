import type { Item, ReadState, Selection } from '../api'

// Qué pedir al servidor, y por dónde seguir pidiendo. Vivía dentro de
// loadItems, mezclado con las llamadas, y de ahí salía el cursor de #132: se
// calculaba sobre la lista que el cliente acababa de filtrar en vez de sobre lo
// que el servidor había devuelto.

/** Tamaño de página. El servidor usa el mismo número para decir si queda más. */
export const BATCH = 50

/**
 * El estado de lectura que se manda de verdad.
 *
 * En destacados se fuerza "all": un artículo destacado que ya has leído sigue
 * destacado, y esconderlo ahí sería una forma nueva de perder cosas.
 */
export function effectiveReadState(selection: Selection, readState: ReadState): ReadState {
  return selection.kind === 'starred' ? 'all' : readState
}

/**
 * La selección que entiende la API.
 *
 * "podcasts" no existe en el servidor: se piden todos los artículos y se
 * filtran por feed aquí. Es lo que obliga a que el cursor salga de la página
 * devuelta y no de la lista mostrada.
 */
export function fetchSelection(selection: Selection): Selection {
  return selection.kind === 'podcasts' ? { kind: 'all' } : selection
}

/**
 * El id por el que continuar, tomado de la página que devolvió el servidor.
 *
 * Una página vacía no tiene cursor: devuelve undefined en lugar de los
 * Math.min(...[]) === Infinity / Math.max(...[]) === -Infinity que se colaban
 * como `offset=Infinity` en la URL (#132).
 *
 * Se calcula con min/max en vez de leer el último elemento para no depender de
 * que el servidor entregue la página perfectamente ordenada.
 */
export function pageCursor(page: Item[], oldestFirst: boolean): number | undefined {
  if (page.length === 0) return undefined
  const ids = page.map((i) => i.id)
  return oldestFirst ? Math.max(...ids) : Math.min(...ids)
}

/**
 * Si el botón de "cargar más" debe seguir ahí.
 *
 * Mira la página sin filtrar: en podcasts puede no sobrevivir ningún episodio y
 * seguir habiendo artículos que mirar.
 */
export function hasMore(page: Item[]): boolean {
  return page.length >= BATCH
}

/**
 * Los artículos que se muestran de una selección.
 *
 * Solo podcasts filtra, y el filtro es del cliente porque la API no conoce esa
 * categoría.
 */
export function visibleItems(items: Item[], selection: Selection, podcastIds: Set<number>): Item[] {
  if (selection.kind !== 'podcasts') return items
  return items.filter((i) => podcastIds.has(i.feedId))
}

export interface PageMerge {
  /** Lista acumulada ya visible, incluida la página nueva. */
  items: Item[]
  /** Por dónde pedir la página siguiente, o undefined si no hay por dónde. */
  cursor: number | undefined
  /** Si queda algo más que mirar. */
  more: boolean
}

/**
 * Incorpora una página recién traída.
 *
 * Las tres respuestas salen de aquí a propósito, y no de la vista, porque el
 * fallo de #132 fue justo repartirlas: el cursor se sacaba de la lista ya
 * filtrada y el resto de la página devuelta. Una página sin episodios dejaba el
 * cursor clavado (o en Infinity) y "cargar más" no avanzaba nunca.
 */
export function mergePage(input: {
  /** Lo que ya había en pantalla; vacío al cargar de cero. */
  previous: Item[]
  /** La página tal cual la devolvió el servidor, sin filtrar. */
  page: Item[]
  selection: Selection
  podcastIds: Set<number>
  oldestFirst: boolean
}): PageMerge {
  return {
    items: [...input.previous, ...visibleItems(input.page, input.selection, input.podcastIds)],
    cursor: pageCursor(input.page, input.oldestFirst),
    more: hasMore(input.page)
  }
}
