import { validatePlan, type Card, type Plan } from './planner.ts'

type Copy = { text: string; spec: Card; inputs: number[] }
type State = 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'
export type Positions = Record<string, { x: number; y: number }>
export type Board = {
  key: string
  plan: Plan
  log: Record<string, Copy[]>
  drafts: Record<string, string>
  positions: Positions
  sessions: Record<string, string>
}

export function start(plan: Plan): Board {
  return {
    key: crypto.randomUUID(),
    plan: validatePlan(plan),
    log: {},
    drafts: {},
    positions: {},
    sessions: {},
  }
}
function card(p: Board, id: string) {
  const n = p.plan.cards.find((n) => n.id === id)
  if (!n) throw Error('Missing card')
  return n
}
function content(value: unknown) {
  if (typeof value !== 'string' || value.length > 12000) throw Error('Invalid content')
  return value
}
function canonicalSpec(spec: Card) {
  return [spec.title, spec.task, spec.check, spec.deliverable, spec.depends]
}
export const current = (p: Board, id: string) => p.log[id]?.at(-1)
export const count = (p: Board, id: string) => p.log[id]?.length ?? 0
export function statuses(p: Board) {
  const map: Record<string, State> = {}
  function state(id: string): State {
    if (map[id]) return map[id]
    const n = card(p, id),
      last = current(p, id)
    const waiting = n.depends.some((k) => state(k) !== 'approved')
    if (waiting) return (map[id] = last ? 'stale' : 'blocked')
    if (Object.hasOwn(p.drafts, id) && p.drafts[id].trim() !== last?.text) return (map[id] = 'draft')
    if (!last) return (map[id] = 'ready')
    if (
      JSON.stringify(canonicalSpec(last.spec)) !== JSON.stringify(canonicalSpec(n)) ||
      n.depends.some((k, i) => count(p, k) !== last.inputs[i])
    )
      return (map[id] = 'stale')
    return (map[id] = 'approved')
  }
  for (const n of p.plan.cards) state(n.id)
  return map
}

export function revise(p: Board, update: Card) {
  const previous = card(p, update.id)
  if (update.kind !== previous.kind) throw Error('Invalid type')
  const plan = validatePlan({ ...p.plan, cards: p.plan.cards.map((n) => (n.id === update.id ? update : n)) })
  return { ...p, plan }
}
export function saveDraft(p: Board, id: string, text: string): Board {
  const drafts = { ...p.drafts }
  const c = card(p, id)
  if (content(text) !== (current(p, id)?.text ?? (c.kind === 'brief' ? p.plan.goal : ''))) drafts[id] = text
  else delete drafts[id]
  return { ...p, drafts }
}
function ready(p: Board, id: string) {
  const n = card(p, id),
    status = statuses(p)
  if (n.depends.some((k) => status[k] !== 'approved')) throw Error('Pending inputs')
  return n
}
export function mark(p: Board, id: string, value: string): Board {
  const n = ready(p, id),
    text = content(value).trim()
  if (!text) throw Error('Empty result')
  const record = { spec: n, text, inputs: n.depends.map((k) => count(p, k)) }
  const next = { ...p, drafts: { ...p.drafts } }
  delete next.drafts[id]
  if (statuses(next)[id] === 'approved' && current(p, id)?.text === text) return next
  return { ...next, log: { ...p.log, [id]: [...(p.log[id] ?? []), record] } }
}

// Shared scope plus confirmed direct inputs. Never include unrelated branches.
export function briefFor(p: Board, id: string) {
  const n = ready(p, id),
    zh = /\p{Script=Han}/u.test(p.plan.goal)
  const names = zh
    ? ['目标', '任务', '交付', '检查', '已确认的输入，仅供参考']
    : ['Goal', 'Task', 'Deliverable', 'Review', 'Approved inputs for reference']
  const scope = p.plan.cards.find((c) => c.kind === 'brief')!
  const goal =
    scope.id === id ? (p.drafts[id] ?? current(p, id)?.text ?? p.plan.goal) : current(p, scope.id)!.text
  if (id !== scope.id) names[0] += ' · v' + count(p, scope.id)
  return [
    goal,
    n.task,
    n.deliverable,
    n.check,
    n.depends
      .filter((k) => k !== scope.id)
      .map((k) => card(p, k).title + ' v' + count(p, k) + '\n' + current(p, k)!.text)
      .join('\n\n'),
  ]
    .map((v, i) => (v ? names[i] + '\n' + v : ''))
    .filter(Boolean)
    .join('\n\n')
}

export function publish(p: Board) {
  const state = statuses(p)
  if (Object.values(state).some((v) => v !== 'approved')) throw Error('Review needed')
  const md = (s: string) =>
    s
      .replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x]!)
      .replace(/([\[\]\\])/g, '\\$1')
  const result = p.plan.cards.find((c) => c.kind === 'result')!
  return (
    [
      '# ' + md(result.title) + ' · v' + count(p, result.id),
      md(current(p, result.id)!.text),
      ...p.plan.cards
        .filter((n) => n !== result)
        .reverse()
        .map((n) => '## ' + md(n.title) + ' · v' + count(p, n.id) + '\n\n' + md(current(p, n.id)!.text)),
    ].join('\n\n') + '\n'
  )
}

// Load only the local browser record. Downloaded templates never carry host session IDs.
export function loadBoard(raw: unknown): Board {
  if (!raw || typeof raw !== 'object') throw Error('Invalid local board')
  const b = raw as Board
  const p = start(b.plan)
  if (typeof b.key !== 'string' || !/^[a-f0-9-]{36}$/.test(b.key)) throw Error('Invalid local board key')
  p.key = b.key
  for (const [id, history] of Object.entries(b.log)) {
    card(p, id)
    if (!Array.isArray(history)) throw Error('Invalid history')
    p.log[id] = history.map((row) => {
      if (
        !row ||
        !content(row.text).trim() ||
        row.spec?.id !== id ||
        !Array.isArray(row.spec.depends) ||
        !Array.isArray(row.inputs) ||
        row.spec.depends.length !== row.inputs.length ||
        !row.inputs.every(
          (v: number, i: number) => Number.isSafeInteger(v) && v > 0 && v <= count(b, row.spec.depends[i]),
        )
      )
        throw Error('Invalid history')
      return row
    })
  }
  for (const [id, value] of Object.entries(b.drafts)) {
    card(p, id)
    p.drafts[id] = content(value)
  }
  for (const [id, pos] of Object.entries(b.positions)) {
    card(p, id)
    if (Number.isFinite(pos.x) && Number.isFinite(pos.y)) p.positions[id] = { x: pos.x, y: pos.y }
  }
  for (const [id, sid] of Object.entries(b.sessions)) {
    card(p, id)
    if (typeof sid === 'string' && sid.length < 256) p.sessions[id] = sid
  }
  return p
}
