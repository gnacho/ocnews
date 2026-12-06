import { describe, expect, it } from 'vitest'
import { safeWebUrl } from './safeUrl'

describe('safeWebUrl', () => {
  it('keeps http(s) links', () => {
    expect(safeWebUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeWebUrl(' http://example.com/ ')).toBe('http://example.com/')
  })
  it('drops script and local schemes', () => {
    for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '/relative', '', null, undefined]) {
      expect(safeWebUrl(bad as string)).toBeUndefined()
    }
  })
})
