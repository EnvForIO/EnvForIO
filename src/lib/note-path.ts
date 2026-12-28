/**
 * Paths of notes: they start at the notes folder and are written with `/`.
 */

/** The folder a path is in, '' at the top. */
export const folderOf = (path: string): string =>
  path.slice(0, Math.max(path.lastIndexOf('/'), 0))

/** The last part of a path, a note's without `.md`. */
export const noteName = (path: string): string =>
  path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')

/** Whether `path` is `folder` or in it. */
export const isWithin = (path: string, folder: string): boolean =>
  folder === '' || path === folder || path.startsWith(`${folder}/`)

/** `path` after what was at `from` went to `to`. */
export const movedPath = (path: string, from: string, to: string): string =>
  isWithin(path, from) ? to + path.slice(from.length) : path
