import { describe, expect, it } from 'vitest'

import { credentialsRequest, passwordHint } from './credentials'

describe('credentialsRequest', () => {
  it('saves what was typed', () => {
    expect(credentialsRequest({ username: 'nacho', password: 'hunter2' })).toEqual({
      kind: 'save',
      username: 'nacho',
      password: 'hunter2'
    })
  })

  it('refuses an empty username', () => {
    // The backend answers 422 invalid_credentials for a username-less save
    // that is not the removal case, so this is caught before the request.
    expect(credentialsRequest({ username: '', password: 'hunter2' })).toEqual({
      kind: 'invalid',
      reason: 'username-required'
    })
  })

  it('refuses a username that is only spaces', () => {
    expect(credentialsRequest({ username: '   ', password: 'x' })).toMatchObject({
      kind: 'invalid'
    })
  })

  it('trims the username', () => {
    expect(credentialsRequest({ username: '  nacho  ', password: 'x' })).toMatchObject({
      username: 'nacho'
    })
  })

  it('does not trim the password', () => {
    // Spaces can be part of a password. Trimming it would lock the user out
    // of their own feed with no explanation.
    expect(credentialsRequest({ username: 'nacho', password: '  pass  ' })).toMatchObject({
      password: '  pass  '
    })
    expect(credentialsRequest({ username: 'nacho', password: ' ' })).toMatchObject({
      password: ' '
    })
  })

  it('sends a blank password blank rather than inventing one', () => {
    // The field always opens blank because the API never returns the stored
    // password. The server reads blank as "unchanged" when there is one; what
    // happens when there is not is #147, and it is told beforehand by
    // passwordHint rather than patched here.
    expect(credentialsRequest({ username: 'nacho', password: '' })).toEqual({
      kind: 'save',
      username: 'nacho',
      password: ''
    })
  })
})

describe('passwordHint', () => {
  it('promises to keep the current password only when there is one', () => {
    expect(passwordHint(true)).toBe('keeps-current')
  })

  it('says no password will be sent when none is stored', () => {
    // The dialog used to show "Leave the password empty to keep the current
    // one." in both cases, which is false half the time.
    expect(passwordHint(false)).toBe('sends-none')
  })
})
