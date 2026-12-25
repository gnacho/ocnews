import type { Notice } from './notice'
import { failure, warning } from './notice'

// Casi toda acción de la vista son dos cosas seguidas: cambiar algo en el
// servidor y volver a leer lo que ahora hay. Estaban escritas dentro del mismo
// `try`, así que un fallo de la segunda se reportaba como fallo de la primera:
// borrar una carpeta con sus feeds dentro y leer "Delete failed" con todo ya
// borrado (#166, y antes #153 y #164).
//
// La distinción tiene que ser estructural y no una bandera: `markAllRead`
// tiene un `switch` de cuatro ramas y `confirmTextPrompt` otras cuatro, y un
// `let ok = true` por rama es otra cosa que olvidar.

/** Cómo acabó un cambio y su relectura posterior. */
export type ChangeOutcome<T> =
  /** El cambio se hizo y lo que hay en pantalla es lo que hay. */
  | { kind: 'done'; value: T }
  /** El cambio no se hizo; nada se ha tocado. */
  | { kind: 'failed'; error: unknown }
  /** El cambio SÍ se hizo, pero la pantalla se quedó en lo de antes. */
  | { kind: 'stale'; value: T; error: unknown }

/**
 * Hace el cambio y, solo si salió bien, lo que viene después.
 *
 * `after` es la relectura, y también cerrar el diálogo que confirmó el cambio:
 * las dos cosas pasan porque el cambio ya es un hecho. Nunca corre tras un
 * cambio fallido - recargar la barra lateral porque NO se pudo borrar una
 * carpeta es trabajo para enseñar lo mismo que ya hay - y su error se devuelve
 * aparte, para que quien informe pueda decir que la acción sí se hizo.
 *
 * Recibe el valor del cambio, porque a veces decide si hay algo que releer:
 * un "marcar todo como leído" sin nada que marcar no cambió nada.
 */
export async function applyChange<T>(
  change: () => Promise<T>,
  after: (value: T) => Promise<unknown>
): Promise<ChangeOutcome<T>> {
  let value: T
  try {
    value = await change()
  } catch (error) {
    return { kind: 'failed', error }
  }
  try {
    await after(value)
  } catch (error) {
    return { kind: 'stale', value, error }
  }
  return { kind: 'done', value }
}

/**
 * Los dos mensajes que distingue un cambio: no se hizo, o se hizo a medias.
 *
 * Cada uno recibe SU error, y son de naturaleza distinta: el del cambio trae
 * el envelope de la API (un código y un mensaje ya traducido), mientras que el
 * de la recarga suele ser un 503 del proxy o una conexión caída, sin nada que
 * leer dentro.
 */
export interface ChangeText {
  /** Lo que se dice cuando no se hizo. */
  failed: (e: unknown) => string
  /** Lo que se dice cuando se hizo pero la pantalla es la de antes. */
  stale: (e: unknown) => string
}

/**
 * Qué se le dice al usuario, `null` si no hay nada que decir.
 *
 * El tono sale de la misma distinción: un cambio que no se hizo es un error, y
 * uno que SÍ se hizo con la pantalla atrasada es un aviso. Separarlos fue el
 * objeto de #166 y luego los dos salían del mismo color rojo, que es
 * exactamente lo que llevaba a repetir la acción (#174).
 */
export function changeNotice<T>(outcome: ChangeOutcome<T>, text: ChangeText): Notice | null {
  if (outcome.kind === 'done') return null
  if (outcome.kind === 'failed') return failure(text.failed(outcome.error))
  return warning(text.stale(outcome.error))
}
