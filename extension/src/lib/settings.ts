import type { AutoReadRule, UserSettings } from '../api'

// La pantalla de ajustes manda los siete campos en cada guardado y el backend
// escribe todo campo que llegue, así que lo que el formulario enseñe ES lo que
// se va a escribir. Enseñar los valores por defecto porque la carga falló
// convertía un Guardar sin tocar nada en un borrado de la configuración
// entera, incluido el topic de ntfy (#159).

/** Los ajustes del servidor tal y como los enseña el formulario. */
export function settingsForm(s: UserSettings): UserSettings {
  return {
    theme: s.theme || 'system',
    readerMaxWidth: s.readerMaxWidth || 'wide',
    feedIntervalMin: s.feedIntervalMin ?? '',
    readerFont: s.readerFont || 'default',
    readerFontSize: s.readerFontSize || '15',
    ntfyTopic: s.ntfyTopic ?? '',
    linkHygiene: s.linkHygiene || 'clean',
    fetchFullText: !!s.fetchFullText
  }
}

/**
 * El cuerpo del guardado.
 *
 * `readerListWidth` NO va aquí a propósito: lo guarda el arrastre del
 * separador y este formulario no lo enseña, así que mandarlo sería escribir un
 * valor que el usuario no ha visto.
 */
export function settingsRequest(form: UserSettings): UserSettings {
  return {
    theme: form.theme,
    readerMaxWidth: form.readerMaxWidth,
    feedIntervalMin: form.feedIntervalMin.trim(),
    readerFont: form.readerFont,
    readerFontSize: form.readerFontSize,
    ntfyTopic: form.ntfyTopic?.trim() ?? '',
    linkHygiene: form.linkHygiene || 'clean',
    fetchFullText: !!form.fetchFullText
  }
}

/**
 * La lista de reglas de auto-lectura tras crear una.
 *
 * El alta devuelve la regla creada, así que no hace falta recargar la lista -
 * y esa recarga era lo que hacía que un alta correcta se reportase como
 * fallida cuando fallaba la segunda llamada, con la regla ya en el servidor
 * (#159). Reemplaza por id en vez de añadir a ciegas, porque dos respuestas de
 * la misma alta reintentada traen el mismo id.
 *
 * Eso último era una suposición cuando se escribió: el alta creaba una fila
 * nueva cada vez, así que reintentarla devolvía un id distinto y esta función
 * dejaba las dos en la lista. Desde #161 el servidor devuelve la regla que ya
 * existe, con su id, y la suposición se cumple de verdad.
 */
export function autoReadWithRule(rules: AutoReadRule[], rule: AutoReadRule): AutoReadRule[] {
  const rest = rules.filter((r) => r.id !== rule.id)
  // El servidor las devuelve ORDER BY id; mantener ese orden aquí evita que la
  // lista se reordene sola al recargar.
  return [...rest, rule].sort((a, b) => a.id - b.id)
}
