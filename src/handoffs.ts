import { assigned, count, current, recordNeedsReview, statuses, type Board } from './flow.ts'
import type { Capability } from './capabilities.ts'

export type Handoff = {
  source: string
  target: string
  version: number
  previous?: number
  kind: 'waiting' | 'ready' | 'used' | 'changed'
  included: boolean
  previousIncluded?: boolean
  text?: string
  previousText?: string
}

function allows(brief: string, source: string, c?: Capability) {
  return !c || (source === brief ? c.goal : c.inputs.includes(source))
}

// An approval records its own edge order and permissions, even if the graph has since changed.
export function receipts(p: Board, source: string, target: string) {
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!.id
  return (p.log[target] ?? []).flatMap((row, index) => {
    const input = row.inputs[row.spec.depends.indexOf(source)]
    if (!input || !p.log[source]?.[input - 1]) return []
    return [{ target, version: index + 1, input, included: allows(brief, source, row.capability) }]
  })
}

export function consumers(p: Board, source: string, version: number) {
  return p.plan.cards.flatMap(({ id }) =>
    receipts(p, source, id).flatMap(({ input, ...receiver }) => (input === version ? [receiver] : [])),
  )
}

export function handoffNotes(p: Board, { source, target, included }: Handoff, states = statuses(p)) {
  const to = p.plan.cards.find((c) => c.id === target)
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!.id
  if (!included || !to?.depends.includes(source) || !allows(brief, source, p.capabilities?.[target]))
    return []
  const refs = current(p, target)?.refs
  // Never rehydrate revoked notes from old IDs. Missing refs mean unknown, not zero.
  return assigned(p, target)
    .filter((note) => !note.source || note.source.card === source)
    .map((note) => ({ note, paused: recordNeedsReview(p, note, states), adopted: refs?.includes(note.id) }))
    .sort((a, b) => Number(b.paused) - Number(a.paused))
}

// Compare the current link with the receiving card's last approval, never a chat draft.
export function handoffs(p: Board, states = statuses(p)): Handoff[] {
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!.id
  return p.plan.cards.flatMap(({ id: target, depends }) => {
    const last = current(p, target)
    return depends.map((source): Handoff => {
      const included = allows(brief, source, p.capabilities?.[target])
      const version = count(p, source)
      const previous = last?.inputs[last.spec.depends.indexOf(source)]
      const approved = states[source] === 'approved'
      const link: Handoff = {
        source,
        target,
        version,
        included,
        kind: approved ? 'ready' : 'waiting',
        ...(approved && included ? { text: current(p, source)!.text } : {}),
      }
      if (previous !== undefined) {
        link.previous = previous
        link.previousIncluded = allows(brief, source, last?.capability)
        if (approved)
          link.kind = previous === version && included === link.previousIncluded ? 'used' : 'changed'
        const prior = p.log[source]?.[previous - 1]
        if (included && link.previousIncluded && prior) link.previousText = prior.text
      }
      return link
    })
  })
}
