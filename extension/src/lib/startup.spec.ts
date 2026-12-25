import { describe, expect, it, vi } from 'vitest'

import { runStep, startupMessage } from './startup'

const text = {
  sidebar: (e: unknown) => 'Could not load folders/feeds: ' + (e as Error).message,
  settings: (e: unknown) => 'Could not load your settings: ' + (e as Error).message
}

const ok = { kind: 'ok' } as const
const failed = (message: string) => ({ kind: 'failed', error: new Error(message) }) as const

describe('runStep', () => {
  it('reports a step that worked', async () => {
    expect(await runStep(() => Promise.resolve('whatever'))).toEqual({ kind: 'ok' })
  })

  it('keeps the error instead of letting it cut the startup short', async () => {
    // loadSettings used to swallow its own failure, so the startup could not
    // tell that the theme on screen was not the user's (#170).
    const result = await runStep(() => Promise.reject(new Error('HTTP 503')))
    expect(result).toEqual({ kind: 'failed', error: new Error('HTTP 503') })
  })

  it('does not rethrow, so the next step still runs', async () => {
    const second = vi.fn(() => Promise.resolve())
    await runStep(() => Promise.reject(new Error('HTTP 503')))
    await runStep(second)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('catches a step that throws before returning a promise', async () => {
    expect(
      await runStep(() => {
        throw new Error('synchronous')
      })
    ).toEqual({ kind: 'failed', error: new Error('synchronous') })
  })
})

describe('startupMessage', () => {
  it('says nothing when everything loaded', () => {
    expect(startupMessage({ settings: ok, sidebar: ok }, text)).toBe('')
  })

  it('says the sidebar failed, because an empty one looks like a new account', () => {
    expect(startupMessage({ settings: ok, sidebar: failed('HTTP 503') }, text)).toBe(
      'Could not load folders/feeds: HTTP 503'
    )
  })

  it('says the settings failed, because the screen is not the configured one', () => {
    expect(startupMessage({ settings: failed('HTTP 503'), sidebar: ok }, text)).toBe(
      'Could not load your settings: HTTP 503'
    )
  })

  it('says one thing when both failed, not two', () => {
    // Starting with no network would otherwise stack three ways of saying the
    // same thing.
    const message = startupMessage({ settings: failed('a'), sidebar: failed('b') }, text)
    expect(message).toBe('Could not load folders/feeds: b')
    expect(message).not.toContain('settings')
  })

  it('prefers the sidebar over the settings', () => {
    // Wrong theme is cosmetic; no feeds at all is a reader with nothing to
    // read and no way to navigate.
    const seen: string[] = []
    const spy = {
      sidebar: () => {
        seen.push('sidebar')
        return 'a'
      },
      settings: () => {
        seen.push('settings')
        return 'b'
      }
    }
    startupMessage({ settings: failed('x'), sidebar: failed('y') }, spy)
    expect(seen).toEqual(['sidebar'])
  })

  it('gives each wording its own error', () => {
    expect(startupMessage({ settings: failed('from settings'), sidebar: ok }, text)).toContain(
      'from settings'
    )
    expect(startupMessage({ settings: ok, sidebar: failed('from feeds') }, text)).toContain(
      'from feeds'
    )
  })
})
