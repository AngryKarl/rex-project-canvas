import { pendingRevision } from './revision.ts'
import { problems } from './capabilities.ts'
import {
  activeRecords,
  assigned as scopedNotes,
  changedInputs,
  chatOutdated,
  count,
  current,
  earlierExcerpts,
  recordNeedsReview,
  statuses,
  textFor,
  type Board,
  type Note,
} from './flow.ts'
import { impact } from './impact.ts'

export type Issue = {
  kind: 'evidence' | 'conflict' | 'chat' | 'excerpt'
  card?: string
  notes: string[]
  metric?: string
}
export type Item = {
  id: string
  state: ReturnType<typeof statuses>[string]
  waiting: string[]
  changes: { id: string; was: number; now: number }[]
  failed?: number
  reason?: 'revision' | 'checks' | 'task' | 'notes' | 'evidence' | 'inputs' | 'draft'
}
export type Agenda = { goal: string; done: number; total: number; issues: Issue[]; items: Item[] }

// Intentionally narrow. Only compare a single labelled quantity with an explicit unit.
// Never infer conversions, dates or relationships between lower and upper bounds.
const quantity =
  /^([\p{L}][\p{L} ]{0,63}?)(?:[:=为] *)?(\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(\.\d{1,6})? *(人|名|组|位|个|件|份|元|万元|%|people|participants|seats|units|USD|EUR|CNY)[.。]?$/u
const unlabelled =
  /^(?:最多|至少|不超过|不少于|不低于|不高于|上限|下限|至多|max|min|maximum|minimum|at least|at most)$/i
const estimate =
  /(?:约|预计|估计|大概|近|左右|大约|预估|\b(?:about|around|roughly|estimated|approximately))$/i

function conflicts(card: string, notes: Note[]): Issue[] {
  const groups = new Map<string, { metric: string; notes: string[]; values: Set<string> }>()
  for (const note of notes) {
    if (note.kind !== 'decision') continue
    const match = quantity.exec(note.text.normalize('NFKC').replace(/[ \t]+/g, ' '))
    if (!match) continue
    const [, label, whole, fraction = '', unit] = match
    const metric = label.trim()
    if (unlabelled.test(metric) || estimate.test(metric)) continue
    const key = metric.toLowerCase() + ' ' + unit
    const group = groups.get(key) ?? { metric, notes: [] as string[], values: new Set<string>() }
    group.notes.push(note.id)
    group.values.add(
      whole.replaceAll(',', '').replace(/^0+(?=\d)/, '') + fraction.replace(/0+$/, '').replace(/\.$/, ''),
    )
    groups.set(key, group)
  }
  return [...groups.values()]
    .filter((g) => g.values.size > 1)
    .map(({ metric, notes }) => ({ kind: 'conflict', card, metric, notes }))
}

function priority(item: Item) {
  if (item.reason === 'revision') return 0
  if (item.state === 'approved') return 5
  if (item.waiting.length) return 4
  if (item.reason === 'evidence') return 3
  if (item.state === 'draft') return 0
  if (item.state === 'stale') return 1
  return 2
}

export function agenda(p: Board): Agenda {
  const state = statuses(p)
  const edges = changedInputs(p)
  const trace = impact(p.plan, state, undefined, edges)
  const notes = activeRecords(p).filter((n) => n.targets.length)
  const outdated = new Set(notes.filter((n) => recordNeedsReview(p, n, state)))
  const issues: Issue[] = []
  const items = p.plan.cards.map(({ id, depends }): Item => {
    const last = current(p, id)
    const assigned = scopedNotes(p, id)
    const obsolete = assigned.filter((n) => outdated.has(n))
    if (obsolete.length) issues.push({ kind: 'evidence', card: id, notes: obsolete.map((n) => n.id) })
    issues.push(
      ...conflicts(
        id,
        assigned.filter((n) => !outdated.has(n)),
      ),
    )
    if (p.sessions[id] && chatOutdated(p, id)) issues.push({ kind: 'chat', card: id, notes: [] })
    if (state[id] !== 'approved' && earlierExcerpts(p, id))
      issues.push({ kind: 'excerpt', card: id, notes: [] })

    const waiting = depends.filter((key) => state[key] !== 'approved')
    const changes = last
      ? edges
          .filter(([, to]) => to === id)
          .map(([key]) => ({
            id: key,
            was: last.inputs[last.spec.depends.indexOf(key)],
            now: count(p, key),
          }))
      : []
    const item: Item = { id, state: state[id], waiting, changes }
    const body = textFor(p, id)
    const failures = body.trim() ? problems(p.capabilities?.[id], body).length : 0
    if (failures) item.failed = failures
    if (obsolete.length) item.reason = 'evidence'
    else if (waiting.length) item.reason = 'inputs'
    else if (pendingRevision(p, id)) item.reason = 'revision'
    else if (failures) item.reason = 'checks'
    else if (item.state === 'draft') item.reason = 'draft'
    else if (last && item.state === 'stale') {
      if (JSON.stringify(last.refs ?? []) !== JSON.stringify(assigned.map((n) => n.id))) item.reason = 'notes'
      else item.reason = trace.affected.includes(id) ? 'inputs' : 'task'
    }
    return item
  })
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!
  return {
    goal: current(p, brief.id)?.text ?? p.plan.goal,
    done: items.filter((i) => i.state === 'approved').length,
    total: items.length,
    issues,
    items: items.sort((a, b) => priority(a) - priority(b)),
  }
}
