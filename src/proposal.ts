import type { Plan } from './planner.ts'

export type Field = 'check' | 'task' | 'deliverable'
export type Change = { card: string; field: Field; value: string; reason: string }
export type Action = Change & { before: string; version: number; at: string; via: 'manual' | 'session' }
export type LeadState = { session?: string; stamp?: string; detailed?: boolean; actions: Action[] }

function text(value: unknown, max: number): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)
  )
    throw Error('Invalid proposal text')
  return value.trim()
}
function change(plan: Plan, x: Change): Change {
  if (!x || !plan.cards.some((c) => c.id === x.card) || !['task', 'deliverable', 'check'].includes(x.field))
    throw Error('Invalid proposal target')
  return { card: x.card, field: x.field, value: text(x.value, 4000), reason: text(x.reason, 1200) }
}
export function unwrap(raw: string) {
  if (raw.length > 24000) throw Error('Reply too long')
  const input = raw.trim()
  const json = input.match(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i)?.[1] ?? input
  return json.trim()
}
export function parse(plan: Plan, raw: string) {
  const json = unwrap(raw)
  const item = JSON.parse(json)
  // JSON.parse silently overwrites duplicate keys. Count keys outside strings as well.
  if (
    !item ||
    typeof item !== 'object' ||
    Array.isArray(item) ||
    Object.keys(item).length !== 4 ||
    json.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length !== 5
  )
    throw Error('Expected exactly one change')
  return change(plan, item)
}
export function restoreLead(plan: Plan, sessions: string[], lead: LeadState): LeadState {
  if (!lead || !Array.isArray(lead.actions)) throw Error('Invalid review history')
  const actions = lead.actions.map((x) => {
    const edit = change(plan, x)
    if (
      !Number.isSafeInteger(x.version) ||
      x.version < 0 ||
      typeof x.at !== 'string' ||
      !Number.isFinite(Date.parse(x.at)) ||
      !['manual', 'session'].includes(x.via)
    )
      throw Error('Invalid review')
    return { ...edit, before: text(x.before, 4000), version: x.version, via: x.via, at: x.at }
  })
  if (lead.session === undefined && lead.stamp === undefined && lead.detailed === undefined)
    return { actions }
  const session = text(lead.session, 255)
  if (sessions.includes(session) || typeof lead.detailed !== 'boolean') throw Error('Invalid review binding')
  return { actions, session, stamp: text(lead.stamp, 750000), detailed: lead.detailed }
}
