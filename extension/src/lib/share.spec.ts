import { describe, expect, it } from 'vitest'

import type { SharedItem } from '../api'

import {
  shareAction,
  shareMessage,
  shareOutcome,
  shareUrl,
  shareUrlFor,
  withoutShare,
  withShare
} from './share'

function entry(itemId: number, token: string): SharedItem {
  return {
    token,
    itemId,
    url: `/index.php/apps/news/api/v1-3/share/${token}`,
    title: `Item ${itemId}`,
    feedTitle: 'Feed',
    createdAt: 1700000000 + itemId
  }
}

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

describe('shareUrlFor', () => {
  const shares = [entry(7, 'aaa'), entry(9, 'bbb')]

  it('resolves the public link of an article from the inventory', () => {
    expect(shareUrlFor(shares, 9, 'https://casa.test')).toBe(
      'https://casa.test/index.php/apps/news/api/v1-3/share/bbb'
    )
  })

  // This is the hole #141 was about: reopening an article shared months ago
  // showed the share button as if it were not shared, because sharedUrl was
  // cleared on every openItem and nothing could refill it.
  it('is empty for an article that is not shared', () => {
    expect(shareUrlFor(shares, 8, 'https://casa.test')).toBe('')
  })

  it('is empty when nothing is shared', () => {
    expect(shareUrlFor([], 9, 'https://casa.test')).toBe('')
  })
})

describe('withShare', () => {
  it('puts a new share first, so the dialog shows the newest on top', () => {
    expect(withShare([entry(1, 'a')], entry(2, 'b')).map((s) => s.itemId)).toEqual([2, 1])
  })

  // Sharing is idempotent server-side: pressing twice returns the same token.
  // Inserting blindly would paint the article twice in the dialog.
  it('replaces instead of duplicating when the article is already shared', () => {
    const out = withShare([entry(1, 'a'), entry(2, 'b')], entry(2, 'b'))
    expect(out.map((s) => s.itemId)).toEqual([2, 1])
  })
})

describe('withoutShare', () => {
  it('drops the revoked article', () => {
    expect(withoutShare([entry(1, 'a'), entry(2, 'b')], 1).map((s) => s.itemId)).toEqual([2])
  })

  it('leaves the inventory alone when the article was not shared', () => {
    expect(withoutShare([entry(1, 'a')], 5).map((s) => s.itemId)).toEqual([1])
  })
})
