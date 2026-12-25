import type { Item, Selection } from '../api'

import { sameSelection } from './selection'

// Marcar todo como leído depende de DÓNDE estás, y el botón de la lista lo
// ignoraba: llamaba siempre a POST /items/read, que es de toda la cuenta, así
// que leyendo un feed se marcaban leídos artículos de feeds que no habías
// abierto, sin deshacer (#134). El menú de la barra lateral ya lo hacía bien
// con los endpoints por feed y por carpeta; aquí se decide una sola vez para
// los dos caminos.

export type MarkReadRequest =
  | { kind: 'feed'; feedId: number; newestItemId: number }
  | { kind: 'folder'; folderId: number; newestItemId: number }
  | { kind: 'all'; newestItemId: number }
  /** Destacados y podcasts: no hay ámbito en el servidor, se mandan los ids. */
  | { kind: 'items'; ids: number[] }
  /** No hay nada que marcar. */
  | { kind: 'none' }

/**
 * Qué llamada marca como leído lo que el usuario está viendo.
 *
 * `newestItemId` es el corte superior y tiene que venir del servidor, no de la
 * lista en pantalla: en podcasts está filtrada en el cliente y en orden
 * ascendente contiene los artículos MÁS ANTIGUOS, así que el máximo de lo
 * cargado no describe "hasta aquí he visto".
 *
 * Destacados y podcasts no tienen ámbito equivalente en la API, y usar el de
 * toda la cuenta es justo el fallo que se está arreglando, así que se marcan
 * por id los artículos sin leer que hay delante. Solo los cargados: marcar más
 * allá de lo que el usuario ha visto es precisamente lo que no queremos.
 */
export function markReadRequest(
  selection: Selection,
  input: { newestItemId: number; items: Item[] }
): MarkReadRequest {
  switch (selection.kind) {
    case 'feed':
      return { kind: 'feed', feedId: selection.id, newestItemId: input.newestItemId }

    case 'folder':
      return { kind: 'folder', folderId: selection.id, newestItemId: input.newestItemId }

    case 'all':
      return { kind: 'all', newestItemId: input.newestItemId }

    case 'starred':
    case 'podcasts': {
      const ids = input.items.filter((i) => i.unread).map((i) => i.id)
      return ids.length === 0 ? { kind: 'none' } : { kind: 'items', ids }
    }
  }

  // Inalcanzable mientras el switch cubra la unión; la asignación es lo que
  // hace que el compilador avise si aparece una selección nueva.
  const unhandled: never = selection
  return unhandled
}

/**
 * Qué artículos cargados sirven para marcar `target`.
 *
 * Destacados y podcasts no tienen ámbito en el servidor y se marcan por id,
 * tomados de la lista en pantalla - que es la de la selección ACTUAL. Marcar
 * desde el menú de otra entrada no puede usarla: serían los artículos de otro
 * sitio. Hoy el menú solo ofrece "marcar todo como leído" en feeds y carpetas,
 * donde el corte lo da `newestItemId` y esto no se mira, pero dejarlo
 * implícito era una trampa esperando a la primera entrada nueva (#168).
 */
export function markReadItems(
  target: Selection,
  onScreen: { selection: Selection; items: Item[] }
): Item[] {
  return sameSelection(target, onScreen.selection) ? onScreen.items : []
}
