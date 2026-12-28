/** How strong each line of a map is beside the others. */
import type { MapLink } from '@/lib/tauri-bindings'

export interface Line extends MapLink {
  strength: number // 0..1 within this map
}

export function linesOf(links: MapLink[]): Line[] {
  // By rank: how alike the papers of a field are differs a lot between fields.
  const ranked = [...links].sort((x, y) => y.weight - x.weight)
  return ranked.map((link, i) => ({
    ...link,
    strength: ranked.length < 2 ? 1 : 1 - i / (ranked.length - 1),
  }))
}
