import type { Plan } from './planner.ts'

export type Impact = { roots: string[]; affected: string[]; links: [string, string][] }

// A preview explores every downstream edge. Live review includes only changed
// cards and dependencies for which a previous approval used an older version.
export function impact(
  plan: Plan,
  states: Record<string, string>,
  source?: string,
  changedInputs: readonly (readonly [string, string])[] = [],
): Impact {
  const { cards } = plan
  const ids = cards.map((card) => card.id)
  const links: Impact['links'] = []
  const touched = new Set<string>()
  const affected = new Set<string>()
  const changed = (id: string) => states[id] === 'draft' || states[id] === 'stale'

  if (source !== undefined) {
    if (ids.includes(source)) touched.add(source)
    // Set iteration visits newly added children once, including shared branches.
    for (const from of touched) {
      for (const card of cards) {
        if (!card.depends.includes(from)) continue
        touched.add(card.id)
        affected.add(card.id)
        links.push([from, card.id])
      }
    }
  } else {
    for (const { id, depends } of cards) {
      if (!changed(id)) continue
      touched.add(id)
      for (const from of depends) {
        if (!changed(from) && !changedInputs.some(([a, b]) => a === from && b === id)) continue
        touched.add(from)
        affected.add(id)
        links.push([from, id])
      }
    }
  }

  return {
    roots: ids.filter((id) => touched.has(id) && !affected.has(id)),
    affected: ids.filter((id) => affected.has(id)),
    links,
  }
}

export function impactRole(trace: Impact | undefined, id: string) {
  if (!trace?.roots.length) return undefined
  if (trace.roots.includes(id)) return 'root'
  if (!trace.affected.includes(id)) return 'unrelated'
  const direct = trace.links.some(([from, to]) => to === id && trace.roots.includes(from))
  return direct ? 'direct' : 'indirect'
}

export function linkRole(trace: Impact | undefined, from: string, to: string) {
  if (!trace?.roots.length) return undefined
  if (!trace.links.some(([a, b]) => a === from && b === to)) return 'unrelated'
  return trace.roots.includes(from) ? 'direct' : 'indirect'
}
