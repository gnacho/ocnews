import type { Notice } from './notice'
import { success, warning } from './notice'

// Importar y exportar suscripciones en OPML. Lo que se decide aquí es qué se le
// dice al usuario, que era justo lo que estaba mal: un import correcto podía
// reportar "no se pudo importar" y un export vacío se descargaba sin avisar
// (#153).

export interface ImportCounts {
  imported: number
  skipped: number
}

export type ImportOutcome =
  /** Se crearon suscripciones; `skipped` son las que ya estaban. */
  | { kind: 'added'; imported: number; skipped: number }
  /** Ninguna nueva: el fichero solo traía feeds a los que ya estás suscrito. */
  | { kind: 'allKnown'; skipped: number }
  /** El servidor no creó ni omitió nada, que no es un resultado esperable. */
  | { kind: 'none' }

/**
 * Qué ha hecho de verdad una importación.
 *
 * `imported: 0, skipped: 12` no es un éxito que haya que anunciar con los dos
 * números pegados: significa que no ha cambiado nada, y decirlo así evita que
 * el usuario crea que ha reimportado algo que perdió.
 */
export function importOutcome(counts: ImportCounts): ImportOutcome {
  const imported = Math.max(0, Math.trunc(counts.imported))
  const skipped = Math.max(0, Math.trunc(counts.skipped))
  if (imported > 0) return { kind: 'added', imported, skipped }
  if (skipped > 0) return { kind: 'allKnown', skipped }
  return { kind: 'none' }
}

export type ExportPlan =
  | { kind: 'download'; text: string; filename: string }
  /** La respuesta no trae nada que guardar. */
  | { kind: 'empty' }
  /** Llegó algo, pero no es un OPML: típicamente una página de sesión caducada. */
  | { kind: 'notOpml' }

/** Nombre fijo: el navegador ya desambigua la segunda descarga del mismo día. */
export const EXPORT_FILENAME = 'subscriptions.opml'

/**
 * Si lo que ha contestado el servidor se puede guardar como copia de las
 * suscripciones.
 *
 * Sin esta comprobación un cuerpo vacío se descargaba igual, y una página HTML
 * devuelta con 200 por un proxy que te ha caducado la sesión se guardaba con
 * extensión .opml. Las dos se descubren al querer restaurar.
 */
export function exportPlan(data: unknown): ExportPlan {
  if (typeof data !== 'string' || data.trim() === '') return { kind: 'empty' }
  if (!data.includes('<opml')) return { kind: 'notOpml' }
  return { kind: 'download', text: data, filename: EXPORT_FILENAME }
}

export interface ImportTranslators {
  t: (message: string) => string
  n: (singular: string, plural: string, count: number) => string
}

/**
 * La frase que resume la importación.
 *
 * Se arma aquí, con los traductores inyectados como en `relativeLabel`, porque
 * la versión anterior la pegaba a trozos en la vista - 'Imported' + ': ' + n +
 * ', ' + 'skipped' + ': ' + m - y eso no es traducible: ni el plural ni el
 * orden de las dos cifras son iguales en todos los idiomas.
 */
export function importNotice(outcome: ImportOutcome, tr: ImportTranslators): Notice {
  // El tono sale del resultado, no de que la petición haya ido bien: importar
  // 40 feeds es un éxito, no haber importado nada es un aviso, y los dos
  // salían del mismo rojo que "Import failed" (#174).
  if (outcome.kind === 'none') return warning(tr.t('Nothing was imported'))
  if (outcome.kind === 'allKnown') {
    return warning(tr.t('Nothing new: you were already subscribed to every feed in the file'))
  }
  const added = tr
    .n('Imported %d feed', 'Imported %d feeds', outcome.imported)
    .replace('%d', String(outcome.imported))
  if (outcome.skipped === 0) return success(added)
  const known = tr
    .n('%d was already subscribed', '%d were already subscribed', outcome.skipped)
    .replace('%d', String(outcome.skipped))
  return success(`${added}, ${known}`)
}
