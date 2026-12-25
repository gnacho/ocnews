import { describe, expect, it } from 'vitest'

import type { DiscoveredFeed } from '../api'

import { discoverOutcome, errorTarget, subscribeFailure } from './subscribe'

const text = { needsAuth: 'needs credentials', failed: 'could not subscribe' }

/** An error with the envelope the API actually sends. */
const apiErr = (status: number, code?: string, message?: string): unknown => ({
  response: { status, data: code ? { error: { code, message } } : {} }
})

const feed = (url: string, title = 'Site'): DiscoveredFeed => ({ url, title }) as DiscoveredFeed

describe('subscribeFailure', () => {
  it('asks for credentials when the server says the feed needs them', () => {
    expect(
      subscribeFailure(apiErr(401, 'feed_auth_required', 'este feed requiere autenticacion'), text)
    ).toEqual({ kind: 'needs-auth', message: 'este feed requiere autenticacion' })
  })

  it('asks for credentials on a discovered feed too', () => {
    // #164: the inner catch swallowed this one and showed the message of the
    // original 422 instead, so the same feed asked for credentials or not
    // depending only on whether its URL was the one the user typed.
    expect(
      subscribeFailure(apiErr(401, 'feed_auth_required', 'requiere auth'), text, {
        canDiscover: false
      })
    ).toEqual({ kind: 'needs-auth', message: 'requiere auth' })
  })

  it('falls back to its own wording when the server did not explain itself', () => {
    expect(subscribeFailure(apiErr(401, 'feed_auth_required'), text)).toEqual({
      kind: 'needs-auth',
      message: text.needsAuth
    })
  })

  it('tries discovery on a 422 for a URL the user typed', () => {
    expect(subscribeFailure(apiErr(422, 'invalid_feed_url', 'no es un feed'), text)).toEqual({
      kind: 'try-discover'
    })
  })

  it('does not discover on top of something already discovered', () => {
    // Running discovery on a URL that discovery produced leads nowhere, and
    // would hide the real reason the second add failed.
    expect(
      subscribeFailure(apiErr(422, 'invalid_feed_url', 'no es un feed'), text, {
        canDiscover: false
      })
    ).toEqual({ kind: 'failed', message: 'no es un feed' })
  })

  it('reports a feed that already exists instead of trying to discover it', () => {
    // 409, so it never took the discovery branch - but it used to be lost in
    // the discovered route, which is exactly what a retry after #164's first
    // defect produces.
    expect(
      subscribeFailure(apiErr(409, 'feed_exists', 'ya estas suscrito a este feed'), text, {
        canDiscover: false
      })
    ).toEqual({ kind: 'failed', message: 'ya estas suscrito a este feed' })
  })

  it('reports a failure that never reached the handler', () => {
    // No envelope to read: a proxy 502, a dropped connection, an HTML page.
    expect(subscribeFailure(new Error('Network Error'), text)).toEqual({
      kind: 'failed',
      message: text.failed
    })
    expect(subscribeFailure(apiErr(502), text)).toEqual({ kind: 'failed', message: text.failed })
  })

  it('discovers by default, because the typed URL is the common case', () => {
    expect(subscribeFailure(apiErr(422, 'invalid_feed_url'), text).kind).toBe('try-discover')
  })
})

describe('discoverOutcome', () => {
  it('subscribes straight away when there is exactly one', () => {
    expect(discoverOutcome([feed('https://x.test/feed.xml')], 'none')).toEqual({
      kind: 'single',
      url: 'https://x.test/feed.xml'
    })
  })

  it('asks which one when there are several', () => {
    const feeds = [feed('https://x.test/a.xml'), feed('https://x.test/b.xml')]
    expect(discoverOutcome(feeds, 'none')).toEqual({ kind: 'choose', feeds })
  })

  it('says the page has no feeds rather than falling through to a generic error', () => {
    expect(discoverOutcome([], 'that page links to no feed')).toEqual({
      kind: 'none',
      message: 'that page links to no feed'
    })
  })

  it('treats a missing list as no feeds', () => {
    // The field is optional in the response, and `undefined.length` would have
    // thrown into the catch that swallows everything.
    expect(discoverOutcome(undefined, 'none').kind).toBe('none')
    expect(discoverOutcome(null, 'none').kind).toBe('none')
  })

  it('ignores candidates with no URL, which cannot be subscribed to', () => {
    expect(discoverOutcome([feed(''), feed('https://x.test/a.xml')], 'none')).toEqual({
      kind: 'single',
      url: 'https://x.test/a.xml'
    })
    expect(discoverOutcome([feed(''), feed('   ')], 'none').kind).toBe('none')
  })

  it('does not call one candidate a choice', () => {
    // Asking the user to pick from a list of one is a dialog that can only be
    // answered one way.
    expect(discoverOutcome([feed('https://x.test/a.xml'), feed('  ')], 'none').kind).toBe('single')
  })
})

describe('errorTarget', () => {
  it('writes into the dialog while it is on screen', () => {
    expect(errorTarget(true)).toBe('dialog')
  })

  it('writes into the banner once the dialog is gone', () => {
    // addFeedError only renders inside AddFeedDialog, which is v-if'd on
    // addFeedOpen, so an error written there after closing is unreadable -
    // and failures after the feed exists are exactly those (#164).
    expect(errorTarget(false)).toBe('banner')
  })
})
