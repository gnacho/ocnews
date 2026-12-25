import { describe, expect, it } from 'vitest'

import { shareAction, shareMessage, shareOutcome, shareUrl } from './share'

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

describe('shareOutcome', () => {
  const url = 'https://cloud.test/share/abc'

  it('says it is copied when it is', () => {
    expect(shareOutcome({ url, copied: true })).toEqual({ kind: 'copied' })
  })

  it('hands the link over when copying failed', () => {
    // #140: it used to say "Share link copied" regardless, and the URL is
    // rendered nowhere else, so the article was public and its address
    // unreachable from the interface.
    expect(shareOutcome({ url, copied: false })).toEqual({ kind: 'manual', url })
  })

  it('never claims a copy that did not happen', () => {
    for (const copied of [true, false]) {
      const notice = shareOutcome({ url, copied })
      expect(notice.kind === 'copied').toBe(copied)
    }
  })

  it('carries the url it was given, not a rebuilt one', () => {
    const odd = 'https://cloud.test/apps/news/api/v1/share/a-b_c'
    expect(shareOutcome({ url: odd, copied: false })).toEqual({ kind: 'manual', url: odd })
  })
})

describe('shareMessage', () => {
  const tr = {
    copied: () => 'Share link copied',
    manual: (url: string) => 'Share link: ' + url
  }

  it('calls a copied link a success, which used to come out red', () => {
    // Sharing is a toggle, so a user who read the red as a failure and pressed
    // again unshared the link they had just pasted somewhere (#174).
    expect(shareMessage({ kind: 'copied' }, tr)).toEqual({
      text: 'Share link copied',
      tone: 'success'
    })
  })

  it('calls a link that could not be copied a warning', () => {
    // The article is public either way; what failed is the clipboard, and the
    // link is in the message because it is shown nowhere else (#140).
    expect(shareMessage({ kind: 'manual', url: 'https://casa.test/share/abc' }, tr)).toEqual({
      text: 'Share link: https://casa.test/share/abc',
      tone: 'warning'
    })
  })

  it('never calls sharing an error, because the article is already public', () => {
    const tones = [
      shareMessage({ kind: 'copied' }, tr).tone,
      shareMessage({ kind: 'manual', url: 'u' }, tr).tone
    ]
    expect(tones).not.toContain('error')
  })

  it('carries the url into the wording only when it is needed', () => {
    const seen: string[] = []
    const spy = {
      copied: () => { seen.push('copied'); return 'c' },
      manual: (url: string) => { seen.push('manual:' + url); return 'm' }
    }
    shareMessage({ kind: 'copied' }, spy)
    shareMessage({ kind: 'manual', url: 'https://casa.test/share/abc' }, spy)
    expect(seen).toEqual(['copied', 'manual:https://casa.test/share/abc'])
  })
})
