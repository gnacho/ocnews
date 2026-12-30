import { useClientService } from '@opencloud-eu/web-pkg'

// News REST API v1.3 client (backend: ocnews service under the same origin)
const BASE = '/index.php/apps/news/api/v1-3'

// ReadState: which articles a listing should return. `getRead` alone could
// only say "unread" or "both", which left no way to look at what you have
// already read (ocapps#161) - and on a busy account "both" shows the same
// fifty unread rows as "unread", so the choice looked broken.
export type ReadState = 'unread' | 'read' | 'all'

export interface Folder {
  id: number
  name: string
  parentId?: number | null
}

export interface Feed {
  id: number
  url: string
  title: string
  faviconLink: string
  added: number
  folderId: number | null
  unreadCount: number
  ordering: number
  link: string
  pinned: boolean
  updateErrorCount: number
  lastUpdateError: string | null
  isPodcast: boolean
  authUser?: string // usuario Basic del feed ("" = sin auth); la contraseña nunca se expone
}

export interface Item {
  id: number
  guid: string
  guidHash: string
  url: string
  title: string
  author: string | null
  pubDate: number
  body: string
  enclosureMime: string | null
  enclosureLink: string | null
  mediaThumbnail: string | null
  feedId: number
  unread: boolean
  starred: boolean
  lastModified: number
  feedFullContent?: boolean
  clusterSize?: number
  clusterPrimaryId?: number
}

export interface FeedsResponse {
  feeds: Feed[]
  starredCount: number
  newestItemId?: number
}

export interface FeedFilter {
  feedId: number
  titleKeywords: string
  bodyKeywords: string
  urlKeywords: string
}

export interface Rules {
  block: string
  keep: string
}

export interface UserSettings {
  theme: string
  readerMaxWidth: string
  feedIntervalMin: string
  readerFont: string
  readerFontSize: string
  ntfyTopic?: string
  readerListWidth?: string
  linkHygiene?: string
  fetchFullText?: boolean
}

// type: 0 feed, 1 folder, 2 starred, 3 all
export type Selection =
  | { kind: 'all' }
  | { kind: 'starred' }
  | { kind: 'podcasts' }
  | { kind: 'feed'; id: number }
  | { kind: 'folder'; id: number }

export interface DiscoveredFeed {
  url: string
  title: string
  type: string
}

export interface SavedSearch {
  id: number
  name: string
  query: string
  createdAt: number
}

export interface AutoReadRule {
  id: number
  feedId: number
  titlePattern: string
}

/** Un artículo expuesto con URL pública (#141). */
export interface SharedItem {
  token: string
  itemId: number
  /** Ruta que devuelve el servidor; el origen se le pega con shareUrl(). */
  url: string
  title: string
  feedTitle: string
  /** Segundos epoch. */
  createdAt: number
}

// axios does not fail on a body it cannot parse: its default transform runs
// JSON.parse inside a try/catch and hands back the raw text when that throws.
// So a request that is not proxied to the service - the web UI answers 200 with
// its own index.html - used to arrive here as a *string*, and every caller that
// read a property off it got undefined, with no error anywhere. Measured in
// gnacho/ocnews#112.
function contentTypeOf(headers: unknown): string {
  if (!headers) return ''
  const h = headers as { get?: (name: string) => unknown; [key: string]: unknown }
  if (typeof h.get === 'function') return String(h.get('content-type') ?? '')
  return String(h['content-type'] ?? h['Content-Type'] ?? '')
}

export function assertJson(path: string, data: unknown, headers: unknown): void {
  // Deletions and "mark all read" answer 204 with no body and no content type.
  // There is nothing to misread there, so an empty body is fine.
  const empty = data === null || data === undefined || (typeof data === 'string' && data.trim() === '')
  if (empty) return
  if (contentTypeOf(headers).includes('json')) return
  throw new Error(
    `${path} answered ${contentTypeOf(headers) || 'an untyped response'} instead of JSON: ` +
      'the API route is not proxied to the service. The proxy block is missing (see README.md).'
  )
}

/**
 * Cómo viaja una selección en la URL.
 *
 * Estaba escrito dentro de `items` y la búsqueda no lo mandaba en absoluto, así
 * que buscar dentro de una carpeta devolvía resultados de toda la cuenta bajo
 * el nombre de la carpeta (#179). Aquí una sola vez para que los dos endpoints
 * no puedan describir ámbitos distintos.
 */
function selectionParams(sel: Selection): Record<string, string> {
  const type = sel.kind === 'feed' ? 0 : sel.kind === 'folder' ? 1 : sel.kind === 'starred' ? 2 : 3
  const params: Record<string, string> = { type: String(type) }
  if (sel.kind === 'feed' || sel.kind === 'folder') params.id = String(sel.id)
  return params
}

export function useNewsApi() {
  const client = useClientService()

  async function get(path: string, params: Record<string, string> = {}): Promise<any> {
    const usp = new URLSearchParams(params)
    const qs = usp.toString()
    const url = `${BASE}${path}${qs ? `?${qs}` : ''}`
    const { data, headers } = await client.httpAuthenticated.get(url)
    assertJson(url, data, headers)
    // The client types the response body as unknown; the callers below carry
    // the shape of each endpoint, so the value crosses the boundary here.
    return data
  }

  async function post(path: string, body?: unknown) {
    const { data, headers } = await client.httpAuthenticated.post(`${BASE}${path}`, body ?? {})
    assertJson(`${BASE}${path}`, data, headers)
  }

  return {
    client,
    folders: (): Promise<{ folders: Folder[] }> => get('/folders'),
    feeds: (): Promise<FeedsResponse> => get('/feeds'),
    items: (
      sel: Selection,
      opts: {
        batchSize?: number
        offset?: number
        readState?: ReadState
        oldestFirst?: boolean
      }
    ) => {
      const readState = opts.readState ?? 'unread'
      const params: Record<string, string> = {
        ...selectionParams(sel),
        readState,
        // getRead travels alongside, so an ocapps that predates readState
        // keeps behaving as it does today - unread, or everything - instead of
        // ignoring the parameter and listing the lot.
        getRead: String(readState !== 'unread'),
        batchSize: String(opts.batchSize ?? -1),
        oldestFirst: String(opts.oldestFirst ?? false)
      }
      if (opts.offset) params.offset = String(opts.offset)
      return get('/items', params) as Promise<{ items: Item[] }>
    },
    search: (
      query: string,
      /**
       * Dónde buscar. Obligatoria y no un opcional con valor por defecto: quien
       * llame tiene que decidir el ámbito, porque olvidarlo es volver a buscar
       * en toda la cuenta sin que nada lo diga (#179).
       */
      sel: Selection,
      opts: {
        batchSize?: number
        readState?: ReadState
        oldestFirst?: boolean
        /** Id del último resultado que ya se tiene, para la página siguiente. */
        offset?: number
      } = {}
    ) => {
      const readState = opts.readState ?? 'all'
      const params: Record<string, string> = {
        ...selectionParams(sel),
        query,
        readState,
        getRead: String(readState !== 'unread'),
        batchSize: String(opts.batchSize ?? 100),
        oldestFirst: String(opts.oldestFirst ?? false)
      }
      if (opts.offset) params.offset = String(opts.offset)
      return get('/items/search', params) as Promise<{ items: Item[] }>
    },
    markRead: (id: number) => post(`/items/${id}/read`),
    itemFull: (id: number): Promise<{ body: string }> => get(`/items/${id}/full`),
    markUnread: (id: number) => post(`/items/${id}/unread`),
    star: (id: number) => post(`/items/${id}/star`),
    unstar: (id: number) => post(`/items/${id}/unstar`),
    markAllRead: (newestItemId: number) => post('/items/read', { newestItemId }),
    // Marcado por id, para las selecciones que no tienen ámbito en el servidor
    // (destacados, podcasts): mandar ahí el de toda la cuenta marcaba leídos
    // artículos de feeds que el usuario no había abierto (#134).
    markReadMultiple: (itemIds: number[]) => post('/items/read/multiple', { itemIds }),
    markFeedRead: (feedId: number, newestItemId: number) =>
      post(`/feeds/${feedId}/read`, { newestItemId }),
    markFolderRead: (folderId: number, newestItemId: number) =>
      post(`/folders/${folderId}/read`, { newestItemId }),
    addFeed: (url: string, folderId: number | null, username = '', password = '') =>
      client.httpAuthenticated.post(`${BASE}/feeds`, { url, folderId, username, password }),
    setFeedCredentials: (feedId: number, username: string, password: string) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/credentials`, { username, password }),
    deleteFeed: (feedId: number) => client.httpAuthenticated.delete(`${BASE}/feeds/${feedId}`),
    renameFeed: (feedId: number, title: string) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/rename`, { feedTitle: title }),
    moveFeed: (feedId: number, folderId: number | null) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/move`, { folderId }),
    getFilter: (feedId: number): Promise<{ filter: FeedFilter }> => get(`/feeds/${feedId}/filter`),
    setFilter: (feedId: number, filter: Omit<FeedFilter, 'feedId'>) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/filter`, filter),
    deleteFilter: (feedId: number) =>
      client.httpAuthenticated.delete(`${BASE}/feeds/${feedId}/filter`),
    getFeedRules: (feedId: number): Promise<{ rules: Rules }> => get(`/feeds/${feedId}/rules`),
    setFeedRules: (feedId: number, rules: Rules) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/rules`, rules),
    deleteFeedRules: (feedId: number) =>
      client.httpAuthenticated.delete(`${BASE}/feeds/${feedId}/rules`),
    myRules: async (): Promise<Rules> => {
      const { data } = await client.httpAuthenticated.get('/api/me/rules')
      return (data as { rules: Rules }).rules
    },
    updateMyRules: async (rules: Rules): Promise<Rules> => {
      const { data } = await client.httpAuthenticated.put('/api/me/rules', rules)
      return (data as { rules: Rules }).rules
    },
    getRetention: (feedId: number): Promise<{ retentionDays: number }> =>
      get(`/feeds/${feedId}/retention`),
    setRetention: (feedId: number, retentionDays: number) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/retention`, { retentionDays }),
    getFeedScraper: (feedId: number): Promise<{ scraperSelector: string }> =>
      get(`/feeds/${feedId}/scraper`),
    setFeedScraper: (feedId: number, scraperSelector: string) =>
      client.httpAuthenticated.post(`${BASE}/feeds/${feedId}/scraper`, { scraperSelector }),
    mySettings: async (): Promise<UserSettings> => {
      const { data } = await client.httpAuthenticated.get('/api/me/settings')
      return data as UserSettings
    },
    updateSettings: async (patch: Partial<UserSettings>) => {
      const { data } = await client.httpAuthenticated.put('/api/me/settings', patch)
      return data as UserSettings
    },
    addFolder: (name: string, parentId?: number | null) => post('/folders', { name, parentId }),
    renameFolder: (folderId: number, name: string) =>
      client.httpAuthenticated.put(`${BASE}/folders/${folderId}`, { name }),
    deleteFolder: (folderId: number) =>
      client.httpAuthenticated.delete(`${BASE}/folders/${folderId}`),
    refresh: () => client.httpAuthenticated.post(`${BASE}/refresh`, {}),
    discover: async (url: string): Promise<{ feeds: DiscoveredFeed[] }> => {
      const usp = new URLSearchParams({ url })
      const { data } = await client.httpAuthenticated.get(`${BASE}/feeds/discover?${usp.toString()}`)
      return data as { feeds: DiscoveredFeed[] }
    },
    importOpml: async (file: File) => {
      const body = await file.text()
      return client.httpAuthenticated.post(`${BASE}/import/opml`, body, {
        headers: { 'Content-Type': 'text/xml' }
      })
    },
    exportOpml: () =>
      client.httpAuthenticated.get(`${BASE}/export/opml`, { responseType: 'text' }),
    searches: (): Promise<{ searches: SavedSearch[] }> => get('/searches'),
    addSearch: (name: string, query: string) =>
      client.httpAuthenticated.post(`${BASE}/searches`, { name, query }),
    deleteSearch: (searchId: number) =>
      client.httpAuthenticated.delete(`${BASE}/searches/${searchId}`),
    savedSearchItems: (
      searchId: number,
      opts: {
        batchSize?: number
        readState?: ReadState
        oldestFirst?: boolean
        /** Id del último resultado que ya se tiene, para la página siguiente. */
        offset?: number
      } = {}
    ): Promise<{ items: Item[] }> => {
      const readState = opts.readState ?? 'all'
      const params: Record<string, string> = {
        readState,
        getRead: String(readState !== 'unread'),
        batchSize: String(opts.batchSize ?? 100),
        oldestFirst: String(opts.oldestFirst ?? false)
      }
      if (opts.offset) params.offset = String(opts.offset)
      return get(`/searches/${searchId}/items`, params) as Promise<{ items: Item[] }>
    },
    autoRead: (): Promise<{ rules: AutoReadRule[] }> => get('/auto-read'),
    // Devuelve la regla: la lista no se recarga, porque esa segunda llamada
    // era la que convertía un alta correcta en un error (#159). El código es
    // 201 si la creó y 200 si ya existía (#161); aquí da igual, porque el
    // cuerpo es el mismo y lo que se usa es el id.
    addAutoRead: async (feedId: number, titlePattern: string): Promise<{ rule: AutoReadRule }> => {
      const url = `${BASE}/auto-read`
      const { data, headers } = await client.httpAuthenticated.post(url, { feedId, titlePattern })
      assertJson(url, data, headers)
      return data as { rule: AutoReadRule }
    },
    deleteAutoRead: (ruleId: number) =>
      client.httpAuthenticated.delete(`${BASE}/auto-read/${ruleId}`),
    shareItem: async (itemId: number): Promise<{ share: { token: string; url: string } }> => {
      const { data } = await client.httpAuthenticated.post(`${BASE}/items/${itemId}/share`, {})
      return data as { share: { token: string; url: string } }
    },
    unshareItem: (itemId: number) =>
      client.httpAuthenticated.delete(`${BASE}/items/${itemId}/share`),
    // Inventario de lo publicado (#141). Se pide UNA vez y sirve para dos cosas:
    // el diálogo de comparticiones y saber si el artículo abierto ya está
    // compartido, que antes se perdía en cada openItem.
    listShares: async (): Promise<{ shares: SharedItem[] }> => {
      const url = `${BASE}/shares`
      const { data, headers } = await client.httpAuthenticated.get(url)
      assertJson(url, data, headers)
      return data as { shares: SharedItem[] }
    }
  }
}
