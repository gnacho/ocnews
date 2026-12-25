import type { Notice } from './notice'
import { failure, warning } from './notice'

// El arranque carga tres cosas - ajustes, barra lateral y lista - y antes
// informaba del fallo de la segunda ANTES de pedir la tercera, que empieza
// vaciando el banner. El mensaje no llegaba tarde: no llegaba nunca, porque
// las dos escrituras caen en la misma microtarea y Vue solo pinta al final
// (#170). Aquí se recoge qué falló y se informa una vez, al terminar.

// El discriminante es una cadena y no un booleano a propósito: el tsconfig del
// host trae strictNullChecks en false, y sin eso TypeScript no estrecha
// `{ ok: true } | { ok: false, error }` al mirar `!x.ok`. Medido: el acceso a
// `.error` dentro de la rama no compila.
/** Cómo acabó uno de los pasos del arranque. */
export type StepResult = { kind: 'ok' } | { kind: 'failed'; error: unknown }

/** Ejecuta un paso sin dejar que su fallo corte los siguientes. */
export async function runStep(step: () => Promise<unknown>): Promise<StepResult> {
  try {
    await step()
    return { kind: 'ok' }
  } catch (error) {
    return { kind: 'failed', error }
  }
}

/** Lo que se le puede decir al usuario sobre un arranque incompleto. */
export interface StartupText {
  /** Sin feeds ni carpetas no hay por dónde navegar. */
  sidebar: (e: unknown) => string
  /** Tema, fuente y ancho: la pantalla no es la que el usuario configuró. */
  settings: (e: unknown) => string
}

/**
 * Un solo mensaje para un arranque incompleto, `null` si no hay nada que decir.
 *
 * El de la barra lateral manda cuando fallan los dos: una barra lateral vacía
 * es indistinguible de una cuenta recién creada, mientras que unos ajustes sin
 * cargar son un tema equivocado. Tres avisos a la vez al arrancar sin red
 * serían tres formas de decir lo mismo.
 *
 * La lista no entra aquí: `loadItems` informa de lo suyo por su cuenta, y es lo
 * último que corre, así que su mensaje ya no pisa a nadie.
 */
export function startupNotice(
  steps: { settings: StepResult; sidebar: StepResult },
  text: StartupText
): Notice | null {
  // Los tonos no son el mismo: sin feeds no hay app, mientras que unos ajustes
  // sin cargar dejan una pantalla usable con el aspecto equivocado (#174).
  if (steps.sidebar.kind === 'failed') return failure(text.sidebar(steps.sidebar.error))
  if (steps.settings.kind === 'failed') return warning(text.settings(steps.settings.error))
  return null
}
