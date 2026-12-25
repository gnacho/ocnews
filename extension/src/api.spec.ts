import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

const { httpAuthenticated } = vi.hoisted(() => ({
  httpAuthenticated: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn()
  }
}))

vi.mock('@opencloud-eu/web-pkg', () => ({
  useClientService: () => ({ httpAuthenticated })
}))

import type { Selection } from './api'
import { assertJson, useNewsApi } from './api'

const BASE = '/index.php/apps/news/api/v1-3'

function lastGetUrl() {
  return httpAuthenticated.get.mock.calls.at(-1)?.[0] as string
}

function queryOf(url: string) {
  return Object.fromEntries(new URL(url, 'http://host').searchParams.entries())
}

// The stub used to carry no headers at all, which is exactly why a response
// that was not JSON could sail through unnoticed.
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

beforeEach(() => {
  vi.clearAllMocks()
  httpAuthenticated.get.mockResolvedValue({ data: {}, headers: JSON_HEADERS })
  httpAuthenticated.post.mockResolvedValue({ data: {}, headers: JSON_HEADERS })
  httpAuthenticated.put.mockResolvedValue({ data: {}, headers: JSON_HEADERS })
  httpAuthenticated.delete.mockResolvedValue({ data: {}, headers: JSON_HEADERS })
})

describe('every call goes through the news API prefix', () => {
  it('prefixes reads, writes and deletes', async () => {
    const api = useNewsApi()
    await api.folders()
    expect(lastGetUrl()).toBe(`${BASE}/folders`)

    await api.markRead(7)
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/items/7/read`, {})

    await api.deleteFeed(3)
    expect(httpAuthenticated.delete).toHaveBeenLastCalledWith(`${BASE}/feeds/3`)
  })
})

describe('items()', () => {
  it('maps every selection kind to the API type number', async () => {
    const api = useNewsApi()
    const cases = [
      { sel: { kind: 'all' as const }, type: '3' },
      { sel: { kind: 'starred' as const }, type: '2' },
      { sel: { kind: 'podcasts' as const }, type: '3' },
      { sel: { kind: 'feed' as const, id: 4 }, type: '0' },
      { sel: { kind: 'folder' as const, id: 9 }, type: '1' }
    ]
    for (const { sel, type } of cases) {
      await api.items(sel, {})
      expect(queryOf(lastGetUrl()).type).toBe(type)
    }
  })

  it('sends the id only for feeds and folders', async () => {
    const api = useNewsApi()
    await api.items({ kind: 'feed', id: 4 }, {})
    expect(queryOf(lastGetUrl()).id).toBe('4')

    await api.items({ kind: 'folder', id: 9 }, {})
    expect(queryOf(lastGetUrl()).id).toBe('9')

    await api.items({ kind: 'all' }, {})
    expect(queryOf(lastGetUrl()).id).toBeUndefined()
  })

  it('defaults to unread, no limit and newest first', async () => {
    const api = useNewsApi()
    await api.items({ kind: 'all' }, {})
    expect(queryOf(lastGetUrl())).toEqual({
      type: '3',
      readState: 'unread',
      getRead: 'false',
      batchSize: '-1',
      oldestFirst: 'false'
    })
  })

  it('passes the offset and the explicit options', async () => {
    const api = useNewsApi()
    await api.items(
      { kind: 'starred' },
      { readState: 'all', batchSize: 50, oldestFirst: true, offset: 100 }
    )
    expect(queryOf(lastGetUrl())).toEqual({
      type: '2',
      readState: 'all',
      getRead: 'true',
      batchSize: '50',
      oldestFirst: 'true',
      offset: '100'
    })
  })

  it('leaves the offset out when there is no cursor', async () => {
    // The view passes `offset: append ? cursor.value : undefined`, so the key
    // is present and undefined on a first load. It must not travel as the
    // string "undefined".
    const api = useNewsApi()
    await api.items({ kind: 'all' }, { batchSize: 50, offset: undefined })
    expect(queryOf(lastGetUrl())).toEqual({
      type: '3',
      readState: 'unread',
      getRead: 'false',
      batchSize: '50',
      oldestFirst: 'false'
    })
  })

  it('returns the body it received', async () => {
    const api = useNewsApi()
    httpAuthenticated.get.mockResolvedValue({ data: { items: [{ id: 1 }] }, headers: JSON_HEADERS })
    await expect(api.items({ kind: 'all' }, {})).resolves.toEqual({ items: [{ id: 1 }] })
  })
})

describe('search()', () => {
  it('defaults to read and unread items with a batch of 100', async () => {
    const api = useNewsApi()
    await api.search('cafe', { kind: 'all' })
    expect(lastGetUrl()).toContain(`${BASE}/items/search`)
    expect(queryOf(lastGetUrl())).toEqual({
      type: '3',
      query: 'cafe',
      readState: 'all',
      getRead: 'true',
      batchSize: '100',
      oldestFirst: 'false'
    })
  })

  it('keeps an empty query and overrides the options', async () => {
    const api = useNewsApi()
    await api.search('', { kind: 'all' }, { readState: 'unread', batchSize: 5, oldestFirst: true })
    expect(queryOf(lastGetUrl())).toEqual({
      type: '3',
      query: '',
      readState: 'unread',
      getRead: 'false',
      batchSize: '5',
      oldestFirst: 'true'
    })
  })
})

describe('writes carry the payload the API expects', () => {
  it('sends the newest item when marking a whole list as read', async () => {
    const api = useNewsApi()
    await api.markAllRead(42)
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/items/read`, { newestItemId: 42 })

    await api.markFeedRead(2, 41)
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/feeds/2/read`, { newestItemId: 41 })

    await api.markFolderRead(8, 40)
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/folders/8/read`, { newestItemId: 40 })
  })

  it('sends explicit ids as itemIds, the key the API reads', async () => {
    // Used where no server-side scope exists (starred, podcasts). The backend
    // accepts `itemIds` or `items`; sending the wrong name is a silent no-op,
    // since it answers 204 for an empty list.
    const api = useNewsApi()
    await api.markReadMultiple([30, 28])
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/items/read/multiple`, {
      itemIds: [30, 28]
    })
  })

  it('adds a feed with its folder and credentials', async () => {
    const api = useNewsApi()
    await api.addFeed('https://example.test/rss', 5, 'user', 'secret')
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/feeds`, {
      url: 'https://example.test/rss',
      folderId: 5,
      username: 'user',
      password: 'secret'
    })
  })

  it('moves a feed to the root with a null folder', async () => {
    const api = useNewsApi()
    await api.moveFeed(6, null)
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/feeds/6/move`, { folderId: null })
  })
})

describe('responses that wrap the payload', () => {
  it('reads the rules out of the /api/me/rules body', async () => {
    const api = useNewsApi()
    httpAuthenticated.get.mockResolvedValue({ data: { rules: { markRead: true } } })
    await expect(api.myRules()).resolves.toEqual({ markRead: true })

    httpAuthenticated.put.mockResolvedValue({ data: { rules: { markRead: false } } })
    await expect(api.updateMyRules({ markRead: false } as never)).resolves.toEqual({ markRead: false })
  })

  it('returns the share token of a shared item', async () => {
    const api = useNewsApi()
    httpAuthenticated.post.mockResolvedValue({ data: { share: { token: 'abc', url: '/s/abc' } } })
    await expect(api.shareItem(11)).resolves.toEqual({ share: { token: 'abc', url: '/s/abc' } })
    expect(httpAuthenticated.post).toHaveBeenLastCalledWith(`${BASE}/items/11/share`, {})
  })
})

// #107 / ocapps#161: `getRead` is the News spec's "include the read ones too",
// so it cannot ask for the read articles on their own. The extension sends the
// three-state `readState`, and keeps sending `getRead` next to it so an ocapps
// that predates the parameter still answers what it answers today instead of
// ignoring it and listing everything.
describe('read state', () => {
  it.each([
    ['unread', 'false'],
    ['read', 'true'],
    ['all', 'true']
  ] as const)('sends readState=%s with getRead=%s alongside', async (readState, getRead) => {
    const api = useNewsApi()
    await api.items({ kind: 'all' }, { readState })
    const q = queryOf(lastGetUrl())
    expect(q.readState).toBe(readState)
    expect(q.getRead).toBe(getRead)
  })

  it('asks the search for the read ones too', async () => {
    const api = useNewsApi()
    await api.search('cafe', { kind: 'all' }, { readState: 'read' })
    expect(queryOf(lastGetUrl())).toMatchObject({ readState: 'read', getRead: 'true' })
  })

  it('asks a saved search for the read ones too', async () => {
    const api = useNewsApi()
    await api.savedSearchItems(7, { readState: 'read' })
    expect(lastGetUrl()).toContain(`${BASE}/searches/7/items`)
    expect(queryOf(lastGetUrl())).toMatchObject({ readState: 'read', getRead: 'true' })
  })

  it('carries the cursor of the previous page so a search can be paginated', async () => {
    // Without it the second page is the first page again, so everything past
    // the first batch is unreachable (#176).
    const api = useNewsApi()
    await api.search('cafe', { kind: 'all' }, { batchSize: 50, offset: 940 })
    expect(queryOf(lastGetUrl())).toMatchObject({ batchSize: '50', offset: '940' })
  })

  it('carries the cursor for a saved search too', async () => {
    const api = useNewsApi()
    await api.savedSearchItems(7, { offset: 940 })
    expect(queryOf(lastGetUrl())).toMatchObject({ offset: '940' })
  })

  it('searches where the user is looking, not the whole account', async () => {
    // The header kept saying "Tech" over results from every feed, because the
    // scoping the server supports was simply never sent (#179).
    const api = useNewsApi()
    await api.search('cafe', { kind: 'feed', id: 12 })
    expect(queryOf(lastGetUrl())).toMatchObject({ type: '0', id: '12' })

    await api.search('cafe', { kind: 'folder', id: 3 })
    expect(queryOf(lastGetUrl())).toMatchObject({ type: '1', id: '3' })

    await api.search('cafe', { kind: 'starred' })
    expect(queryOf(lastGetUrl())).toMatchObject({ type: '2' })

    await api.search('cafe', { kind: 'all' })
    expect(queryOf(lastGetUrl())).toMatchObject({ type: '3' })
  })

  it('sends an id only for the scopes that have one', async () => {
    // type 2 and 3 are the scope by themselves; an id alongside them is a
    // parameter the server has to ignore.
    const api = useNewsApi()
    await api.search('cafe', { kind: 'starred' })
    expect(queryOf(lastGetUrl())).not.toHaveProperty('id')
    await api.search('cafe', { kind: 'all' })
    expect(queryOf(lastGetUrl())).not.toHaveProperty('id')
  })

  it('maps the selection the same way for the list and for the search', async () => {
    // One mapping, not two: the list had it inline and the search had none.
    const api = useNewsApi()
    const scopeOf = async (call: () => Promise<unknown>) => {
      await call()
      const q = queryOf(lastGetUrl()) as Record<string, string>
      return { type: q.type, id: q.id }
    }
    for (const sel of [
      { kind: 'feed', id: 12 },
      { kind: 'folder', id: 3 },
      { kind: 'starred' },
      { kind: 'all' }
    ] as Selection[]) {
      expect(await scopeOf(() => api.search('cafe', sel))).toEqual(
        await scopeOf(() => api.items(sel, {}))
      )
    }
  })

  it('sends no cursor for the first page', async () => {
    const api = useNewsApi()
    await api.search('cafe', { kind: 'all' })
    expect(queryOf(lastGetUrl())).not.toHaveProperty('offset')
    await api.savedSearchItems(7)
    expect(queryOf(lastGetUrl())).not.toHaveProperty('offset')
  })
})

describe('a request that is not proxied is reported, not swallowed', () => {
  // The web UI answers 200 with its own index.html when the API route has no
  // location block. axios hands that back as a string rather than failing.
  const HTML = '<!DOCTYPE html><html><body>OpenCloud</body></html>'
  const HTML_HEADERS = { 'content-type': 'text/html; charset=utf-8' }

  it('names the route and the proxy when a read is misrouted', async () => {
    httpAuthenticated.get.mockResolvedValue({ data: HTML, headers: HTML_HEADERS })
    const api = useNewsApi()

    await expect(api.folders()).rejects.toThrow(/not proxied/)
    await expect(api.folders()).rejects.toThrow(`${BASE}/folders`)
    await expect(api.folders()).rejects.toThrow(/text\/html/)
  })

  it('does not let a misrouted write look like a success', async () => {
    httpAuthenticated.post.mockResolvedValue({ data: HTML, headers: HTML_HEADERS })
    const api = useNewsApi()

    await expect(api.markRead(7)).rejects.toThrow(/not proxied/)
  })

  it('accepts the empty body of a 204', () => {
    // Deletions and "mark all read" answer 204 with no body and no content
    // type: there is nothing to misread, so it must not be flagged.
    expect(() => assertJson('/x', '', undefined)).not.toThrow()
    expect(() => assertJson('/x', '', {})).not.toThrow()
    expect(() => assertJson('/x', null, undefined)).not.toThrow()
    expect(() => assertJson('/x', undefined, undefined)).not.toThrow()
    expect(() => assertJson('/x', '   ', undefined)).not.toThrow()
  })

  it('accepts JSON however the headers are shaped', () => {
    // A plain object in the tests, an AxiosHeaders instance at runtime.
    expect(() => assertJson('/x', { ok: true }, JSON_HEADERS)).not.toThrow()
    expect(() => assertJson('/x', { ok: true }, { 'Content-Type': 'application/json' })).not.toThrow()
    expect(() =>
      assertJson('/x', { ok: true }, { get: (n: string) => (n === 'content-type' ? 'application/json' : null) })
    ).not.toThrow()
  })

  it('leaves the OPML export alone', async () => {
    // It bypasses the JSON helpers on purpose, with responseType text.
    httpAuthenticated.get.mockResolvedValue({ data: '<opml/>', headers: { 'content-type': 'text/x-opml' } })
    const api = useNewsApi()

    await expect(api.exportOpml()).resolves.toMatchObject({ data: '<opml/>' })
  })
})

describe('the misrouting message points somewhere real', () => {
  // The first version of this message named deploy/README.md, copied over from
  // a sibling repo where that file exists. It does not exist here, so the one
  // message whose job is to say where to look said it wrong (gnacho/ocnews#114).
  it('names a file that is actually in the repository', () => {
    let message = ''
    try {
      assertJson('/x', '<html></html>', { 'content-type': 'text/html' })
    } catch (e) {
      message = (e as Error).message
    }

    const named = message.match(/see ([^)]+)\)/)?.[1]
    expect(named).toBeTruthy()
    expect(existsSync(resolve(__dirname, '../..', named as string))).toBe(true)
  })
})
