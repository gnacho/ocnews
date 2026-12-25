import { describe, expect, it } from 'vitest'

import type { Feed, Folder } from '../api'
import { promptRequest, type PromptContext, type TextPrompt } from './textPrompt'

// Feed ids and folder ids are handed out separately, so a feed 1 and a folder 1
// coexist in almost any real account, and so do a feed 10 and a folder 10. The
// fixtures collide on purpose: without that, a lookup that ignored the
// `folder-` / `feed-` prefix and matched on the number alone would pass every
// test here. Caught by mutation - that is exactly what happened.
const folders = [
  { id: 1, name: 'Tecnologia', parentId: null },
  { id: 2, name: 'Rust', parentId: 1 },
  { id: 10, name: 'Prensa', parentId: null }
] as Folder[]

const feeds = [
  { id: 1, title: 'Phoronix' },
  { id: 10, title: 'LWN' },
  { id: 11, title: 'This Week in Rust' }
] as Feed[]

const ctx: PromptContext = { folders, feeds, searchQuery: 'rust release' }

function prompt(over: Partial<TextPrompt> & Pick<TextPrompt, 'action'>): TextPrompt {
  return { title: 'Dialog', value: 'Something', ...over }
}

describe('a blank field sends nothing', () => {
  it('refuses when there is no dialog open', () => {
    expect(promptRequest(null, ctx)).toEqual({ kind: 'none', reason: 'empty' })
  })

  it('refuses an empty value', () => {
    expect(promptRequest(prompt({ action: 'newFolder', value: '' }), ctx)).toEqual({
      kind: 'none',
      reason: 'empty'
    })
  })

  it('refuses whitespace, which a text field makes easy to submit', () => {
    expect(promptRequest(prompt({ action: 'newFolder', value: '   ' }), ctx)).toEqual({
      kind: 'none',
      reason: 'empty'
    })
    expect(promptRequest(prompt({ action: 'newFolder', value: '\t\n' }), ctx)).toEqual({
      kind: 'none',
      reason: 'empty'
    })
  })

  it('refuses before looking anything up, so a stale key cannot matter', () => {
    expect(promptRequest(prompt({ action: 'renameFeed', value: ' ', entryKey: 'feed-999' }), ctx)).toEqual({
      kind: 'none',
      reason: 'empty'
    })
  })
})

describe('new folder', () => {
  it('creates it at the top level', () => {
    expect(promptRequest(prompt({ action: 'newFolder', value: 'Prensa' }), ctx)).toEqual({
      kind: 'addFolder',
      name: 'Prensa',
      parentId: null
    })
  })

  it('trims what the user typed', () => {
    const request = promptRequest(prompt({ action: 'newFolder', value: '  Prensa  ' }), ctx)
    expect(request).toEqual({ kind: 'addFolder', name: 'Prensa', parentId: null })
  })

  it('does not need an entry key', () => {
    expect(promptRequest(prompt({ action: 'newFolder', value: 'Prensa' }), ctx).kind).toBe('addFolder')
  })
})

describe('new subfolder', () => {
  it('hangs it off the folder the dialog was opened from', () => {
    expect(
      promptRequest(prompt({ action: 'newSubfolder', value: 'Go', entryKey: 'folder-1' }), ctx)
    ).toEqual({ kind: 'addFolder', name: 'Go', parentId: 1 })
  })

  it('sends nothing when the parent folder has gone', () => {
    // It used to pass `fo?.id ?? null`, which created a top-level folder: the
    // user asked for a subfolder of something and silently got a loose one.
    // The two renames already refused in the same situation.
    expect(
      promptRequest(prompt({ action: 'newSubfolder', value: 'Go', entryKey: 'folder-99' }), ctx)
    ).toEqual({ kind: 'none', reason: 'gone' })
  })

  it('sends nothing when no folder was named at all', () => {
    expect(promptRequest(prompt({ action: 'newSubfolder', value: 'Go' }), ctx)).toEqual({
      kind: 'none',
      reason: 'gone'
    })
  })

  it('does not take a feed key for a folder key', () => {
    // Both are numbers behind a prefix; matching on the id alone would let a
    // subfolder be created under a feed.
    expect(
      promptRequest(prompt({ action: 'newSubfolder', value: 'Go', entryKey: 'feed-10' }), ctx)
    ).toEqual({ kind: 'none', reason: 'gone' })
  })
})

describe('rename feed', () => {
  it('renames the feed the dialog was opened from', () => {
    expect(
      promptRequest(prompt({ action: 'renameFeed', value: 'LWN.net', entryKey: 'feed-10' }), ctx)
    ).toEqual({ kind: 'renameFeed', feedId: 10, title: 'LWN.net' })
  })

  it('sends nothing when the feed has gone', () => {
    expect(
      promptRequest(prompt({ action: 'renameFeed', value: 'LWN.net', entryKey: 'feed-99' }), ctx)
    ).toEqual({ kind: 'none', reason: 'gone' })
  })

  it('does not take a folder key for a feed key', () => {
    expect(
      promptRequest(prompt({ action: 'renameFeed', value: 'X', entryKey: 'folder-1' }), ctx)
    ).toEqual({ kind: 'none', reason: 'gone' })
  })
})

describe('rename folder', () => {
  it('renames the folder the dialog was opened from', () => {
    expect(
      promptRequest(prompt({ action: 'renameFolder', value: 'Tech', entryKey: 'folder-1' }), ctx)
    ).toEqual({ kind: 'renameFolder', folderId: 1, name: 'Tech' })
  })

  it('renames a subfolder as readily as a root one', () => {
    expect(
      promptRequest(prompt({ action: 'renameFolder', value: 'Rust lang', entryKey: 'folder-2' }), ctx)
    ).toEqual({ kind: 'renameFolder', folderId: 2, name: 'Rust lang' })
  })

  it('sends nothing when the folder has gone', () => {
    expect(
      promptRequest(prompt({ action: 'renameFolder', value: 'Tech', entryKey: 'folder-99' }), ctx)
    ).toEqual({ kind: 'none', reason: 'gone' })
  })
})

describe('save search', () => {
  it('saves the name typed together with the query being run', () => {
    expect(promptRequest(prompt({ action: 'saveSearch', value: 'Rust releases' }), ctx)).toEqual({
      kind: 'addSearch',
      name: 'Rust releases',
      query: 'rust release'
    })
  })

  it('trims the query as well as the name', () => {
    const request = promptRequest(prompt({ action: 'saveSearch', value: ' Rust ' }), {
      ...ctx,
      searchQuery: '  rust release  '
    })
    expect(request).toEqual({ kind: 'addSearch', name: 'Rust', query: 'rust release' })
  })

  it('still saves when the query is empty, since the name is what was asked for', () => {
    // Matches the previous behaviour: the dialog only opens from the search
    // bar, and refusing here would lose the name the user just typed.
    expect(promptRequest(prompt({ action: 'saveSearch', value: 'Everything' }), { ...ctx, searchQuery: '' })).toEqual({
      kind: 'addSearch',
      name: 'Everything',
      query: ''
    })
  })

  it('is reached by name, not by being the last branch', () => {
    // The old chain ended in a bare `else`, so this action was handled by
    // position. An entry key meant for something else must not divert it.
    expect(
      promptRequest(prompt({ action: 'saveSearch', value: 'Rust releases', entryKey: 'folder-1' }), ctx).kind
    ).toBe('addSearch')
  })
})

describe('when a feed and a folder share an id', () => {
  // folder-1 and feed-1 both exist here, as do folder-10 and feed-10.

  it('renaming from a folder menu does not rename the feed of the same id', () => {
    expect(promptRequest(prompt({ action: 'renameFeed', value: 'X', entryKey: 'folder-1' }), ctx)).toEqual({
      kind: 'none',
      reason: 'gone'
    })
  })

  it('renaming from a feed menu does not rename the folder of the same id', () => {
    expect(promptRequest(prompt({ action: 'renameFolder', value: 'X', entryKey: 'feed-10' }), ctx)).toEqual({
      kind: 'none',
      reason: 'gone'
    })
  })

  it('a subfolder is not hung off the folder that shares an id with the feed clicked', () => {
    expect(promptRequest(prompt({ action: 'newSubfolder', value: 'Go', entryKey: 'feed-10' }), ctx)).toEqual({
      kind: 'none',
      reason: 'gone'
    })
  })

  it('still resolves each real key to its own entry', () => {
    expect(promptRequest(prompt({ action: 'renameFeed', value: 'X', entryKey: 'feed-1' }), ctx)).toEqual({
      kind: 'renameFeed',
      feedId: 1,
      title: 'X'
    })
    expect(promptRequest(prompt({ action: 'renameFolder', value: 'X', entryKey: 'folder-10' }), ctx)).toEqual({
      kind: 'renameFolder',
      folderId: 10,
      name: 'X'
    })
  })
})

describe('across all five actions', () => {
  const actions: TextPrompt['action'][] = [
    'newFolder',
    'newSubfolder',
    'renameFeed',
    'renameFolder',
    'saveSearch'
  ]

  it('each one sends its own request and no other', () => {
    const keyFor: Record<string, string | undefined> = {
      newSubfolder: 'folder-1',
      renameFeed: 'feed-10',
      renameFolder: 'folder-1'
    }
    const kinds = actions.map(
      (action) => promptRequest(prompt({ action, value: 'X', entryKey: keyFor[action] }), ctx).kind
    )
    expect(kinds).toEqual(['addFolder', 'addFolder', 'renameFeed', 'renameFolder', 'addSearch'])
  })

  it('none of them sends anything on a blank field', () => {
    for (const action of actions) {
      expect(promptRequest(prompt({ action, value: '' }), ctx)).toEqual({ kind: 'none', reason: 'empty' })
    }
  })

  it('the two that create do not need an existing entry; the two that rename do', () => {
    expect(promptRequest(prompt({ action: 'newFolder', value: 'X' }), ctx).kind).toBe('addFolder')
    expect(promptRequest(prompt({ action: 'saveSearch', value: 'X' }), ctx).kind).toBe('addSearch')
    expect(promptRequest(prompt({ action: 'renameFeed', value: 'X' }), ctx).kind).toBe('none')
    expect(promptRequest(prompt({ action: 'renameFolder', value: 'X' }), ctx).kind).toBe('none')
  })
})

describe('an action it does not know', () => {
  it('asks for nothing rather than falling into the last branch', () => {
    // The guard is for runtime drift as much as for the compiler: the old
    // if/else chain reached its fifth case by position, so an unknown action
    // was sent as "save search" (#129).
    const alien = prompt({ action: 'renameSearch' as TextPrompt['action'], value: 'x' })
    expect(promptRequest(alien, ctx).kind).toBe('none')
  })
})
