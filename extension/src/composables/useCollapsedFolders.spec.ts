import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  COLLAPSED_FOLDERS_KEY,
  readCollapsedFolders,
  useCollapsedFolders
} from './useCollapsedFolders'

function fakeStorage(onAccess?: () => void): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (k: string) => {
      onAccess?.()
      return data.get(k) ?? null
    },
    setItem: (k: string, v: string) => {
      onAccess?.()
      data.set(k, v)
    },
    removeItem: (k: string): void => {
      data.delete(k)
    },
    clear: (): void => data.clear(),
    key: (i: number): string | null => [...data.keys()][i] ?? null,
    get length(): number {
      return data.size
    }
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readCollapsedFolders', () => {
  it('returns nothing for empty or corrupt storage', () => {
    expect(readCollapsedFolders(null)).toEqual([])
    expect(readCollapsedFolders(undefined)).toEqual([])
    expect(readCollapsedFolders('')).toEqual([])
    expect(readCollapsedFolders('not json')).toEqual([])
    expect(readCollapsedFolders('{"a":1}')).toEqual([])
  })

  it('keeps only positive whole folder ids', () => {
    expect(readCollapsedFolders('[1, 2, "3", -4, 0, 2.5, null]')).toEqual([1, 2])
  })
})

describe('useCollapsedFolders', () => {
  it('starts empty when storage has nothing', () => {
    const { collapsed } = useCollapsedFolders()
    expect(collapsed.value).toEqual([])
  })

  it('reads what a previous session saved', () => {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, '[5, 9]')
    const { collapsed } = useCollapsedFolders()
    expect(collapsed.value).toEqual([5, 9])
  })

  it('folds and unfolds a folder, saving both changes', () => {
    const { collapsed, toggle } = useCollapsedFolders()
    toggle(3)
    expect(collapsed.value).toEqual([3])
    expect(localStorage.getItem(COLLAPSED_FOLDERS_KEY)).toBe('[3]')

    toggle(7)
    expect(collapsed.value).toEqual([3, 7])
    expect(localStorage.getItem(COLLAPSED_FOLDERS_KEY)).toBe('[3,7]')

    toggle(3)
    expect(collapsed.value).toEqual([7])
    expect(localStorage.getItem(COLLAPSED_FOLDERS_KEY)).toBe('[7]')
  })

  it('works without storage', () => {
    vi.stubGlobal('localStorage', undefined)
    const { collapsed, toggle } = useCollapsedFolders()
    expect(collapsed.value).toEqual([])
    toggle(4)
    expect(collapsed.value).toEqual([4])
  })

  it('keeps the state when storage refuses the write', () => {
    vi.stubGlobal(
      'localStorage',
      fakeStorage(() => {
        throw new Error('quota')
      })
    )
    const { collapsed, toggle } = useCollapsedFolders()
    toggle(2)
    expect(collapsed.value).toEqual([2])
  })
})
