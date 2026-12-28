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
import { groupsOf } from './groups'

export interface Placed {
  id: string
  x: number // the centre is at 0, 0
  y: number
  r: number
}

// d3-force's own type leaves x and y open; here they are always set.
interface Node extends Omit<SimulationNodeDatum, 'x' | 'y'>, Placed {
  distance: number // from the centre, where it would like to be
  group: string | undefined
}

const STEPS = 300 // d3-force has cooled down by then
const NEAREST = 105
const FARTHEST = 330
const LABEL_ROOM = 22 // around each circle, for a line of text
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const TOGETHER = 0.11 // how firmly a group is held together

const SMALLEST = 4
const LARGEST = 28
const CENTRE = 20 // at least

/**
 * By a gentle power of the citations: 10 gives 7, 1,000 gives 12, 10,000
 * gives 16 and 100,000 gives 23. With the area itself for the citations, a
 * few famous papers would hide all the others.
 */
export const radiusOf = (cited: number): number =>
  Math.min(LARGEST, SMALLEST + 1.9 * Math.max(0, cited) ** 0.2)

/** Pulls each paper towards the middle of its group. */
function together(nodes: Node[]) {
  const groups = new Map<string, Node[]>()
  for (const node of nodes)
    if (node.group)
      groups.set(node.group, [...(groups.get(node.group) ?? []), node])
  return (alpha: number) => {
    for (const members of groups.values()) {
      const x = members.reduce((sum, n) => sum + n.x, 0) / members.length
      const y = members.reduce((sum, n) => sum + n.y, 0) / members.length
      for (const node of members) {
        node.vx = (node.vx ?? 0) + (x - node.x) * TOGETHER * alpha
        node.vy = (node.vy ?? 0) + (y - node.y) * TOGETHER * alpha
      }
    }
  }
}

export function layoutMap(content: MapContent): Placed[] {
  const { centre, near, links } = content
  const groups = groupsOf(content)
  const nodes: Node[] = [
    {
      id: centre.workId,
      r: Math.max(CENTRE, radiusOf(centre.cited)),
      distance: 0,
      group: undefined,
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
        group: groups.get(paper.workId),
        x: distance * Math.cos(angle),
        y: distance * Math.sin(angle),
      }
    }),
  ]
  const groupOf = (id: string) => groups.get(id)
  const lines: (SimulationLinkDatum<Node> & {
    weight: number
    inGroup: boolean
  })[] = links.map(({ a, b, weight }) => ({
    source: a,
    target: b,
    weight,
    inGroup: groupOf(a) !== undefined && groupOf(a) === groupOf(b),
  }))

  forceSimulation(nodes)
    .force(
      'links',
      forceLink<Node, (typeof lines)[number]>(lines)
        .id(node => node.id)
        .distance(line => 55 + 70 * (1 - line.weight))
        // A line between two groups must not pull them into each other.
        .strength(line => (line.inGroup ? 0.2 + 0.4 * line.weight : 0.03))
    )
    .force('apart', forceManyBody<Node>().strength(-300).distanceMax(360))
    .force('groups', together(nodes))
    .force(
      'closeness',
      forceRadial<Node>(node => node.distance, 0, 0).strength(0.3)
    )
    .force(
      'room',
      forceCollide<Node>(node => node.r + LABEL_ROOM).iterations(4)
    )
    .stop()
    .tick(STEPS)

  return nodes.map(({ id, x, y, r }) => ({ id, x, y, r }))
}
