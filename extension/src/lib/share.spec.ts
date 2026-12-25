import { describe, expect, it } from 'vitest'

import { shareAction, shareNotice, shareUrl } from './share'

describe('shareAction', () => {
  it('shares when there is no link yet', () => {
    expect(shareAction({ hasItem: true, sharedUrl: '' })).toEqual({ kind: 'share' })
  })

  it('revokes when there is one', () => {
    expect(shareAction({ hasItem: true, sharedUrl: 'https://cloud.test/share/abc' })).toEqual({
      kind: 'unshare'
    })
  })

  it('does nothing with no article open', () => {
    expect(shareAction({ hasItem: false, sharedUrl: '' })).toEqual({ kind: 'none' })
    expect(shareAction({ hasItem: false, sharedUrl: 'https://cloud.test/share/abc' })).toEqual({
      kind: 'none'
    })
  })
})

describe('shareUrl', () => {
  const origin = 'https://cloud.test'

  it('puts the origin in front of the path the server returned', () => {
    expect(shareUrl(origin, '/apps/news/api/v1/share/abc')).toBe(
      'https://cloud.test/apps/news/api/v1/share/abc'
    )
  })

  it('does not double the slash when the origin carries one', () => {
    expect(shareUrl('https://cloud.test/', '/share/abc')).toBe('https://cloud.test/share/abc')
  })

  it('adds the slash when the path has none', () => {
    expect(shareUrl(origin, 'share/abc')).toBe('https://cloud.test/share/abc')
  })

  it('leaves an absolute URL alone', () => {
    // Concatenating would give https://cloud.testhttps://cloud.test/... which
    // is a silent failure and unpleasant to track down.
    expect(shareUrl(origin, 'https://elsewhere.test/share/abc')).toBe('https://elsewhere.test/share/abc')
    expect(shareUrl(origin, 'HTTP://elsewhere.test/share/abc')).toBe('HTTP://elsewhere.test/share/abc')
  })

  it('gives back the origin for an empty path', () => {
    expect(shareUrl(origin, '')).toBe(origin)
  })
})

describe('shareNotice', () => {
  const url = 'https://cloud.test/share/abc'

  it('says it is copied when it is', () => {
    expect(shareNotice({ url, copied: true })).toEqual({ kind: 'copied' })
  })

  it('hands the link over when copying failed', () => {
    // #140: it used to say "Share link copied" regardless, and the URL is
    // rendered nowhere else, so the article was public and its address
    // unreachable from the interface.
    expect(shareNotice({ url, copied: false })).toEqual({ kind: 'manual', url })
  })

  it('never claims a copy that did not happen', () => {
    for (const copied of [true, false]) {
      const notice = shareNotice({ url, copied })
      expect(notice.kind === 'copied').toBe(copied)
    }
  })

  it('carries the url it was given, not a rebuilt one', () => {
    const odd = 'https://cloud.test/apps/news/api/v1/share/a-b_c'
    expect(shareNotice({ url: odd, copied: false })).toEqual({ kind: 'manual', url: odd })
  })
})
