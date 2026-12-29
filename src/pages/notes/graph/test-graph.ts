/** Made-up graphs for the tests of this folder. */
import type { LinkTarget, NotesGraph } from '@/lib/tauri-bindings'

const TARGETS: Record<string, (rest: string) => LinkTarget> = {
  note: path => ({ type: 'Note', path }),
  idea: id => ({ type: 'Idea', id: Number(id) }),
  paper: id => ({ type: 'Paper', id: Number(id) }),
  zotero: key => ({ type: 'ZoteroItem', key }),
  run: id => ({ type: 'Run', id: Number(id) }),
  missing: name => ({ type: 'Missing', path: `${name}.md` }),
}

/** From "a/One > Two": without a kind they are notes, "idea:1" is one. */
export function graphOf(alone: string[], links: string[]): NotesGraph {
  const idOf = (text: string) => (text.includes(':') ? text : `note:${text}.md`)
  const pairs = links.map(link => link.split(' > ').map(idOf))
  const ids = [...new Set([...alone.map(idOf), ...pairs.flat()])]
  return {
    nodes: ids.map(id => {
      const [kind = '', rest = ''] = id.split(':')
      const target = (TARGETS[kind] ?? TARGETS.note)?.(rest)
      if (!target) throw new Error(id)
      const name = rest.split('/').pop()?.replace('.md', '') ?? ''
      return { id, target, name: kind === 'note' ? name : `${kind} ${name}` }
    }),
    links: pairs.map(([a = '', b = '']) => [ids.indexOf(a), ids.indexOf(b)]),
  }
}
