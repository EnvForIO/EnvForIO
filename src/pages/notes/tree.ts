/**
 * The notes folder as rows to draw: folders first, then notes, each sorted
 * as people count ("Note 2" before "Note 10"), and what is in closed folders
 * left out.
 */
import { folderOf, noteName } from '@/lib/note-path'
import type { NoteTree } from '@/lib/tauri-bindings'

export interface TreeRow {
  path: string
  name: string
  depth: number // 0 at the top
  isFolder: boolean
}

type Children = Map<string, TreeRow[]> // by the folder's path

const order = new Intl.Collator(undefined, { numeric: true })

export function childrenByFolder(tree: NoteTree): Children {
  const children: Children = new Map([['', []]])
  const add = (path: string, isFolder: boolean) => {
    const parent = folderOf(path)
    const row = {
      path,
      name: noteName(path),
      depth: parent === '' ? 0 : parent.split('/').length,
      isFolder,
    }
    const siblings = children.get(parent)
    if (siblings) siblings.push(row)
    else children.set(parent, [row])
  }
  tree.folders.forEach(path => add(path, true))
  tree.notes.forEach(path => add(path, false))
  for (const rows of children.values())
    rows.sort(
      (a, b) =>
        Number(b.isFolder) - Number(a.isFolder) || order.compare(a.name, b.name)
    )
  return children
}

export function visibleRows(
  children: Children,
  openFolders: ReadonlySet<string>
): TreeRow[] {
  const rows: TreeRow[] = []
  const add = (folder: string) => {
    for (const row of children.get(folder) ?? []) {
      rows.push(row)
      if (row.isFolder && openFolders.has(row.path)) add(row.path)
    }
  }
  add('')
  return rows
}

/** The folders to open so that `path` shows. */
export function foldersAbove(path: string): string[] {
  const above: string[] = []
  for (let folder = folderOf(path); folder !== ''; folder = folderOf(folder))
    above.push(folder)
  return above
}
