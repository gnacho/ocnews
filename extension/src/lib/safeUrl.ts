// Links in an article come from the feed author. Vue binds :href verbatim, so
// a `javascript:` URL in <link> would run in the OpenCloud page on click.
// Only absolute http(s) URLs are let through; anything else becomes undefined
// (no href rendered, nothing opened).
export function safeWebUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  try {
    const u = new URL(raw.trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : undefined
  } catch {
    return undefined
  }
}
