// Los cuatro diálogos por feed (filtro, reglas, scraper, retención) cargaban su
// valor actual y se abrían pasara lo que pasara. Si la carga fallaba, el
// formulario se quedaba en su valor por defecto y el diálogo lo enseñaba como si
// fuera la configuración real; pulsar Guardar la borraba (#145).

/** Lo que hay que hacer tras intentar cargar la configuración de un diálogo. */
export type DialogLoad<T> =
  /** Se tiene el valor real: se puede abrir con él. */
  | { kind: 'open'; form: T }
  /**
   * La carga falló: no hay nada cierto que enseñar.
   *
   * No se abre, porque abrir con un aviso no arregla nada - Guardar seguiría
   * escribiendo el valor por defecto encima del que había.
   */
  | { kind: 'failed'; error: unknown }

/**
 * Carga la configuración de un diálogo por feed.
 *
 * @param load  la llamada a la API.
 * @param toForm  cómo se convierte la respuesta en el formulario.
 */
export async function loadDialog<R, T>(
  load: () => Promise<R>,
  toForm: (res: R) => T
): Promise<DialogLoad<T>> {
  try {
    return { kind: 'open', form: toForm(await load()) }
  } catch (error) {
    return { kind: 'failed', error }
  }
}

/** Días de retención tal y como los acepta el servidor. */
export function retentionDays(raw: number): number {
  // El campo es int64 en la API: un 3.5 escrito a mano se iba como decimal y
  // volvía como 422 invalid_body, que no dice nada al que lo escribió.
  if (!Number.isFinite(raw)) return 0
  return Math.max(0, Math.min(3650, Math.round(raw)))
}

/** El selector del scraper, que el servidor puede devolver vacío o ausente. */
export function scraperForm(res: { scraperSelector?: string | null }): string {
  return res.scraperSelector ?? ''
}

export type FilterForm = { titleKeywords: string; bodyKeywords: string; urlKeywords: string }

/** Las palabras clave del filtro, campo a campo. */
export function filterForm(res: { filter?: Partial<FilterForm> | null }): FilterForm {
  return {
    titleKeywords: res.filter?.titleKeywords ?? '',
    bodyKeywords: res.filter?.bodyKeywords ?? '',
    urlKeywords: res.filter?.urlKeywords ?? ''
  }
}

export type RulesForm = { block: string; keep: string }

/** Las reglas de bloqueo y conservación. */
export function rulesForm(res: { rules?: Partial<RulesForm> | null }): RulesForm {
  return { block: res.rules?.block ?? '', keep: res.rules?.keep ?? '' }
}
