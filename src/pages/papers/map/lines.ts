/**
 * How a map's lines are told apart: the strong ones always show, the weak
 * ones only around the paper pointed at.
 */
import type { MapLink } from '@/lib/tauri-bindings'

export interface Line extends MapLink {
  strength: number // 0..1 within this map
  isStrong: boolean
}

const STRONG = 0.42 // the share of lines that always show

export function linesOf(links: MapLink[]): Line[] {
  // By rank: how alike the papers of a field are differs a lot between fields.
  const ranked = [...links].sort((x, y) => y.weight - x.weight)
  const seen = new Set<string>()
  return ranked.map((link, i) => {
    // A paper's strongest line stays, or it would float without a tie.
    const isFirst = !seen.has(link.a) || !seen.has(link.b)
    seen.add(link.a).add(link.b)
    return {
      ...link,
      strength: ranked.length < 2 ? 1 : 1 - i / (ranked.length - 1),
      isStrong: isFirst || i < ranked.length * STRONG,
    }
  })
}
