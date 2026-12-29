import { ref } from 'vue'

// The folders the user has folded in the sidebar, kept across reloads.
//
// The ids live in localStorage, the same way the list width does: folding a
// folder is a view preference, not account data, so it must not add a field to
// the settings endpoint. Anything that is not a positive whole number is
// dropped on read, because a corrupt entry must not hide a folder that exists.
export const COLLAPSED_FOLDERS_KEY = 'ocnews:collapsedFolders'

/** Reads the folded folder ids from storage, keeping only whole folder ids. */
export function readCollapsedFolders(raw: string | null | undefined): number[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((v): v is number => Number.isInteger(v) && v > 0)
  } catch {
    return []
  }
}

export function useCollapsedFolders() {
  const collapsed = ref<number[]>(readCollapsedFolders(readStorage()))

  function readStorage(): string | null {
    try {
      return localStorage.getItem(COLLAPSED_FOLDERS_KEY)
    } catch {
      // No storage inside the iframe: folders start expanded.
      return null
    }
  }

  function save() {
    try {
      localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(collapsed.value))
    } catch {
      /* no storage */
    }
  }

  function toggle(id: number) {
    collapsed.value = collapsed.value.includes(id)
      ? collapsed.value.filter((x) => x !== id)
      : [...collapsed.value, id]
    save()
  }

  return { collapsed, toggle }
}
