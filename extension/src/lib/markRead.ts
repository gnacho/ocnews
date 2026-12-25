import type { Item, Selection } from '../api'

import { sameSelection } from './selection'

// Marcar todo como leído depende de DÓNDE estás, y el botón de la lista lo
// ignoraba: llamaba siempre a POST /items/read, que es de toda la cuenta, así
// que leyendo un feed se marcaban leídos artículos de feeds que no habías
// abierto, sin deshacer (#134). El menú de la barra lateral ya lo hacía bien
// con los endpoints por feed y por carpeta; aquí se decide una sola vez para
// los dos caminos.

/**
 * Sobre qué se marca como leído.
 *
 * Una entrada del árbol tiene ámbito en el servidor; una búsqueda no es ninguna
 * entrada, es un recorte de la que esté seleccionada. Es un caso del tipo y no
 * una bandera porque el botón de la cabecera y el del menú lateral hacen cosas
 * distintas con la misma selección: el de la cabecera marca lo que se está
 * viendo, y durante una búsqueda eso no es la entrada (#178).
 */
export type MarkReadTarget = Selection | { kind: 'search' }

/**
 * Sobre qué actúa el botón de la cabecera de la lista.
 *
 * Vive aquí y no dentro de la vista porque es la decisión entera del defecto:
 * el botón manda sobre lo que hay debajo de él, y durante una búsqueda eso deja
 * de ser la entrada seleccionada (#178). Una línea en la vista no la sujetaba
 * ningún test, igual que `selectRequest` se sacó por lo mismo.
 */
export function markReadTarget(selection: Selection, searchActive: boolean): MarkReadTarget {
  return searchActive ? { kind: 'search' } : selection
}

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
 * `newestItemId` se pide (no se recibe hecho) porque es una llamada al
 * servidor que la mitad de las ramas no usa: en destacados, podcasts y
 * búsqueda se marca por id, y pedirlo igualmente hacía que un /feeds caído
 * impidiera marcar algo que no lo necesitaba para nada.
 *
 * Es el corte superior y tiene que venir del servidor, no de la
 * lista en pantalla: en podcasts está filtrada en el cliente y en orden
 * ascendente contiene los artículos MÁS ANTIGUOS, así que el máximo de lo
 * cargado no describe "hasta aquí he visto".
 *
 * Destacados y podcasts no tienen ámbito equivalente en la API, y usar el de
 * toda la cuenta es justo el fallo que se está arreglando, así que se marcan
 * por id los artículos sin leer que hay delante. Solo los cargados: marcar más
 * allá de lo que el usuario ha visto es precisamente lo que no queremos.
 */
export async function markReadRequest(
  target: MarkReadTarget,
  input: { newestItemId: () => Promise<number>; items: Item[] }
): Promise<MarkReadRequest> {
  switch (target.kind) {
    // Una búsqueda enseña un recorte de la selección, así que el ámbito del
    // servidor marcaría cientos de artículos que no están en la lista: en
    // "todos los artículos" era la cuenta ENTERA. Es el mismo caso que
    // destacados y podcasts, que tampoco tienen ámbito equivalente (#178).
    case 'search':
      return byIds(input.items)

    case 'feed':
      return { kind: 'feed', feedId: target.id, newestItemId: await input.newestItemId() }

    case 'folder':
      return { kind: 'folder', folderId: target.id, newestItemId: await input.newestItemId() }

    case 'all':
      return { kind: 'all', newestItemId: await input.newestItemId() }

    case 'starred':
    case 'podcasts':
      return byIds(input.items)
  }

  // Inalcanzable mientras el switch cubra la unión; la asignación es lo que
  // hace que el compilador avise si aparece una selección nueva.
  const unhandled: never = target
  return unhandled
}

/** Los no leídos que hay cargados, para lo que no tiene ámbito en el servidor. */
function byIds(items: Item[]): MarkReadRequest {
  const ids = items.filter((i) => i.unread).map((i) => i.id)
  return ids.length === 0 ? { kind: 'none' } : { kind: 'items', ids }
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
  target: MarkReadTarget,
  onScreen: { selection: Selection; items: Item[] }
): Item[] {
  // La búsqueda ES la lista de la pantalla: no hay otra cosa que mirar.
  if (target.kind === 'search') return onScreen.items
  return sameSelection(target, onScreen.selection) ? onScreen.items : []
}
