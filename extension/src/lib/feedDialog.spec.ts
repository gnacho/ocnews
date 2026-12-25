import { describe, expect, it } from 'vitest'

import { filterForm, loadDialog, retentionDays, rulesForm, scraperForm } from './feedDialog'

describe('loadDialog', () => {
  it('opens with what the server said', async () => {
    const result = await loadDialog(
      () => Promise.resolve({ retentionDays: 365 }),
      (res) => res.retentionDays
    )
    expect(result).toEqual({ kind: 'open', form: 365 })
  })

  it('does not open when the load failed', async () => {
    // #145: the dialog used to open anyway, showing the default as if it were
    // the current configuration, and saving wrote it over the real one.
    const boom = new Error('network')
    const result = await loadDialog(
      () => Promise.reject(boom),
      () => 0
    )
    expect(result).toEqual({ kind: 'failed', error: boom })
  })

  it('reports the error it was given so the message can be translated', async () => {
    const apiErr = { response: { status: 500, data: { message: 'boom' } } }
    const result = await loadDialog(
      () => Promise.reject(apiErr),
      () => ''
    )
    expect(result).toMatchObject({ kind: 'failed', error: apiErr })
  })

  it('treats a throwing mapper as a failed load, not as an open dialog', async () => {
    // A payload shaped unexpectedly must not reach the form half-built.
    const result = await loadDialog(
      () => Promise.resolve(null as unknown as { a: { b: string } }),
      (res) => res.a.b
    )
    expect(result.kind).toBe('failed')
  })

  it('carries a falsy form through instead of calling it a failure', async () => {
    // 0 days and an empty selector are legitimate values, not absences.
    expect(await loadDialog(() => Promise.resolve(0), (n) => n)).toEqual({ kind: 'open', form: 0 })
    expect(await loadDialog(() => Promise.resolve(''), (s) => s)).toEqual({ kind: 'open', form: '' })
  })
})

describe('retentionDays', () => {
  it('keeps a value the server accepts', () => {
    expect(retentionDays(30)).toBe(30)
    expect(retentionDays(0)).toBe(0)
    expect(retentionDays(3650)).toBe(3650)
  })

  it('clamps to the range the backend validates', () => {
    // body.RetentionDays < 0 || > 3650 is a 422.
    expect(retentionDays(-5)).toBe(0)
    expect(retentionDays(99999)).toBe(3650)
  })

  it('rounds, because the field is an int64 on the wire', () => {
    // 3.5 used to be sent as a decimal and came back as 422 invalid_body.
    expect(retentionDays(3.5)).toBe(4)
    expect(retentionDays(3.4)).toBe(3)
  })

  it('falls back to the server default for a value that is not a number', () => {
    expect(retentionDays(Number.NaN)).toBe(0)
    expect(retentionDays(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe('scraperForm', () => {
  it('takes the selector', () => {
    expect(scraperForm({ scraperSelector: 'article.body' })).toBe('article.body')
  })

  it('empties a missing or null one', () => {
    expect(scraperForm({})).toBe('')
    expect(scraperForm({ scraperSelector: null })).toBe('')
  })
})

describe('filterForm', () => {
  it('takes the three fields', () => {
    expect(
      filterForm({ filter: { titleKeywords: 'a', bodyKeywords: 'b', urlKeywords: 'c' } })
    ).toEqual({ titleKeywords: 'a', bodyKeywords: 'b', urlKeywords: 'c' })
  })

  it('does not mix the fields up', () => {
    // Three strings of the same type next to each other: a swap reads fine.
    const form = filterForm({ filter: { titleKeywords: 'title', bodyKeywords: 'body', urlKeywords: 'url' } })
    expect(form.titleKeywords).toBe('title')
    expect(form.bodyKeywords).toBe('body')
    expect(form.urlKeywords).toBe('url')
  })

  it('empties whichever field is absent, keeping the others', () => {
    expect(filterForm({ filter: { bodyKeywords: 'b' } })).toEqual({
      titleKeywords: '',
      bodyKeywords: 'b',
      urlKeywords: ''
    })
  })

  it('gives three empty fields when there is no filter at all', () => {
    expect(filterForm({})).toEqual({ titleKeywords: '', bodyKeywords: '', urlKeywords: '' })
    expect(filterForm({ filter: null })).toEqual({
      titleKeywords: '',
      bodyKeywords: '',
      urlKeywords: ''
    })
  })
})

describe('rulesForm', () => {
  it('takes both rules', () => {
    expect(rulesForm({ rules: { block: 'spam', keep: 'rust' } })).toEqual({
      block: 'spam',
      keep: 'rust'
    })
  })

  it('does not swap block for keep', () => {
    // Inverting these makes the app discard what the user wanted to keep.
    const form = rulesForm({ rules: { block: 'ads', keep: 'kernel' } })
    expect(form.block).toBe('ads')
    expect(form.keep).toBe('kernel')
  })

  it('empties what is missing', () => {
    expect(rulesForm({ rules: { keep: 'rust' } })).toEqual({ block: '', keep: 'rust' })
    expect(rulesForm({})).toEqual({ block: '', keep: '' })
  })
})
