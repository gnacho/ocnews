import { describe, expect, it } from 'vitest'

import {
  EXPORT_FILENAME,
  exportPlan,
  importNotice,
  importOutcome,
  type ImportTranslators
} from './opml'

const tr: ImportTranslators = {
  t: (message) => message,
  n: (singular, plural, count) => (count === 1 ? singular : plural)
}

describe('importOutcome', () => {
  it('reports what was added, with the ones already there alongside', () => {
    expect(importOutcome({ imported: 12, skipped: 3 })).toEqual({
      kind: 'added',
      imported: 12,
      skipped: 3
    })
  })

  it('does not call a run that added nothing an import', () => {
    // #153: 'Imported: 0, skipped: 12' read like it had worked, when it means
    // the file changed nothing at all.
    expect(importOutcome({ imported: 0, skipped: 12 })).toEqual({ kind: 'allKnown', skipped: 12 })
  })

  it('has an answer for neither, which the server should not send', () => {
    expect(importOutcome({ imported: 0, skipped: 0 })).toEqual({ kind: 'none' })
  })

  it('does not trust the numbers to be whole or positive', () => {
    // They come off the wire as JSON, so they are whatever was sent.
    expect(importOutcome({ imported: -4, skipped: -1 })).toEqual({ kind: 'none' })
    expect(importOutcome({ imported: 2.7, skipped: 1.9 })).toEqual({
      kind: 'added',
      imported: 2,
      skipped: 1
    })
  })
})

describe('importNotice', () => {
  it('says how many, in the singular when it is one', () => {
    expect(importNotice(importOutcome({ imported: 1, skipped: 0 }), tr).text).toBe('Imported 1 feed')
    expect(importNotice(importOutcome({ imported: 9, skipped: 0 }), tr).text).toBe('Imported 9 feeds')
  })

  it('mentions the ones already subscribed only when there are any', () => {
    expect(importNotice(importOutcome({ imported: 9, skipped: 2 }), tr).text).toBe(
      'Imported 9 feeds, 2 were already subscribed'
    )
    expect(importNotice(importOutcome({ imported: 9, skipped: 1 }), tr).text).toBe(
      'Imported 9 feeds, 1 was already subscribed'
    )
  })

  it('says plainly that nothing changed', () => {
    expect(importNotice(importOutcome({ imported: 0, skipped: 5 }), tr).text).toBe(
      'Nothing new: you were already subscribed to every feed in the file'
    )
    expect(importNotice(importOutcome({ imported: 0, skipped: 0 }), tr).text).toBe(
      'Nothing was imported'
    )
  })

  it('puts the count in the message instead of leaving the placeholder', () => {
    // The whole reason this is not built by pasting strings together: a missed
    // replace ships '%d' to the user, and the plural is picked by the
    // translation, not by an if.
    for (const imported of [0, 1, 2, 11]) {
      for (const skipped of [0, 1, 7]) {
        const message = importNotice(importOutcome({ imported, skipped }), tr).text
        expect(message, `${imported}/${skipped}`).not.toContain('%d')
      }
    }
  })

  it('asks the translator for the plural rather than deciding it here', () => {
    const asked: Array<[string, string, number]> = []
    const spy: ImportTranslators = {
      t: (m) => m,
      n: (singular, plural, count) => {
        asked.push([singular, plural, count])
        return plural
      }
    }
    importNotice(importOutcome({ imported: 1, skipped: 1 }), spy)
    expect(asked).toEqual([
      ['Imported %d feed', 'Imported %d feeds', 1],
      ['%d was already subscribed', '%d were already subscribed', 1]
    ])
  })
})

describe('exportPlan', () => {
  const opml = '<?xml version="1.0"?><opml version="2.0"><body></body></opml>'

  it('downloads an OPML document under a fixed name', () => {
    expect(exportPlan(opml)).toEqual({
      kind: 'download',
      text: opml,
      filename: EXPORT_FILENAME
    })
    expect(EXPORT_FILENAME.endsWith('.opml')).toBe(true)
  })

  it('refuses an empty body instead of saving a file of nothing', () => {
    // #153: it was saved as subscriptions.opml, and the user finds out when
    // they try to restore from it.
    expect(exportPlan('')).toEqual({ kind: 'empty' })
    expect(exportPlan('   \n ')).toEqual({ kind: 'empty' })
  })

  it('refuses a body that is not an OPML document', () => {
    // A proxy answering 200 with a sign-in page is the realistic case.
    expect(exportPlan('<!doctype html><html><body>Sign in</body></html>')).toEqual({
      kind: 'notOpml'
    })
  })

  it('refuses anything that is not text at all', () => {
    for (const value of [undefined, null, 0, 42, {}, [], new Blob([opml])]) {
      expect(exportPlan(value), String(value)).toEqual({ kind: 'empty' })
    }
  })

  it('accepts an OPML that only declares subscriptions, with no feeds in it', () => {
    // An account with nothing subscribed still exports a valid document, and
    // that is a legitimate backup.
    expect(exportPlan(opml).kind).toBe('download')
  })
})

describe('the tone of an import', () => {
  it('calls importing feeds a success', () => {
    expect(importNotice(importOutcome({ imported: 40, skipped: 0 }), tr).tone).toBe('success')
    expect(importNotice(importOutcome({ imported: 38, skipped: 2 }), tr).tone).toBe('success')
  })

  it('calls importing nothing a warning, not a success', () => {
    // "Nothing new" is not something to celebrate, and it is not a failure
    // either: the request went through and changed nothing (#174).
    expect(importNotice(importOutcome({ imported: 0, skipped: 5 }), tr).tone).toBe('warning')
    expect(importNotice(importOutcome({ imported: 0, skipped: 0 }), tr).tone).toBe('warning')
  })

  it('never calls an import an error, because the import itself worked', () => {
    // A failed request is reported by the caller; by the time this runs the
    // subscriptions already exist (#153).
    const tones = [
      importNotice(importOutcome({ imported: 40, skipped: 0 }), tr).tone,
      importNotice(importOutcome({ imported: 0, skipped: 5 }), tr).tone,
      importNotice(importOutcome({ imported: 0, skipped: 0 }), tr).tone
    ]
    expect(tones).not.toContain('error')
  })
})
