import type { DiscoveredFeed } from '../api'

import { apiErrorMessage, isApiErrorCode, readApiError } from './apiError'

// Suscribirse a un feed tiene dos caminos - la URL ES el feed, o es la página
// que lo contiene - y antes cada uno interpretaba los errores a su manera: el
// de la ruta directa pedía credenciales cuando el servidor las pedía, y el de
// la ruta descubierta se tragaba esa misma respuesta y enseñaba "no se pudo
// suscribir" (#164). La misma causa tiene que dar el mismo resultado, así que
// la interpretación se hace en UN sitio.

/** Los textos que necesita la clasificación, inyectados para poder probarla. */
export interface SubscribeText {
  /** El servidor pide usuario y contraseña para este feed. */
  needsAuth: string
  /** Nada más que decir sobre por qué no se pudo. */
  failed: string
}

export type SubscribeFailure =
  /** Abrir los campos de credenciales: el origen las pide. */
  | { kind: 'needs-auth'; message: string }
  /** La URL no es un feed: puede ser la página que lo contiene. */
  | { kind: 'try-discover' }
  /** No hay nada que intentar; se informa y se queda como está. */
  | { kind: 'failed'; message: string }

/**
 * Qué significa que un alta de feed haya fallado.
 *
 * Se usa para las dos rutas. `try-discover` solo sale del 422 de una URL que
 * el usuario escribió: el 422 de una URL ya descubierta no se vuelve a
 * descubrir, porque descubrir sobre lo descubierto no lleva a ningún sitio.
 */
export function subscribeFailure(
  e: unknown,
  text: SubscribeText,
  options: { canDiscover: boolean } = { canDiscover: true }
): SubscribeFailure {
  if (isApiErrorCode(e, 'feed_auth_required')) {
    return { kind: 'needs-auth', message: apiErrorMessage(e, text.needsAuth) }
  }
  if (options.canDiscover && readApiError(e).status === 422) {
    return { kind: 'try-discover' }
  }
  return { kind: 'failed', message: apiErrorMessage(e, text.failed) }
}

export type DiscoverOutcome =
  /** Un solo candidato: se suscribe sin preguntar. */
  | { kind: 'single'; url: string }
  /** Varios: los elige el usuario. */
  | { kind: 'choose'; feeds: DiscoveredFeed[] }
  /** La página se leyó y no tiene ningún feed. */
  | { kind: 'none'; message: string }

/**
 * Qué hacer con lo que devolvió la autodetección.
 *
 * "Ningún feed" es una respuesta correcta del servidor, no un error, y
 * merecía decir que la página se leyó y no tiene feeds en vez del genérico
 * que salía por el camino del fallo.
 */
export function discoverOutcome(
  feeds: DiscoveredFeed[] | undefined | null,
  noneMessage: string
): DiscoverOutcome {
  const found = (feeds ?? []).filter((f) => f.url.trim() !== '')
  if (found.length === 0) return { kind: 'none', message: noneMessage }
  if (found.length === 1) return { kind: 'single', url: found[0].url }
  return { kind: 'choose', feeds: found }
}

/**
 * Dónde se puede leer un mensaje de error.
 *
 * `addFeedError` se pinta DENTRO del diálogo de añadir, así que un error
 * escrito ahí después de cerrarlo no lo lee nadie - y los fallos posteriores a
 * que el feed exista son justo esos (#164).
 */
export function errorTarget(dialogOpen: boolean): 'dialog' | 'banner' {
  return dialogOpen ? 'dialog' : 'banner'
}
