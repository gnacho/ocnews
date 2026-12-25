import { describe, expect, it } from 'vitest'

import { apiErrorDetail, apiErrorMessage, isApiErrorCode, readApiError } from './apiError'

/** An axios rejection carrying the envelope the Go backend writes. */
function apiError(status: number, code: string, message: string) {
  return {
    message: `Request failed with status code ${status}`,
    response: { status, data: { error: { code, message } } }
  }
}

describe('readApiError', () => {
  it('reads the status, code and message the backend sent', () => {
    expect(readApiError(apiError(422, 'feed_auth_required', 'este feed requiere autenticación'))).toEqual({
      status: 422,
      code: 'feed_auth_required',
      message: 'este feed requiere autenticación'
    })
  })

  it('still reports the status when there is no envelope', () => {
    // A proxy 502, or any error that never reached the Go handler.
    expect(readApiError({ message: 'Request failed', response: { status: 502 } })).toEqual({ status: 502 })
  })

  it('ignores a body that is not the envelope', () => {
    // An HTML error page comes through as a string, not an object.
    expect(readApiError({ response: { status: 500, data: '<html>oops</html>' } })).toEqual({ status: 500 })
  })

  it('ignores an envelope with the wrong shape', () => {
    expect(readApiError({ response: { status: 500, data: { error: 'boom' } } })).toEqual({ status: 500 })
  })

  it('ignores code and message that are not strings', () => {
    const e = { response: { status: 422, data: { error: { code: 7, message: { text: 'x' } } } } }
    expect(readApiError(e)).toEqual({ status: 422 })
  })

  it('treats an empty message as absent, so the caller can fall back', () => {
    const e = { response: { status: 422, data: { error: { code: '', message: '   ' } } } }
    expect(readApiError(e)).toEqual({ status: 422 })
  })

  it('survives being handed something that is not an error at all', () => {
    expect(readApiError(undefined)).toEqual({})
    expect(readApiError(null)).toEqual({})
    expect(readApiError('a string')).toEqual({})
    expect(readApiError(42)).toEqual({})
  })

  it('survives a null body, which typeof calls an object', () => {
    expect(readApiError({ response: { status: 500, data: null } })).toEqual({ status: 500 })
  })

  it('does not invent a status from a non-numeric one', () => {
    expect(readApiError({ response: { status: '422' } })).toEqual({})
  })
})

describe('apiErrorDetail', () => {
  it('says what the server said', () => {
    // The whole point of #124: this used to return "HTTP 422" and drop a
    // message the server had already translated for this user.
    expect(apiErrorDetail(apiError(422, 'invalid_retention', 'retención no válida (0-3650 días)'))).toBe(
      'retención no válida (0-3650 días)'
    )
  })

  it('falls back to the status when the server did not explain itself', () => {
    expect(apiErrorDetail({ response: { status: 502 } })).toBe('HTTP 502')
  })

  it('reports a transport failure, which has no status at all', () => {
    // Server unreachable: no response, so the status branch cannot help and
    // "Network Error" is the only useful thing there is.
    expect(apiErrorDetail({ message: 'Network Error' })).toBe('Network Error')
  })

  it('stringifies anything else rather than showing nothing', () => {
    expect(apiErrorDetail('plain string failure')).toBe('plain string failure')
    expect(apiErrorDetail(undefined)).toBe('undefined')
  })

  it('prefers the server message over the status', () => {
    const e = apiError(409, 'folder_exists', 'ya existe una carpeta con ese nombre')
    expect(apiErrorDetail(e)).toBe('ya existe una carpeta con ese nombre')
    expect(apiErrorDetail(e)).not.toContain('409')
  })

  it('prefers the server message over axios own wording', () => {
    const e = apiError(422, 'invalid_url', 'url no válida')
    expect(apiErrorDetail(e)).toBe('url no válida')
    expect(apiErrorDetail(e)).not.toContain('Request failed')
  })
})

describe('apiErrorMessage', () => {
  it('uses the server message when there is one', () => {
    expect(apiErrorMessage(apiError(422, 'invalid_credentials', 'credenciales no válidas'), 'Could not save')).toBe(
      'credenciales no válidas'
    )
  })

  it('no longer answers a wrong password with "Feed not readable"', () => {
    // This was the worst case in #124: the old helper decided from the status
    // alone, so saving bad credentials - a 422 - was reported as the feed
    // being unreadable, sending the user to check the URL instead of the
    // password they had just typed.
    const detail = apiErrorMessage(
      apiError(422, 'invalid_credentials', 'credenciales no válidas'),
      'Could not save credentials'
    )
    expect(detail).not.toBe('Feed not readable')
    expect(detail).toBe('credenciales no válidas')
  })

  it('no longer answers a duplicate folder with "Already subscribed"', () => {
    const detail = apiErrorMessage(apiError(409, 'folder_exists', 'ya existe una carpeta con ese nombre'), 'Could not create folder')
    expect(detail).not.toBe('Already subscribed')
    expect(detail).toBe('ya existe una carpeta con ese nombre')
  })

  it('falls back when the request never reached the handler', () => {
    // There is no envelope to read here, and the fallback is the only thing
    // standing between the user and a blank error.
    expect(apiErrorMessage({ response: { status: 502 } }, 'Could not subscribe')).toBe('Could not subscribe')
    expect(apiErrorMessage({ message: 'Network Error' }, 'Could not subscribe')).toBe('Could not subscribe')
    expect(apiErrorMessage(undefined, 'Could not subscribe')).toBe('Could not subscribe')
  })

  it('falls back on an empty server message rather than showing blank', () => {
    const e = { response: { status: 422, data: { error: { code: 'x', message: '' } } } }
    expect(apiErrorMessage(e, 'Could not save')).toBe('Could not save')
  })
})

describe('isApiErrorCode', () => {
  it('recognises the code the server named', () => {
    // subscribeFeed acts on this one: it opens the credential fields.
    expect(isApiErrorCode(apiError(422, 'feed_auth_required', 'needs auth'), 'feed_auth_required')).toBe(true)
  })

  it('does not match a different code with the same status', () => {
    // Both are 422, which is exactly why the status is not enough.
    expect(isApiErrorCode(apiError(422, 'invalid_url', 'url no válida'), 'feed_auth_required')).toBe(false)
  })

  it('is false when there is no envelope', () => {
    expect(isApiErrorCode({ response: { status: 422 } }, 'feed_auth_required')).toBe(false)
    expect(isApiErrorCode(undefined, 'feed_auth_required')).toBe(false)
  })
})
