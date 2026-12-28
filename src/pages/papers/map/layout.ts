/**
 * Where the papers of a map rest. A force layout (d3-force) from fixed
 * starting places that runs to its end at once, so the same map always
 * looks the same. How papers get there is the business of `scene.ts`.
 */
import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceRadial,
  forceSimulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force'
import type { MapContent } from '@/lib/tauri-bindings'

export interface Placed {
  id: string
  x: number // the centre is at 0, 0
  y: number
  r: number
}

// d3-force's own type leaves x and y open; here they are always set.
interface Node extends Omit<SimulationNodeDatum, 'x' | 'y'>, Placed {
  distance: number // from the centre, where it would like to be
}

const STEPS = 300 // d3-force has cooled down by then
const NEAREST = 90
const FARTHEST = 350
const LABEL_ROOM = 18 // around each circle, for a line of text
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

const SMALLEST = 4
const LARGEST = 28
const CENTRE = 13 // at least

/**
 * By a gentle power of the citations: 10 gives 7, 1,000 gives 12, 10,000
 * gives 16 and 100,000 gives 23. With the area itself for the citations, a
 * few famous papers would hide all the others.
 */
export const radiusOf = (cited: number): number =>
  Math.min(LARGEST, SMALLEST + 1.9 * Math.max(0, cited) ** 0.2)

export function layoutMap({ centre, near, links }: MapContent): Placed[] {
  const nodes: Node[] = [
    {
      id: centre.workId,
      r: Math.max(CENTRE, radiusOf(centre.cited)),
      distance: 0,
      x: 0,
      y: 0,
      fx: 0,
      fy: 0,
    },
    ...near.map(({ paper, closeness }, i) => {
      // By rank and score together: scores alone leave most at the rim.
      const rank = near.length < 2 ? 0 : i / (near.length - 1)
      const far = (Math.sqrt(rank) + 1 - closeness) / 2
      const distance = NEAREST + (FARTHEST - NEAREST) * far
      const angle = i * GOLDEN_ANGLE // spreads neighbours in rank apart
      return {
        id: paper.workId,
        r: radiusOf(paper.cited),
        distance,
        x: distance * Math.cos(angle),
        y: distance * Math.sin(angle),
      }
    }),
  ]
  const lines: (SimulationLinkDatum<Node> & { weight: number })[] = links.map(
    link => ({ source: link.a, target: link.b, weight: link.weight })
  )

  forceSimulation(nodes)
    .force(
      'links',
      forceLink<Node, (typeof lines)[number]>(lines)
        .id(node => node.id)
        .distance(line => 55 + 70 * (1 - line.weight))
        .strength(line => 0.12 + 0.4 * line.weight)
    )
    .force('apart', forceManyBody<Node>().strength(-260).distanceMax(320))
    .force(
      'closeness',
      forceRadial<Node>(node => node.distance, 0, 0).strength(0.35)
    )
    .force(
      'room',
      forceCollide<Node>(node => node.r + LABEL_ROOM).iterations(4)
    )
    .stop()
    .tick(STEPS)

  return nodes.map(({ id, x, y, r }) => ({ id, x, y, r }))
}
