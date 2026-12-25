import { describe, expect, it, vi } from 'vitest'

import { applyChange, changeNotice } from './mutation'

const detail = (e: unknown) => (e as Error).message

describe('applyChange', () => {
  it('reports done when both the change and the reload worked', async () => {
    const outcome = await applyChange(
      () => Promise.resolve('created'),
      () => Promise.resolve()
    )
    expect(outcome).toEqual({ kind: 'done', value: 'created' })
  })

  it('does not reload after a change that did not happen', async () => {
    // Reloading the sidebar because a folder could not be deleted is work done
    // to show exactly what is already on screen, and it can fail on its own,
    // which would then be reported instead of the real reason.
    const after = vi.fn(() => Promise.resolve())
    const outcome = await applyChange(() => Promise.reject(new Error('folders: 403')), after)
    expect(outcome).toEqual({ kind: 'failed', error: new Error('folders: 403') })
    expect(after).not.toHaveBeenCalled()
  })

  it('reports a failed reload as stale, not as a failed change', async () => {
    // #166: the folder and the feeds inside it were deleted and the user read
    // "Delete failed", because both calls lived in the same try.
    const outcome = await applyChange(
      () => Promise.resolve('deleted'),
      () => Promise.reject(new Error('feeds: 503'))
    )
    expect(outcome).toEqual({
      kind: 'stale',
      value: 'deleted',
      error: new Error('feeds: 503')
    })
  })

  it('carries the reload error, not the change that succeeded', async () => {
    const outcome = await applyChange(
      () => Promise.resolve(1),
      () => Promise.reject(new Error('the reload is what broke'))
    )
    expect(detail((outcome as { error: unknown }).error)).toBe('the reload is what broke')
  })

  it('hands the change result to what comes after it', async () => {
    // markAllRead needs it: a selection with nothing to mark did not change
    // anything, so there is nothing to re-read either.
    const seen: unknown[] = []
    await applyChange(
      () => Promise.resolve('none'),
      (value) => {
        seen.push(value)
        return Promise.resolve()
      }
    )
    expect(seen).toEqual(['none'])
  })

  it('runs the change exactly once', async () => {
    const change = vi.fn(() => Promise.resolve())
    await applyChange(change, () => Promise.resolve())
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('treats a falsy result as a result', async () => {
    // Most of these calls answer nothing at all, and `0` or `''` are perfectly
    // good answers from the ones that do.
    expect((await applyChange(() => Promise.resolve(undefined), () => Promise.resolve())).kind).toBe(
      'done'
    )
    expect((await applyChange(() => Promise.resolve(0), () => Promise.resolve())).kind).toBe('done')
    expect((await applyChange(() => Promise.resolve(''), () => Promise.resolve())).kind).toBe('done')
  })

  it('waits for the reload before saying it is done', async () => {
    // Reporting success while the sidebar is still loading would put the
    // "refreshed" banner on top of the old list.
    let settled = false
    const outcome = applyChange(
      () => Promise.resolve(),
      () => Promise.resolve().then(() => Promise.resolve().then(() => (settled = true)))
    )
    expect(settled).toBe(false)
    expect((await outcome).kind).toBe('done')
    expect(settled).toBe(true)
  })
})

describe('changeNotice', () => {
  const text = {
    failed: (e: unknown) => 'Delete failed: ' + detail(e),
    stale: (e: unknown) => 'Deleted, but the list is stale: ' + detail(e)
  }

  it('says nothing when there is nothing to say', () => {
    expect(changeNotice({ kind: 'done', value: 1 }, text)).toBeNull()
  })

  it('reports a change that did not happen with the server detail', () => {
    expect(changeNotice({ kind: 'failed', error: new Error('404') }, text)).toEqual({
      text: 'Delete failed: 404',
      tone: 'error'
    })
  })

  it('reports a stale screen without claiming the change failed', () => {
    expect(changeNotice({ kind: 'stale', value: 1, error: new Error('feeds: 503') }, text)).toEqual({
      text: 'Deleted, but the list is stale: feeds: 503',
      tone: 'warning'
    })
  })

  it('does not paint a stale screen the same as a failure', () => {
    // Separating the two was the whole point of #166, and then both came out
    // in the same red, which is what made users repeat the action (#174).
    const failed = changeNotice({ kind: 'failed', error: new Error('404') }, text)
    const stale = changeNotice({ kind: 'stale', value: 1, error: new Error('503') }, text)
    expect(failed?.tone).not.toBe(stale?.tone)
    expect(failed?.tone).toBe('error')
    expect(stale?.tone).toBe('warning')
  })

  it('never calls a change a success', () => {
    // Nothing here went entirely well: 'done' has nothing to say at all.
    const tones = [
      changeNotice({ kind: 'failed', error: new Error('x') }, text)?.tone,
      changeNotice({ kind: 'stale', value: 1, error: new Error('x') }, text)?.tone
    ]
    expect(tones).not.toContain('success')
  })

  it('gives each wording its own error', () => {
    // The change failing and the reload failing are different errors, and the
    // one that carries an API envelope worth reading is the first.
    const seen: string[] = []
    const spy = {
      failed: (e: unknown) => { seen.push('failed:' + detail(e)); return 'f' },
      stale: (e: unknown) => { seen.push('stale:' + detail(e)); return 's' }
    }
    changeNotice({ kind: 'failed', error: new Error('403') }, spy)
    changeNotice({ kind: 'stale', value: 1, error: new Error('503') }, spy)
    expect(seen).toEqual(['failed:403', 'stale:503'])
  })

  it('does not call either wording for a change that went through', () => {
    const spy = {
      failed: vi.fn(() => 'f'),
      stale: vi.fn(() => 's')
    }
    changeNotice({ kind: 'done', value: 1 }, spy)
    expect(spy.failed).not.toHaveBeenCalled()
    expect(spy.stale).not.toHaveBeenCalled()
  })
})
