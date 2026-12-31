/**
 * Links to a heading of a note, and notes that are named without a link.
 * What changes a note here changes one place in it, in Rust, by the rules by
 * which typed text is saved; the windows then follow by themselves.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { LinkSuggestion } from '@/components/note-editor'
import {
  commands,
  unwrapResult,
  type HeadingChange,
  type LinkedMention,
  type MentionPlace,
} from '@/lib/tauri-bindings'
import { afterTyping, unlinkedKey } from './notes'
import { sectionPath } from '@/lib/note-path'

/** What to offer for `[[Name#part`; null when the name is none of a note. */
export async function suggestHeadings(
  from: string,
  search: string
): Promise<LinkSuggestion[] | null> {
  // The note itself, or one beside it, may have a heading just typed.
  const found = await afterTyping(() =>
    commands.suggestNoteHeadings(from, search)
  )
  const name = search.slice(0, search.indexOf('#')).trim()
  return (
    found &&
    found.map(({ words, level, above, insert }) => ({
      label: words,
      about: sectionPath(...above.split('#')),
      insert: `${name}#${insert}`,
      kind: 'heading',
      level,
    }))
  )
}

export const countHeadingLinks = async (path: string, change: HeadingChange) =>
  unwrapResult(
    await afterTyping(() => commands.countHeadingLinks(path, change))
  )

export const updateHeadingLinks = async (path: string, change: HeadingChange) =>
  unwrapResult(
    await afterTyping(() => commands.updateHeadingLinks(path, change))
  )

/** Sentences that name the note at `path` without a link, `most` of them.
 *  Looked for in every note, so only while the list is in sight. */
export const useUnlinkedMentions = (
  path: string,
  most: number,
  isInSight: boolean
) =>
  useQuery({
    queryKey: unlinkedKey(path, most),
    queryFn: () => commands.listUnlinkedMentions(path, most),
    enabled: isInSight,
    placeholderData: (last, query) =>
      query?.queryKey[3] === path ? keepPreviousData(last) : undefined,
  })

/** Makes the words at `place` in the note `other` a link to `path`. */
export const linkMention = async (
  other: string,
  place: MentionPlace,
  path: string
) =>
  unwrapResult(
    await afterTyping(() => commands.linkMention(other, place, path))
  )

export const unlinkMention = async (linked: LinkedMention) =>
  unwrapResult(await afterTyping(() => commands.unlinkMention(linked)))
