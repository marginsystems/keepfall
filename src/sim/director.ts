import { STEP } from './math.ts'
import type { V3 } from './math.ts'
import { drop, release, solid } from './pieces.ts'
import { graphOf, path } from './route.ts'
import type { Graph, Link } from './route.ts'
import type { Piece, SimEvent } from './types.ts'

export type Cue =
  | { on: 'reach'; z: number }
  | { on: 'stand'; piece: string }
  | { on: 'hold'; piece: string }
  | { on: 'after'; cue: string }
  | { on: 'stranded'; z: number }

export interface Trigger {
  id: string
  cue: Cue
  delay?: number
  loosen?: string[]
  drop?: string[]
  guard?: boolean
  opens?: boolean
}

interface Watch {
  at: V3
  support: number
  block: number
  holding: boolean
}

export interface Director {
  fired: Map<string, number>
  pending: Map<string, number>
  graph: Graph
  route: Link[] | null
  goal: Set<number>
  clock: number
  since: number
  from: number
  stranded: number
  triggers: Trigger[]
  index: Map<string, number>
}

export function createDirector(pieces: readonly Piece[], triggers: Trigger[], goal: string[]): Director {
  const index = new Map(pieces.map((p) => [p.id, p.index]))
  const goals = new Set<number>()
  for (const id of goal) for (const b of pieces[find(index, id)].blocks) goals.add(b.index)
  for (const t of triggers) for (const id of [...(t.loosen ?? []), ...(t.drop ?? [])]) find(index, id)
  return {
    fired: new Map(),
    pending: new Map(),
    graph: graphOf([]),
    route: null,
    goal: goals,
    clock: 0,
    since: 0,
    from: -1,
    stranded: 0,
    triggers,
    index,
  }
}

function find(index: Map<string, number>, id: string): number {
  const i = index.get(id)
  if (i === undefined) throw Error(`The level has no piece ${id}`)
  return i
}

function met(d: Director, cue: Cue, w: Watch): boolean {
  switch (cue.on) {
    case 'reach':
      return w.at.z >= cue.z
    case 'stand':
      return w.support === d.index.get(cue.piece)
    case 'hold':
      return w.holding && w.support === d.index.get(cue.piece)
    case 'after':
      return d.fired.has(cue.cue)
    case 'stranded':
      return w.at.z >= cue.z && d.stranded > 0.4
  }
}

function loosened(pieces: readonly Piece[], ids: number[]): Piece[] {
  return pieces.map((p) => {
    if (!ids.includes(p.index) || p.phase !== 'held' || !p.spec.joint) return p
    return { ...p, phase: 'loose', rate: p.spec.joint.kick ?? 0 }
  })
}

function expected(d: Director, pieces: readonly Piece[]): Piece[] {
  const ids: number[] = []
  for (const t of d.triggers)
    if (t.opens && !d.fired.has(t.id)) for (const id of t.loosen ?? []) ids.push(find(d.index, id))
  return ids.length ? loosened(pieces, ids) : [...pieces]
}

export function keepsWay(d: Director, pieces: readonly Piece[], t: Trigger, from: number): boolean {
  const gone = new Set((t.drop ?? []).map((id) => find(d.index, id)))
  const moved = loosened(
    expected(d, pieces),
    (t.loosen ?? []).map((id) => find(d.index, id)),
  )
  return path(graphOf(moved, gone), from, d.goal) !== null
}

export function survey(d: Director, pieces: readonly Piece[], from: number): void {
  d.graph = graphOf(expected(d, pieces))
  d.route = d.graph.nodes.has(from) ? path(d.graph, from, d.goal) : d.route
  d.since = 0
  d.from = from
}

export function direct(d: Director, pieces: Piece[], w: Watch, events: SimEvent[]): void {
  d.clock += STEP
  d.since += STEP
  if (d.since > 0.4 || (w.block !== d.from && w.support >= 0)) survey(d, pieces, w.block)
  const grounded = w.support >= 0 && solid(pieces[w.support])
  if (grounded && d.graph.nodes.has(w.block)) d.stranded = d.route ? 0 : d.stranded + STEP
  for (const t of d.triggers) {
    if (d.fired.has(t.id)) continue
    let wait = d.pending.get(t.id)
    if (wait === undefined) {
      if (!met(d, t.cue, w)) continue
      wait = t.delay ?? 0
    }
    wait -= STEP
    if (wait > 0) {
      d.pending.set(t.id, wait)
      continue
    }
    if (t.guard && grounded && !keepsWay(d, pieces, t, w.block)) {
      d.pending.set(t.id, 0.5)
      continue
    }
    d.pending.delete(t.id)
    d.fired.set(t.id, d.clock)
    for (const id of t.loosen ?? []) {
      const piece = pieces[find(d.index, id)]
      release(piece, events)
      if (t.cue.on === 'stranded') events.push({ type: 'rescue', piece: piece.index })
    }
    for (const id of t.drop ?? []) drop(pieces[find(d.index, id)], events)
    survey(d, pieces, w.block)
  }
}
