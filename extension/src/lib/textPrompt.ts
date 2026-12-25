import type { Feed, Folder } from '../api'

// The sidebar reuses one text dialog for five jobs: new folder, new subfolder,
// rename feed, rename folder and save search. Which call that turns into was
// decided by an if/else chain whose last branch was a plain `else`, so the
// fifth action was handled by position rather than by name - a sixth action
// added later would have silently saved a search instead.
//
// Deciding and performing are separated here. The decision is a value, which
// is what makes it checkable without an API to mock.

export type TextPromptAction =
  | 'newFolder'
  | 'newSubfolder'
  | 'renameFeed'
  | 'renameFolder'
  | 'saveSearch'

export interface TextPrompt {
  action: TextPromptAction
  title: string
  value: string
  /** NavEntry key the dialog was opened from, for the actions that need one. */
  entryKey?: string
}

/** Why nothing is going to be sent. */
export type PromptRefusal =
  /** No dialog open, or the field is blank. */
  | 'empty'
  /** The feed or folder the dialog was opened from is no longer there. */
  | 'gone'

export type PromptRequest =
  | { kind: 'addFolder'; name: string; parentId: number | null }
  | { kind: 'renameFeed'; feedId: number; title: string }
  | { kind: 'renameFolder'; folderId: number; name: string }
  | { kind: 'addSearch'; name: string; query: string }
  | { kind: 'none'; reason: PromptRefusal }

export interface PromptContext {
  folders: Folder[]
  feeds: Feed[]
  /** The query currently in the search box, saved alongside its name. */
  searchQuery: string
}

const none = (reason: PromptRefusal): PromptRequest => ({ kind: 'none', reason })

/**
 * What a confirmed dialog should send.
 *
 * Returning a description instead of calling the API keeps every branch
 * reachable from a test, including the ones that refuse.
 */
export function promptRequest(prompt: TextPrompt | null, ctx: PromptContext): PromptRequest {
  if (!prompt) return none('empty')

  const value = prompt.value.trim()
  if (value === '') return none('empty')

  const folder = ctx.folders.find((f) => `folder-${f.id}` === prompt.entryKey)
  const feed = ctx.feeds.find((f) => `feed-${f.id}` === prompt.entryKey)

  switch (prompt.action) {
    case 'newFolder':
      return { kind: 'addFolder', name: value, parentId: null }

    case 'newSubfolder':
      // Refuses when the parent has gone, as the two renames below do. It used
      // to pass `fo?.id ?? null`, which quietly created a top-level folder -
      // the user asked for a subfolder of something and got a loose one.
      return folder ? { kind: 'addFolder', name: value, parentId: folder.id } : none('gone')

    case 'renameFeed':
      return feed ? { kind: 'renameFeed', feedId: feed.id, title: value } : none('gone')

    case 'renameFolder':
      return folder ? { kind: 'renameFolder', folderId: folder.id, name: value } : none('gone')

    case 'saveSearch':
      return { kind: 'addSearch', name: value, query: ctx.searchQuery.trim() }
  }

  // Unreachable while the switch covers the union; the assignment is what makes
  // the compiler say so if a new action is added without a branch here.
  const unhandled: never = prompt.action
  return none(unhandled)
}
