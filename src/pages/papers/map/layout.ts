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
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force'
import type { LibraryMap, MapLink, MapPaper } from '@/lib/tauri-bindings'

export interface Placed {
  id: string
  x: number // the centre is at 0, 0
  y: number
  r: number
}

// d3-force's own type leaves x and y open; here they are always set.
interface Node extends Omit<SimulationNodeDatum, 'x' | 'y'>, Placed {
  distance: number // from the middle, where it would like to be
}
type Line = SimulationLinkDatum<Node> & { weight: number }

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const SMALLEST = 6
const LARGEST = 24
const CENTRE = 14 // at least

/** The area grows with the papers of the library that cite this one. */
export const radiusOf = (citedHere: number): number =>
  Math.min(LARGEST, SMALLEST + 2.4 * Math.sqrt(Math.max(0, citedHere)))

/** On a spiral, so neighbours in rank start apart from each other. */
const start = (i: number, distance: number) => ({
  x: distance * Math.cos(i * GOLDEN_ANGLE),
  y: distance * Math.sin(i * GOLDEN_ANGLE),
})

const linesOf = (links: MapLink[]): Line[] =>
  links.map(link => ({ source: link.a, target: link.b, weight: link.weight }))

const placed = (nodes: Node[]): Placed[] =>
  nodes.map(({ id, x, y, r }) => ({ id, x, y, r }))

// Working it out takes half a second for 600 papers, and the Library shows the
// same map each time it is opened.
const known = new WeakMap<LibraryMap, Placed[]>()

export function layoutMap(map: LibraryMap): Placed[] {
  const places =
    known.get(map) ??
    (map.centre === null ? layoutGroups(map) : layoutAround(map))
  known.set(map, places)
  return places
}

// ---------------------------------------------------------------------------
// Around one paper

const NEAREST = 90
const FARTHEST = 350

function layoutAround({ papers, links }: LibraryMap): Placed[] {
  const nodes = papers.map((paper, i): Node => {
    if (i === 0) {
      const r = Math.max(CENTRE, radiusOf(paper.citedHere))
      return { id: paper.id, r, distance: 0, x: 0, y: 0, fx: 0, fy: 0 }
    }
    // By rank and score together: scores alone leave most at the rim.
    const rank = papers.length < 3 ? 0 : (i - 1) / (papers.length - 2)
    const far = (Math.sqrt(rank) + 1 - paper.closeness) / 2
    const distance = NEAREST + (FARTHEST - NEAREST) * far
    const r = radiusOf(paper.citedHere)
    return { id: paper.id, r, distance, ...start(i, distance) }
  })
  forceSimulation(nodes)
    .force(
      'links',
      forceLink<Node, Line>(linesOf(links))
        .id(node => node.id)
        .distance(line => 55 + 70 * (1 - line.weight))
        .strength(line => 0.12 + 0.4 * line.weight)
    )
    .force('apart', forceManyBody<Node>().strength(-260).distanceMax(320))
    .force(
      'closeness',
      forceRadial<Node>(node => node.distance, 0, 0).strength(0.35)
    )
    .force('room', forceCollide<Node>(node => node.r + 18).iterations(4))
    .stop()
    .tick(300)
  return placed(nodes)
}

// ---------------------------------------------------------------------------
// A folder

const MANY = 150 // papers, from where on they settle in fewer steps

/**
 * Papers tied to each other gather into groups. Those tied to none stand in
 * rows below, or they would lie between groups as if they belonged there.
 */
function layoutGroups({ papers, links }: LibraryMap): Placed[] {
  const isTied = new Set(links.flatMap(link => [link.a, link.b]))
  const isMany = papers.length > MANY
  // A pane shows them all at first: the more there are, the smaller.
  const size = Math.max(0.5, Math.min(1, Math.sqrt(110 / papers.length)))
  const node = (paper: MapPaper, i: number): Node => {
    const distance = 26 * Math.sqrt(i + 0.5)
    const r = radiusOf(paper.citedHere) * size
    return { id: paper.id, r, distance, ...start(i, distance) }
  }
  const tied = papers.filter(p => isTied.has(p.id)).map(node)
  forceSimulation(tied)
    .force(
      'links',
      forceLink<Node, Line>(linesOf(links))
        .id(node => node.id)
        .distance(line => 34 + 60 * (1 - line.weight))
        .strength(line => 0.15 + 0.5 * line.weight)
    )
    .force(
      'apart',
      forceManyBody<Node>()
        .strength(isMany ? -130 : -190)
        .distanceMax(isMany ? 300 : 380)
    )
    // The pane is higher than wide, with room for labels at the sides.
    .force('x', forceX<Node>(0).strength(0.1))
    .force('y', forceY<Node>(0).strength(0.045))
    .force(
      'room',
      forceCollide<Node>(node => node.r + (isMany ? 6 : 11)).iterations(2)
    )
    .stop()
    .tick(isMany ? 200 : 300)

  const alone = papers.filter(p => !isTied.has(p.id))
  const left = Math.min(0, ...tied.map(n => n.x - n.r))
  const right = Math.max(0, ...tied.map(n => n.x + n.r))
  const bottom = Math.max(0, ...tied.map(n => n.y + n.r))
  // Beside a map they are small and close: it is the map one looks at.
  const small = tied.length === 0 ? 1 : 0.6
  const gap = 2 * LARGEST * size * 0.62 * Math.sqrt(small)
  const inRow = Math.max(
    Math.ceil(Math.sqrt(alone.length * (tied.length === 0 ? 1.4 : 3))),
    Math.floor((right - left) / gap)
  )
  const rows = alone.map((paper, i): Node => {
    const row = Math.floor(i / inRow)
    const count = Math.min(inRow, alone.length - row * inRow)
    const x = (left + right) / 2 + ((i % inRow) - (count - 1) / 2) * gap
    const y = bottom + (tied.length === 0 ? 0 : 60) + row * gap
    const r = Math.min(gap / 2 - 2, radiusOf(paper.citedHere) * size * small)
    return { id: paper.id, r, distance: 0, x, y }
  })
  const at = new Map(placed([...tied, ...rows]).map(p => [p.id, p]))
  return papers.flatMap(p => at.get(p.id) ?? [])
}
