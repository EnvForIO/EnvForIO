/**
 * Where the dots of the graph rest: a force layout (d3-force) that runs to
 * its end. Each dot starts at a place worked out from its own id, so the same
 * notes always give the same picture and one note more changes little (in a
 * large graph it can move whole groups).
 *
 * All of it: what is linked gathers into groups, which in a large graph are
 * found first (`groups.ts`) and get a place each; what has no link stands in
 * rows below. Around one thing: that in the middle, the others in rings.
 *
 * Pure, and it runs in a worker for a large graph (`places.ts`).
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
import type { Placed } from '@/components/map/picture'
import { groupsOf } from './groups'

export interface ToArrange {
  dots: { id: string; links: number; step: number }[] // `step`: from the centre
  lines: { a: string; b: string }[]
  hasCentre: boolean // the first dot
}

interface Node extends Omit<SimulationNodeDatum, 'x' | 'y'>, Placed {
  step: number
  links: number
}

const SMALLEST = 5
const LARGEST = 20
const CENTRE = 13 // at least
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** The area grows with the links. */
const radiusOf = (links: number) =>
  Math.min(LARGEST, SMALLEST + 1.7 * Math.sqrt(Math.max(0, links - 1)))

/** FNV-1a, then stirred: 0..1, the same for the same text. */
function chance(text: string, salt: number): number {
  let hash = 0x811c9dc5 ^ salt
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d)
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39)
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32
}

const placed = (nodes: Node[]): Placed[] =>
  nodes.map(({ id, x, y, r }) => ({ id, x, y, r }))

export const arrange = (graph: ToArrange): Placed[] =>
  graph.hasCentre ? arrangeAround(graph) : arrangeAll(graph)

// ---------------------------------------------------------------------------
// All of it

export const FEW = 24 // so many without links have room for their names
export const MANY = 400 // from here on groups are kept apart, or all is a ball
const ROOM = 19 // px, times the root of a group's number: how far it reaches

/** For each dot the place of its group. Groups are laid out first, as large
 *  dots tied by the links between them. */
function groupSpots(dots: ToArrange['dots'], lines: ToArrange['lines']) {
  const at = new Map(dots.map((dot, i) => [dot.id, i]))
  const pairs = lines.flatMap(({ a, b }): [number, number][] => {
    const [from, to] = [at.get(a), at.get(b)]
    return from === undefined || to === undefined ? [] : [[from, to]]
  })
  const groups = groupsOf(dots.length, pairs)
  const count = new Map<number, number>()
  for (const group of groups) count.set(group, (count.get(group) ?? 0) + 1)
  const circles = [...count].map(([group, many], i) => ({
    group,
    r: ROOM * Math.sqrt(many),
    x: 40 * Math.sqrt(i) * Math.cos(i * GOLDEN_ANGLE),
    y: 40 * Math.sqrt(i) * Math.sin(i * GOLDEN_ANGLE),
  }))
  const ties = new Map<string, { source: number; target: number; n: number }>()
  for (const [a, b] of pairs) {
    const [source = 0, target = 0] = [groups[a], groups[b]].sort(
      (x = 0, y = 0) => x - y
    )
    if (source === target) continue
    const key = `${source} ${target}`
    const tie = ties.get(key) ?? { source, target, n: 0 }
    tie.n += 1
    ties.set(key, tie)
  }
  type Circle = (typeof circles)[number]
  forceSimulation(circles)
    .force(
      'ties',
      forceLink<Circle, SimulationLinkDatum<Circle> & { n: number }>([
        ...ties.values(),
      ])
        .id(circle => circle.group)
        .distance(60)
        .strength(tie => Math.min(0.3, tie.n / 100))
    )
    .force('x', forceX<Circle>(0).strength(0.05))
    .force('y', forceY<Circle>(0).strength(0.09)) // wider than high
    .force('room', forceCollide<Circle>(circle => circle.r + 14).iterations(4))
    .stop()
    .tick(300)
  const places = new Map(circles.map(circle => [circle.group, circle]))
  return groups.map(group => places.get(group))
}

function arrangeAll({ dots, lines }: ToArrange): Placed[] {
  const linked = dots.filter(dot => dot.links > 0)
  // The more there are, the smaller and closer.
  const size = Math.max(0.5, Math.min(1, Math.sqrt(90 / linked.length)))
  const spread = 30 * Math.sqrt(linked.length)
  const nodes = linked.map(({ id, links, step }): Node => {
    const [far, angle] = [Math.sqrt(chance(id, 1)), chance(id, 2) * 2 * Math.PI]
    return {
      id,
      step,
      links,
      r: radiusOf(links) * size,
      x: spread * far * Math.cos(angle),
      y: spread * far * Math.sin(angle),
    }
  })
  const isMany = nodes.length > MANY
  // Where its group is, or the middle.
  const spots = isMany ? groupSpots(linked, lines) : []
  const spot = (i: number) => spots[i] ?? { x: 0, y: 0, group: 0 }
  const groupOf = new Map(nodes.map((node, i) => [node.id, spot(i).group]))
  nodes.forEach((node, i) => {
    const near = isMany ? 0.2 : 1
    node.x = spot(i).x + node.x * near
    node.y = spot(i).y + node.y * near
  })
  // A handful has the block to itself, and all have their names.
  const room = Math.max(0, 90 - 4 * nodes.length)
  const linksById = new Map(nodes.map(node => [node.id, node.links]))
  const idOf = (end: string | number | Node | undefined) =>
    typeof end === 'object' ? end.id : String(end)
  const strengthOf = ({ source, target }: SimulationLinkDatum<Node>) => {
    const [a, b] = [idOf(source), idOf(target)]
    const fewer = Math.min(linksById.get(a) ?? 1, linksById.get(b) ?? 1)
    // A link to another group must not pull the two into one.
    return groupOf.get(a) === groupOf.get(b) ? 1 / fewer : 0.02
  }
  forceSimulation(nodes)
    .force(
      'links',
      forceLink<Node, SimulationLinkDatum<Node>>(
        lines.map(({ a, b }) => ({ source: a, target: b }))
      )
        .id(node => node.id)
        .distance(34 + 46 * (size - 0.5) + room)
        .strength(line => strengthOf(line))
    )
    .force(
      'apart',
      forceManyBody<Node>()
        // What has many links pushes harder, so that groups come apart (as in
        // ForceAtlas2, doi:10.1371/journal.pone.0098679).
        .strength(
          node =>
            (-30 - 200 * (size - 0.5) - 6 * room) *
            (isMany ? 0.6 + 0.35 * node.links : 1)
        )
        .distanceMax(isMany ? 1500 : 700)
        .theta(isMany ? 1.1 : 0.9)
    )
    // The block is wider than high.
    .force(
      'x',
      forceX<Node>((_, i) => spot(i).x).strength(isMany ? 0.14 : 0.045)
    )
    .force(
      'y',
      forceY<Node>((_, i) => spot(i).y).strength(isMany ? 0.14 : 0.07)
    )
    .force(
      'room',
      forceCollide<Node>(node => node.r + (isMany ? 2.5 : 9)).iterations(
        isMany ? 1 : 2
      )
    )
    .stop()
    .tick(isMany ? 220 : 300)

  const at = new Map(placed(nodes).map(place => [place.id, place]))
  for (const place of rowsBelow(dots, [...at.values()], size))
    at.set(place.id, place)
  return dots.flatMap(dot => at.get(dot.id) ?? [])
}

/** Those without a link would seem to belong to a group among the others. */
function rowsBelow(
  dots: ToArrange['dots'],
  linked: Placed[],
  size: number
): Placed[] {
  const loose = dots.filter(dot => dot.links === 0)
  const left = Math.min(0, ...linked.map(p => p.x - p.r))
  const right = Math.max(0, ...linked.map(p => p.x + p.r))
  const bottom = Math.max(0, ...linked.map(p => p.y + p.r))
  const isFew = loose.length <= FEW
  const [across, down] = isFew ? [150, 58] : [24, 24]
  const shape = isFew ? 0.55 : 1.5
  const inRow = Math.max(
    Math.ceil(Math.sqrt(loose.length * shape)),
    Math.floor((right - left) / across)
  )
  const start = linked.length === 0 ? 0 : bottom + 64
  return loose.map(({ id }, i) => {
    const row = Math.floor(i / inRow)
    const count = Math.min(inRow, loose.length - row * inRow)
    return {
      id,
      x: (left + right) / 2 + ((i % inRow) - (count - 1) / 2) * across,
      y: start + row * down,
      r: SMALLEST * size,
    }
  })
}

// ---------------------------------------------------------------------------
// Around one thing

const RING = 130 // px from ring to ring, at least
const ARC = 30 // px of a ring for each dot on it

function arrangeAround({ dots, lines }: ToArrange): Placed[] {
  const count = (step: number) => dots.filter(dot => dot.step === step).length
  const first = Math.max(RING, (count(1) * ARC) / (2 * Math.PI))
  const second = Math.max(first + RING, (count(2) * ARC) / (2 * Math.PI))
  const rings = [0, first, second]
  const isMany = dots.length > 400
  const nodes = dots.map(({ id, links, step }, i): Node => {
    if (i === 0) {
      const r = Math.max(CENTRE, radiusOf(links))
      return { id, step, links, r, x: 0, y: 0, fx: 0, fy: 0 }
    }
    // On a spiral, so neighbours in the list start apart from each other.
    const [far, angle] = [rings[step] ?? second, i * GOLDEN_ANGLE]
    return {
      id,
      step,
      links,
      r: radiusOf(links),
      x: far * Math.cos(angle),
      y: far * Math.sin(angle),
    }
  })
  forceSimulation(nodes)
    .force(
      'links',
      forceLink<Node, SimulationLinkDatum<Node>>(
        lines.map(({ a, b }) => ({ source: a, target: b }))
      )
        .id(node => node.id)
        .distance(70)
        .strength(0.12)
    )
    .force('apart', forceManyBody<Node>().strength(-220).distanceMax(320))
    .force(
      'rings',
      forceRadial<Node>(node => rings[node.step] ?? second, 0, 0).strength(0.5)
    )
    .force('room', forceCollide<Node>(node => node.r + 10).iterations(3))
    .stop()
    .tick(isMany ? 160 : 300)
  return placed(nodes)
}
