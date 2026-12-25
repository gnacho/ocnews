import { describe, expect, it } from 'vitest'

import { isCurrentRequest } from './request'

describe('isCurrentRequest', () => {
  it('only lets the latest request decide', () => {
    expect(isCurrentRequest(3, 3)).toBe(true)
    expect(isCurrentRequest(2, 3)).toBe(false)
  })

  it('covers asking for the same thing twice while the first is in flight', () => {
    // Comparing what was asked for is not enough here: both requests are for
    // the same item, and the first to finish would decide for the other.
    let latest = 0
    const first = ++latest
    const second = ++latest
    expect(isCurrentRequest(first, latest)).toBe(false)
    expect(isCurrentRequest(second, latest)).toBe(true)
  })

  it('treats the very first request as current', () => {
    // Nothing has been asked for yet, so the counter starts at 0 and the first
    // token is 1; an off-by-one here would discard every first response.
    let latest = 0
    const token = ++latest
    expect(isCurrentRequest(token, latest)).toBe(true)
  })
})
