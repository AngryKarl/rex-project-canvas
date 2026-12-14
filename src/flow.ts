import { restoreLead, type LeadState } from './proposal.ts'
import { validatePlan, type Card, type Plan } from './planner.ts'

type Context = { spec: Card; inputs: number[]; refs: string[]; scope: number; goal?: string }
export type Origin = {
  context?: Context
  session: string
  message: string
  segments: { number: number; text: string }[]
}
export type Entry = {
  kind: 'memory' | 'decision'
  text: string
  why: string
  targets: string[]
  source?: { card: string; version: number }
}
export type Note = Entry & { id: string; at: string; replaces?: string; retired?: boolean }
type Copy = { text: string; spec: Card; inputs: number[]; refs?: string[]; origins?: Origin[]; at?: string }
type State = 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'
export type Positions = Record<string, { x: number; y: number }>
export type Board = {
  key: string
  lead?: LeadState
  plan: Plan
  log: Record<string, Copy[]>
  drafts: Record<string, string>
  positions: Positions
  sessions: Record<string, string>
  contexts: Record<string, Context>
  records: Note[]
  origins: Record<string, Origin[]>
}

export function start(plan: Plan): Board {
  return {
    key: crypto.randomUUID(),
    plan: validatePlan(plan),
    log: {},
    drafts: {},
    positions: {},
    sessions: {},
    records: [],
    origins: {},
    contexts: {},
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
    const notes = assigned(p, id)
    const waiting =
      n.depends.some((k) => state(k) !== 'approved') ||
      notes.some((x) => x.source && count(p, x.source.card) !== x.source.version)
    if (waiting) return (map[id] = last ? 'stale' : 'blocked')
    if (Object.hasOwn(p.drafts, id) && p.drafts[id].trim() !== last?.text) return (map[id] = 'draft')
    if (!last) return (map[id] = 'ready')
    if (JSON.stringify(last.refs ?? []) !== JSON.stringify(notes.map((x) => x.id))) return (map[id] = 'stale')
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
  const changed = { ...p, plan }
  for (const note of activeRecords(p)) validateEntry(changed, note)
  return changed
}
export function saveDraft(p: Board, id: string, text: string): Board {
  const drafts = { ...p.drafts }
  const c = card(p, id)
  if (content(text) !== (current(p, id)?.text ?? (c.kind === 'brief' ? p.plan.goal : ''))) drafts[id] = text
  else delete drafts[id]
  const origins = { ...p.origins }
  const kept = quotesIn(text, p.origins[id] ?? current(p, id)?.origins)
  if (!Object.hasOwn(drafts, id)) delete origins[id]
  else origins[id] = kept
  return { ...p, drafts, origins }
}
function ready(p: Board, id: string) {
  const n = card(p, id),
    status = statuses(p)
  if (n.depends.some((k) => status[k] !== 'approved')) throw Error('Pending inputs')
  if (assigned(p, id).some((item) => recordNeedsReview(p, item))) throw Error('Check evidence')
  return n
}
export function mark(p: Board, id: string, value: string, reviewedEarlier = false): Board {
  if (!reviewedEarlier && earlierExcerpts(p, id, value)) throw Error('Recheck earlier excerpts')
  const n = ready(p, id),
    text = content(value).trim()
  if (!text) throw Error('Empty result')
  const record = {
    spec: n,
    text,
    inputs: n.depends.map((k) => count(p, k)),
    refs: assigned(p, id).map((x) => x.id),
    at: new Date().toISOString(),
    origins: quotesIn(text, p.origins[id] ?? current(p, id)?.origins),
  }
  const next = { ...p, drafts: { ...p.drafts }, origins: { ...p.origins } }
  delete next.origins[id]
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
  names.push(zh ? '已分配的项目记录，仅供参考' : 'Assigned project notes for reference')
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
    assigned(p, id)
      .map((item) => {
        const kind = item.kind === 'decision' ? (zh ? '决策' : 'Decision') : zh ? '记忆' : 'Note'
        const ref = item.source
        const from = ref ? ' · ' + p.log[ref.card][ref.version - 1].spec.title + ' v' + ref.version : ''
        return [kind + from, item.text, item.why].filter(Boolean).join('\n')
      })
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
  for (const [id, ctx] of Object.entries(b.contexts ?? {})) {
    card(p, id)
    if (!p.sessions[id] || ctx.spec?.id !== id || !Array.isArray(ctx.inputs) || !Array.isArray(ctx.refs))
      throw Error('Invalid context')
    p.contexts[id] = ctx
  }
  for (const item of b.records ?? []) {
    if (
      !item ||
      !token(item.id) ||
      typeof item.at !== 'string' ||
      !Number.isFinite(Date.parse(item.at)) ||
      p.records.some((x) => x.id === item.id) ||
      (item.replaces !== undefined && !activeRecords(p).some((x) => x.id === item.replaces)) ||
      (item.retired !== undefined && (!item.replaces || item.retired !== true))
    )
      throw Error('Bad project record')
    validateEntry(p, item, false)
    p.records.push(item)
  }
  for (const item of activeRecords(p)) validateEntry(p, item)
  for (const [id, refs] of Object.entries(b.origins ?? {})) {
    card(p, id)
    if (!Object.hasOwn(p.drafts, id)) throw Error('Orphan excerpt')
    p.origins[id] = checkOrigins(p.drafts[id], refs)
  }
  for (const [id, rows] of Object.entries(p.log))
    for (const row of rows) {
      if (row.origins) checkOrigins(row.text, row.origins)
      if (
        row.refs &&
        (!Array.isArray(row.refs) ||
          !row.refs.every((ref) => p.records.some((x) => x.id === ref && x.targets.includes(id))))
      )
        throw Error('Invalid note reference')
    }
  if (b.lead !== undefined) p.lead = restoreLead(p.plan, Object.values(p.sessions), b.lead)
  return p
}

export function loadBoards(raw: unknown[]): Board[] {
  const boards = raw.map(loadBoard)
  const ids = new Set<string>(),
    sessions = new Set<string>()
  for (const p of boards) {
    if (ids.has(p.key)) throw Error('Duplicate project')
    ids.add(p.key)
    for (const id of [...Object.values(p.sessions), p.lead?.session]) {
      if (!id) continue
      if (sessions.has(id)) throw Error('Duplicate session')
      sessions.add(id)
    }
  }
  return boards
}
function token(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length < 256
}
function quotesIn(text: string, sources: Origin[] = []): Origin[] {
  return sources
    .map((source) => ({ ...source, segments: source.segments.filter((seg) => text.includes(seg.text)) }))
    .filter((s) => s.segments.length)
}
function checkOrigins(text: string, origins: Origin[]) {
  if (!Array.isArray(origins)) throw Error('Invalid sources')
  for (const ref of origins) {
    if (
      !token(ref.session) ||
      !token(ref.message) ||
      !Array.isArray(ref.segments) ||
      !ref.segments.length ||
      ref.segments.length > 100 ||
      !ref.segments.every(
        (seg, i) =>
          Number.isSafeInteger(seg.number) &&
          seg.number > 0 &&
          (!i || seg.number > ref.segments[i - 1].number) &&
          content(seg.text).trim() &&
          text.includes(seg.text),
      )
    )
      throw Error('Invalid excerpt')
  }
  return origins
}

export function appendExcerpt(p: Board, id: string, source: Origin) {
  const n = ready(p, id)
  if (!p.sessions[id] || source.session !== p.sessions[id] || chatOutdated(p, id))
    throw Error('Wrong session')
  const before = p.drafts[id] ?? current(p, id)?.text ?? (n.kind === 'brief' ? p.plan.goal : '')
  const text = content([before, ...source.segments.map((s) => s.text)].filter(Boolean).join('\n\n'))
  const prev = p.origins[id] ?? current(p, id)?.origins ?? []
  if (
    prev.some(
      (row) =>
        row.session === source.session &&
        row.message === source.message &&
        row.segments.some((seg) => source.segments.some((s) => s.number === seg.number)),
    )
  )
    throw Error('Already selected')
  const updated = saveDraft(p, id, text)
  if (!Object.hasOwn(updated.drafts, id)) throw Error('No change')
  updated.origins[id] = checkOrigins(text, [...prev, { ...source, context: p.contexts[id] }])
  return updated
}

export function activeRecords(p: Board): Note[] {
  const obsolete = new Set(p.records.map((x) => x.replaces))
  return p.records.filter((item) => !item.retired && !obsolete.has(item.id))
}
export function assigned(p: Board, id: string) {
  return activeRecords(p).filter((x) => x.targets.includes(id))
}
export function recordNeedsReview(p: Board, item: Entry) {
  const ref = item.source
  return !!ref && (count(p, ref.card) !== ref.version || statuses(p)[ref.card] !== 'approved')
}
export function downstream(p: Board, from: string) {
  card(p, from)
  const reachable = new Set([from])
  for (const id of reachable) for (const n of p.plan.cards) if (n.depends.includes(id)) reachable.add(n.id)
  reachable.delete(from)
  return [...reachable]
}

function validateEntry(p: Board, item: Entry, enforcePath = true) {
  if (
    !['memory', 'decision'].includes(item.kind) ||
    !content(item.text).trim() ||
    item.text.length > 1200 ||
    typeof item.why !== 'string' ||
    item.why.length > 1200 ||
    (item.kind === 'decision' && !item.why.trim()) ||
    !Array.isArray(item.targets) ||
    item.targets.length !== new Set(item.targets).size
  )
    throw Error('Invalid project entry')
  const s = item.source
  if (s !== undefined) {
    if (
      !s ||
      !Number.isSafeInteger(s.version) ||
      s.version < 1 ||
      !p.log[card(p, s.card).id]?.[s.version - 1]
    )
      throw Error('Bad evidence')
    if (enforcePath && item.targets.some((id) => !downstream(p, s.card).includes(id)))
      throw Error('Evidence must be upstream')
  }
  for (const id of item.targets) card(p, id)
}
export function record(p: Board, entry: Entry, replaces?: string): Board {
  validateEntry(p, entry)
  if (recordNeedsReview(p, entry)) throw Error('Outdated evidence')
  if (replaces && !activeRecords(p).some((n) => n.id === replaces)) throw Error('Record replaced')
  const note: Note = {
    kind: entry.kind,
    text: entry.text.trim(),
    why: entry.why.trim(),
    targets: [...entry.targets],
    ...(entry.source ? { source: { ...entry.source } } : {}),
    ...(replaces ? { replaces } : {}),
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  }
  return { ...p, records: [...p.records, note] }
}
export function retire(p: Board, id: string): Board {
  const item = activeRecords(p).find((x) => x.id === id)
  if (!item) throw Error('Missing project record')
  const end: Note = {
    ...item,
    id: crypto.randomUUID(),
    replaces: id,
    retired: true,
    targets: [],
    at: new Date().toISOString(),
  }
  return { ...p, records: [...p.records, end] }
}
export function changedInputs(p: Board) {
  return p.plan.cards.flatMap((n) => {
    const last = current(p, n.id)
    if (!last) return []
    return n.depends
      .filter((k) => {
        const i = last.spec.depends.indexOf(k)
        return i >= 0 && last.inputs[i] !== count(p, k)
      })
      .map((k) => [k, n.id] as const)
  })
}

// Keep the versions used to compose the native draft even when the card starts
// another chat. Never read an unversioned legacy session as current evidence.
function context(p: Board, id: string): Context {
  const spec = card(p, id)
  const scope = p.plan.cards.find((n) => n.kind === 'brief')!
  return {
    spec,
    inputs: spec.depends.map((k) => count(p, k)),
    refs: assigned(p, id).map((x) => x.id),
    scope: count(p, scope.id),
    ...(id === scope.id ? { goal: p.drafts[id] ?? current(p, id)?.text ?? p.plan.goal } : {}),
  }
}
export function bindChat(p: Board, id: string, session: string): Board {
  if (!token(session) || session === p.lead?.session) throw Error('Invalid session')
  ready(p, id)
  return {
    ...p,
    sessions: { ...p.sessions, [id]: session },
    contexts: { ...p.contexts, [id]: context(p, id) },
  }
}
function equalContext(a: Context | undefined, b: Context) {
  return (
    !!a &&
    a.scope === b.scope &&
    a.goal === b.goal &&
    JSON.stringify([canonicalSpec(a.spec), a.inputs, a.refs]) ===
      JSON.stringify([canonicalSpec(b.spec), b.inputs, b.refs])
  )
}
export function chatOutdated(p: Board, id: string) {
  return !equalContext(p.contexts[id], context(p, id))
}
export function earlierExcerpts(p: Board, id: string, value?: string) {
  const sources = p.origins[id] ?? current(p, id)?.origins
  if (!sources?.length) return false
  const now = context(p, id)
  // A brief is itself the scope editor. Its own text changes on append.
  return quotesIn(value ?? p.drafts[id] ?? current(p, id)?.text ?? '', sources).some(
    (ref) =>
      !equalContext(
        ref.context,
        now.spec.kind === 'brief' ? { ...now, goal: ref.context?.goal, scope: ref.context?.scope ?? 0 } : now,
      ),
  )
}
