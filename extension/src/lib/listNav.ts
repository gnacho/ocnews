// Dónde aterriza el cursor al navegar la lista con el teclado.
//
// Qué SIGNIFICA cada tecla ya estaba fuera de la vista y probado
// (useKeyboardShortcuts, #34/#119); dónde ATERRIZA no, y era igual de
// decidible sin navegador. En la vista eran cinco líneas que hacían dos cosas
// mal (#182):
//
//   1. topaban en el último artículo cargado - ni `moreAvailable` ni
//      `loadMore` aparecían aquí, solo en el botón del componente - así que con
//      teclado te quedabas en el 50 de 4000 SIN QUE NADA LO DIJERA, mientras el
//      ratón sí tenía su fila "Cargar más".
//   2. abrían el artículo también cuando el índice NO cambiaba (`k` en el
//      primero, `j` en el último), y abrir borra el cuerpo completo: el texto
//      que tenías desplegado se colapsaba por pulsar una tecla que no debía
//      hacer nada.

/** Lo que hace falta saber para decidir el paso. */
export interface ListNavState {
  /** Índice del artículo abierto, -1 si no hay ninguno. */
  index: number
  /** Cuántos hay CARGADOS, que no es cuántos hay. */
  count: number
  /** Si el servidor dijo que queda más detrás de lo cargado. */
  moreAvailable: boolean
  /** Si ya hay una página en vuelo, para no pedir la misma dos veces. */
  appending: boolean
}

export type ListNavStep =
  /** Mover el cursor hasta aquí y abrirlo. */
  | { kind: 'open'; index: number }
  /** Se acabó lo cargado y hay más: traerlo antes de mover. */
  | { kind: 'loadMore' }
  /** No hay a dónde ir. Quedarse quieto, SIN reabrir lo que ya está abierto. */
  | { kind: 'none' }

/**
 * El paso que toca, sin tocar nada.
 *
 * `loadMore` no mueve el cursor: la página todavía no está, y mover a un índice
 * que aún no existe es exactamente el `items[50]` indefinido que se evitaba
 * topando. Quien llama vuelve a preguntar cuando la tenga.
 */
export function listNavStep(state: ListNavState, delta: number): ListNavStep {
  if (state.count === 0) return { kind: 'none' }

  // Sin artículo abierto, la primera tecla entra por el extremo que le toca.
  if (state.index < 0) {
    return { kind: 'open', index: delta > 0 ? 0 : state.count - 1 }
  }

  const target = state.index + delta
  if (target < 0) return { kind: 'none' }
  if (target <= state.count - 1) {
    // El mismo sitio no es un sitio nuevo: delta 0 no reabre.
    return target === state.index ? { kind: 'none' } : { kind: 'open', index: target }
  }

  // Más allá de lo cargado: traer la página siguiente, si la hay y si no viene
  // ya de camino.
  if (!state.moreAvailable || state.appending) return { kind: 'none' }
  return { kind: 'loadMore' }
}

/** Lo que la vista sabe hacer con la lista. */
export interface ListNavOps {
  open(index: number): Promise<void>
  loadMore(): Promise<void>
}

/**
 * Navega un paso, cargando la página siguiente si hace falta.
 *
 * El estado se LEE (no se recibe) porque cargar más lo cambia: con una copia
 * tomada al entrar, el paso de después de la carga se decidiría con el número
 * de artículos de antes de la carga.
 *
 * Se reintenta UNA sola vez, no en bucle: si tras traer la página sigue sin
 * haber a dónde ir - porque llegó vacía, o porque el servidor dijo que había
 * más y no había - la tecla no hace nada, que es mejor que pedir páginas en
 * cadena por una tecla.
 */
export async function navigateList(
  read: () => ListNavState,
  delta: number,
  ops: ListNavOps
): Promise<void> {
  const step = listNavStep(read(), delta)
  if (step.kind === 'open') {
    await ops.open(step.index)
    return
  }
  if (step.kind !== 'loadMore') return

  await ops.loadMore()
  const after = listNavStep(read(), delta)
  if (after.kind === 'open') await ops.open(after.index)
}
