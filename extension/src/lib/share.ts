import type { Notice } from './notice'
import { success, warning } from './notice'

// Compartir un artículo crea una URL pública. El botón es el mismo para crear y
// para revocar, y el aviso decía siempre "enlace copiado" aunque el portapapeles
// hubiera fallado - y el enlace no se enseña en ninguna parte, así que el
// usuario se quedaba sin él y con el artículo publicado (#140).

export type ShareAction =
  /** Crear el enlace público. */
  | { kind: 'share' }
  /** Revocarlo. */
  | { kind: 'unshare' }
  /** No hay artículo abierto. */
  | { kind: 'none' }

/**
 * Qué hace el botón de compartir.
 *
 * Un segundo clic revoca, y eso se decide por si tenemos enlace a mano, que es
 * lo único que el cliente sabe: el servidor no dice si un artículo ya estaba
 * compartido (#141).
 */
export function shareAction(input: { hasItem: boolean; sharedUrl: string }): ShareAction {
  if (!input.hasItem) return { kind: 'none' }
  return input.sharedUrl ? { kind: 'unshare' } : { kind: 'share' }
}

/**
 * La dirección pública completa.
 *
 * El servidor devuelve una ruta (`Base + "/share/" + token`), así que se le pega
 * el origen. Si algún día devolviera una URL absoluta, concatenar daría
 * `https://casahttps://casa/...`, que es un fallo silencioso y feo de depurar;
 * se detecta aquí en vez de confiar en que no pase.
 */
export function shareUrl(origin: string, path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  if (!path) return origin
  return origin.replace(/\/+$/, '') + (path.startsWith('/') ? path : `/${path}`)
}

export type ShareOutcome =
  /** Está en el portapapeles. */
  | { kind: 'copied' }
  /** No se pudo copiar: el aviso lleva el enlace para que se pueda seleccionar. */
  | { kind: 'manual'; url: string }

/**
 * Qué se le dice al usuario después de compartir.
 *
 * Decir "copiado" sin haber copiado deja el artículo público y el enlace fuera
 * de su alcance, porque la interfaz no lo enseña en ningún otro sitio.
 */
export function shareOutcome(input: { url: string; copied: boolean }): ShareOutcome {
  return input.copied ? { kind: 'copied' } : { kind: 'manual', url: input.url }
}

/**
 * Qué se le dice al usuario después de compartir, con su tono.
 *
 * Compartir es un interruptor, y "Share link copied" se pintaba en el color de
 * error: quien lo leía como un fallo y volvía a pulsar descompartía el enlace
 * que acababa de pegar en algún sitio (#174). Sin portapapeles el enlace va en
 * el propio aviso, que es un éxito con una pega, no un éxito a secas.
 */
export function shareMessage(
  outcome: ShareOutcome,
  tr: { copied: () => string; manual: (url: string) => string }
): Notice {
  if (outcome.kind === 'copied') return success(tr.copied())
  return warning(tr.manual(outcome.url))
}
