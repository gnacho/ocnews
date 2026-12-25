import type { Feed, Folder, SavedSearch } from '../api'

import { isCurrentRequest } from './request'

// La barra lateral la escribían DOS funciones - la recarga entera y el
// refresco de contadores tras leer o destacar - y ninguna llevaba token, así
// que mandaba la respuesta que llegaba la última. Leyendo con j el contador se
// quedaba en el valor de un artículo atrás, y "marcar todo como leído" bajaba
// a 0 para volver a subir solo cuando aterrizaba un refresco anterior (#172).
//
// El reloj vive aquí dentro y no en la vista a propósito: con un token por
// función, el caso de la resurrección no se arregla, porque los dos que
// compiten son funciones distintas escribiendo el mismo estado.

/** Lo que hace falta del cliente para poblar la barra lateral. */
export interface SidebarApi {
  feeds(): Promise<{ feeds: Feed[]; starredCount: number }>
  folders(): Promise<{ folders: Folder[] }>
  searches(): Promise<{ searches: SavedSearch[] }>
}

/** Lo que cambia tras leer o destacar un artículo. */
export interface CountsPatch {
  feeds: Feed[]
  starredCount: number
}

/** Todo lo que pinta la barra lateral. */
export interface SidebarPatch extends CountsPatch {
  folders: Folder[]
  searches: SavedSearch[]
}

export interface SidebarLoad {
  /** Barra lateral completa. `null` si otra carga la ha adelantado. */
  all(): Promise<SidebarPatch | null>
  /** Solo los contadores. `null` si otra carga la ha adelantado. */
  counts(): Promise<CountsPatch | null>
}

/**
 * Cargador de la barra lateral con un único reloj para las dos entradas.
 *
 * Devolver `null` en vez de aplicar es la diferencia con un `if` en la vista:
 * una respuesta vieja no tiene nada que decir sobre el estado, y quien llama no
 * puede olvidarse de comprobarlo porque no recibe datos que escribir.
 *
 * Los fallos se propagan: la recarga entera los necesita para informar del
 * arranque (#170) y de un cambio a medias (#166). Pedir de nuevo invalida lo
 * que estuviera en vuelo aunque la nueva petición falle, que es lo correcto:
 * mejor un contador congelado que uno resucitado.
 */
export function createSidebarLoad(api: SidebarApi): SidebarLoad {
  let latest = 0
  return {
    async all() {
      const token = ++latest
      const [f, fd, ss] = await Promise.all([api.feeds(), api.folders(), api.searches()])
      if (!isCurrentRequest(token, latest)) return null
      return {
        feeds: f.feeds,
        starredCount: f.starredCount,
        folders: fd.folders,
        searches: ss.searches
      }
    },
    async counts() {
      const token = ++latest
      const f = await api.feeds()
      if (!isCurrentRequest(token, latest)) return null
      return { feeds: f.feeds, starredCount: f.starredCount }
    }
  }
}
