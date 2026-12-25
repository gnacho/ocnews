// Todo lo que la app tiene que decir sale por un solo sitio, y ese sitio se
// pintaba siempre en rojo: "Share link copied" incluido. Como no hay icono ni
// título, el color es la ÚNICA señal, así que un éxito parecía un fallo - y
// compartir es un interruptor, de modo que volver a pulsar "porque no funcionó"
// descompartía el enlace ya pegado en algún sitio (#174).
//
// El aviso lleva el tono consigo para que nadie pueda escribir en el banner sin
// decir de qué tipo es. Un segundo ref con el color en paralelo sería otro par
// de estados que mantener sincronizados, que es lo que causó #149.

/**
 * Qué tipo de cosa se está diciendo.
 *
 * `warning` existe porque hay una tercera categoría real, no por adorno: un
 * cambio que SÍ se hizo y cuya pantalla se quedó atrás (#166) no es ni un
 * éxito ni un fallo, y confundirlo con un fallo es lo que llevaba a repetir la
 * acción.
 */
export type NoticeTone = 'error' | 'warning' | 'success'

/** Un mensaje para el banner, con su tono. */
export interface Notice {
  readonly text: string
  readonly tone: NoticeTone
}

/** Algo no se ha hecho. */
export function failure(text: string): Notice {
  return { text, tone: 'error' }
}

/** Se ha hecho, pero hay algo que matizar. */
export function warning(text: string): Notice {
  return { text, tone: 'warning' }
}

/** Se ha hecho. */
export function success(text: string): Notice {
  return { text, tone: 'success' }
}

/**
 * El aviso que de verdad se puede enseñar, o `null`.
 *
 * Un texto vacío con tono no es un aviso: pintaría un banner vacío, y antes
 * `v-if="error"` lo evitaba por casualidad porque el valor ERA la cadena. Al
 * llevar el tono dentro, el objeto siempre es verdadero, así que la comprobación
 * tiene que ser esta y no la del banner.
 */
export function shown(notice: Notice | null): Notice | null {
  if (!notice || !notice.text) return null
  return notice
}

/**
 * La variable CSS del color de cada tono.
 *
 * El mapeo se enumera en vez de construir el nombre con el tono interpolado:
 * así un tono nuevo no se cuela como una variable que no existe, que en CSS no
 * es un error sino un color heredado, imposible de ver en un diff.
 */
export function toneVariable(tone: NoticeTone): string {
  if (tone === 'success') return '--news-success'
  if (tone === 'warning') return '--news-warning'
  return '--news-error'
}
