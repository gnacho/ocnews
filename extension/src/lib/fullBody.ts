// El cuerpo completo de un artículo: lo extrae el servidor de la página
// original, así que tarda, y mientras tanto el lector puede haberse movido a
// otro artículo. Decidir si la respuesta todavía vale es lo que faltaba (#157).

export interface FullBodyState {
  /** El artículo que está en pantalla, o null. */
  itemId: number | null
  /** Si ya se está mostrando el texto completo. */
  shown: boolean
  /** Si hay una extracción en vuelo. */
  loading: boolean
}

export type FullBodyAction =
  /** No hay artículo abierto: no hay nada que pedir. */
  | { kind: 'ignore' }
  /** Ya está el texto completo: se vuelve al resumen del feed. */
  | { kind: 'collapse' }
  /** Hay una petición en curso; pulsar otra vez no lanza otra. */
  | { kind: 'busy' }
  /** Pedir la extracción de este artículo. */
  | { kind: 'fetch'; itemId: number }

/**
 * Qué hace el botón de "artículo completo".
 *
 * El caso `busy` no es cosmético: cada petición descarga la página original en
 * el servidor, y antes tres pulsaciones lanzaban tres extracciones porque
 * `fullBody` sigue vacío mientras carga.
 */
export function fullBodyAction(state: FullBodyState): FullBodyAction {
  if (state.itemId == null) return { kind: 'ignore' }
  if (state.shown) return { kind: 'collapse' }
  if (state.loading) return { kind: 'busy' }
  return { kind: 'fetch', itemId: state.itemId }
}

export type FullBodyResult =
  /** La respuesta es de otro artículo: se descarta entera. */
  | { kind: 'stale' }
  /** Llegó texto: se muestra. */
  | { kind: 'show'; body: string }
  /** El servidor contestó bien, pero sin nada que enseñar. */
  | { kind: 'empty' }

/**
 * Si una extracción que acaba de llegar se puede aplicar.
 *
 * Antes se asignaba sin más, así que cambiar de artículo mientras cargaba
 * pintaba el texto completo del anterior bajo el titular del nuevo. Y un 200
 * con cuerpo vacío - alcanzable con un selector CSS de feed que apunte a un
 * contenedor de scripts - dejaba la pantalla exactamente igual que antes de
 * pulsar, sin decir nada.
 */
export function fullBodyResult(
  requestedFor: number,
  currentItemId: number | null,
  body: string
): FullBodyResult {
  if (currentItemId !== requestedFor) return { kind: 'stale' }
  if (body.trim() === '') return { kind: 'empty' }
  return { kind: 'show', body }
}

/** Si un fallo de extracción corresponde al artículo que sigue en pantalla. */
export function fullBodyFailureApplies(
  requestedFor: number,
  currentItemId: number | null
): boolean {
  // Sin lector abierto currentItemId es null, que nunca es === a un id.
  return currentItemId === requestedFor
}

/**
 * Si esta petición sigue siendo la que manda sobre el indicador de carga.
 *
 * Comparar el id del artículo no basta: volver al mismo artículo mientras su
 * primera extracción sigue en vuelo deja dos peticiones vivas, y la que
 * termina antes apagaría el indicador de la otra. Un token por petición no
 * tiene ese caso.
 */
export function isCurrentRequest(token: number, latestToken: number): boolean {
  return token === latestToken
}
