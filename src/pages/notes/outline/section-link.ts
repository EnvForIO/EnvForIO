/** `[[Note#Heading]]`: the link to a section, as "Copy a link" gives it. */
import { suggestNoteLinks } from '@/api/notes'
import { noteName } from '@/lib/note-path'

/** How the suggestions after `[[` write the note: only its name, unless
 *  another note has the same. */
async function nameInLink(path: string): Promise<string> {
  const name = noteName(path)
  const whole = path.replace(/\.md$/i, '')
  const found = await suggestNoteLinks('', name).catch(() => [])
  const mine = found.find(
    ({ kind, insert }) =>
      kind === 'note' && (insert === whole || whole.endsWith(`/${insert}`))
  )
  const isShared = found.filter(({ insert }) => insert === name).length > 1
  return isShared ? whole : (mine?.insert ?? name)
}

/** `heading` as the editor gives it (`linkToSection`); null when no link can
 *  lead there: then it is one to the note. */
export const sectionLink = async (
  path: string,
  heading: string | null
): Promise<string> =>
  `[[${await nameInLink(path)}${heading === null ? '' : `#${heading}`}]]`
