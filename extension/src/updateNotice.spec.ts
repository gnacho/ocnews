// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

const auth = reactive({ accessToken: '' })
vi.mock('@opencloud-eu/web-pkg', () => ({ useAuthStore: () => auth }))

import { useUpdateNotice } from './updateNotice'

const language = ref('en')
const $gettext = (message: string, parameters: Record<string, string> = {}) =>
  (language.value === 'es' && message === 'Close' ? 'Cerrar' : message).replace(/%\{(\w+)\}/g, (_, key) => parameters[key])
const notice = { id: '1', result: 'updated', from: '0.1.9', to: '0.1.10' }
const ribbon = () => document.getElementById('ocapps-update-notice')

function answer(status: number, body: unknown = null) {
  const fetchMock = vi.fn(() => Promise.resolve({ status, json: () => Promise.resolve(body) }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function start() {
  useUpdateNotice('/base', $gettext)
  await new Promise((resolve) => setTimeout(resolve))
}

describe('the ribbon with the result of an update', () => {
  beforeEach(() => {
    auth.accessToken = 'token'
    const stored: Record<string, string> = {}
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored[key] ?? null,
      setItem: (key: string, value: string) => (stored[key] = value)
    })
  })
  afterEach(() => {
    ribbon()?.remove()
    vi.unstubAllGlobals()
  })

  it('shows a good update', async () => {
    const fetchMock = answer(200, notice)
    await start()
    expect(fetchMock).toHaveBeenCalledWith('/base/update-notice', {
      headers: { Authorization: 'Bearer token' }
    })
    expect(ribbon()?.textContent).toContain('ocapps was updated from 0.1.9 to 0.1.10.')
  })

  it('shows a rollback', async () => {
    answer(200, { ...notice, result: 'rolled_back' })
    await start()
    expect(ribbon()?.textContent).toContain('Version 0.1.9 is running again.')
  })

  it('does not come back after closing it, but a new one does', async () => {
    answer(200, notice)
    await start()
    ribbon()!.querySelector('button')!.click()
    await start()
    expect(ribbon()).toBeNull()
    answer(200, { ...notice, id: '2' })
    await start()
    expect(ribbon()).not.toBeNull()
  })

  it('appears once with several extensions', async () => {
    answer(200, notice)
    await start()
    await start()
    expect(document.querySelectorAll('#ocapps-update-notice')).toHaveLength(1)
  })

  it('shows nothing without a notice or with an older backend', async () => {
    for (const status of [204, 404]) {
      answer(status)
      await start()
      expect(ribbon()).toBeNull()
    }
  })

  it('is translated when the translations arrive later', async () => {
    answer(200, notice)
    await start()
    language.value = 'es'
    await nextTick()
    expect(ribbon()!.querySelector('button')!.textContent).toBe('Cerrar')
    language.value = 'en'
  })

  it('waits for the token', async () => {
    auth.accessToken = ''
    const fetchMock = answer(200, notice)
    await start()
    expect(fetchMock).not.toHaveBeenCalled()
    auth.accessToken = 'token'
    await nextTick()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
