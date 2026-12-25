// The API answers errors with an envelope: a stable `code` for the client to
// act on and a `message` already translated into the user's language.
//
//   { "error": { "code": "feed_auth_required", "message": "este feed ..." } }
//
// Reading it matters because the server knows things the client cannot infer.
// A 422 covers twenty different codes - a bad password, a feed that needs
// credentials, a retention value out of range - and guessing the text from the
// status alone produced messages that were not merely vague but wrong (#124).

/** What the server said, as far as it can be trusted. */
export interface ApiError {
  /** HTTP status, when the request reached a server at all. */
  status?: number
  /** Stable identifier, for callers that need to act rather than report. */
  code?: string
  /** The server's own wording, in the user's language. */
  message?: string
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

function nonEmpty(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() !== '' ? v : undefined
}

/**
 * Pulls apart whatever a failed request threw.
 *
 * Everything is optional on purpose. The error may never have reached the Go
 * handler - a proxy 502, a dropped connection, an HTML error page - and in
 * that case there is no envelope to read and the caller falls back.
 */
export function readApiError(e: unknown): ApiError {
  if (!isRecord(e)) return {}

  const response = isRecord(e.response) ? e.response : undefined
  const status = typeof response?.status === 'number' ? response.status : undefined

  // These two narrowings are for the compiler, not for safety at runtime: the
  // optional chaining below already returns undefined for a string body, a
  // number or null. Without them the body is `unknown` and reading `.error`
  // off it is a type error, so the alternative is an `as` cast - which would
  // be asserting a shape rather than checking it.
  const data = isRecord(response?.data) ? response.data : undefined
  const envelope = isRecord(data?.error) ? data.error : undefined

  return {
    ...(status === undefined ? {} : { status }),
    ...(nonEmpty(envelope?.code) === undefined ? {} : { code: nonEmpty(envelope?.code) }),
    ...(nonEmpty(envelope?.message) === undefined ? {} : { message: nonEmpty(envelope?.message) })
  }
}

/**
 * The detail appended after a caller's own description of what failed, as in
 * `'Could not save settings: ' + apiErrorDetail(e)`.
 *
 * Prefers the server's message, since it is specific and already translated.
 * Falls back to the status, which is at least diagnostic, and then to whatever
 * the transport said - "Network Error" is more use than nothing.
 */
export function apiErrorDetail(e: unknown): string {
  const { status, message } = readApiError(e)
  if (message) return message
  if (status !== undefined) return `HTTP ${status}`

  const transport = isRecord(e) ? nonEmpty(e.message) : undefined
  return transport ?? String(e)
}

/**
 * A complete message for a caller that has no prefix of its own, with a local
 * fallback for when the server did not explain itself.
 *
 * The fallback is not decoration: it is what the user sees when the request
 * died before reaching the handler.
 */
export function apiErrorMessage(e: unknown, fallback: string): string {
  return readApiError(e).message ?? fallback
}

/** Whether the server named this particular failure. */
export function isApiErrorCode(e: unknown, code: string): boolean {
  return readApiError(e).code === code
}
