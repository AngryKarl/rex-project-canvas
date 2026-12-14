import test from 'node:test'
import assert from 'node:assert/strict'
import { planGoal } from '../src/planner.ts'
import {
  activeRecords,
  appendExcerpt,
  assigned,
  bindChat,
  briefFor,
  chatOutdated,
  current,
  earlierExcerpts,
  loadBoard,
  mark,
  publish,
  record,
  revise,
  saveDraft,
  start,
  statuses,
  type Board,
} from '../src/flow.ts'
import { agenda } from '../src/agenda.ts'
import { bindLead, leadCurrent, leadPrompt } from '../src/lead.ts'

const project = () => {
  let p = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  for (const n of p.plan.cards) p = mark(p, n.id, 'private-' + n.id)
  return p
}
const cap = {
  calculator: true,
  skills: ['cost'],
  goal: false,
  notes: 'decisions',
  inputs: ['work-1'],
  sections: ['核算'],
  required: ['CNY'],
  forbidden: ['报价'],
  maxChars: 24,
}
const withCap = (p: Board, options: unknown = cap, id = 'review') =>
  loadBoard(JSON.parse(JSON.stringify({ ...p, capabilities: { [id]: options } })))
const ok = '## 核算\n60 ＣＮＹ'

test('capability edits invalidate only the affected path, freeze the policy and detach old sessions', () => {
  const original = bindLead(bindChat(project(), 'review', 'r1'), 'leader', true)
  const p = withCap(original)
  assert.equal(statuses(p).review, 'stale')
  assert.equal(statuses(p).result, 'stale')
  assert.equal(statuses(p)['work-2'], 'approved')
  assert(chatOutdated(p, 'review'))
  assert(!leadCurrent(p))
  assert.throws(() => publish(p))
  assert.throws(() =>
    appendExcerpt(p, 'review', { session: 'r1', message: 'm', segments: [{ number: 1, text: ok }] }),
  )
  const checked = mark(p, 'review', ok)
  assert.equal(statuses(checked).review, 'approved')
  assert.deepEqual(Reflect.get(current(checked, 'review')!, 'capability'), cap)
  assert.deepEqual(loadBoard(JSON.parse(JSON.stringify(checked))), checked)
  assert.equal(statuses(withCap(checked, { ...cap, calculator: false })).review, 'stale')
  assert.equal(statuses(original).result, 'approved')
})
test('scope filters goal, excerpts, direct inputs and assigned notes consistently', () => {
  let p = project()
  for (const kind of ['memory', 'decision'] as const)
    p = record(p, { kind, text: 'secret-' + kind, why: 'why-' + kind, targets: ['review'] })
  p = withCap(p)
  const prompt = briefFor(p, 'review')
  assert.doesNotMatch(prompt, /private-brief|private-work-[23]|secret-memory|why-memory|不要使用工具/)
  for (const word of [
    '成本复核',
    'rex_calculate',
    '核算',
    'CNY',
    '报价',
    '24',
    'private-work-1',
    'secret-decision',
  ])
    assert(prompt.includes(word), word)
  assert.equal(assigned(p, 'review').length, 1)
  assert.equal(activeRecords(p).length, 2)
  const locked = withCap(p, { ...cap, notes: 'none', calculator: false })
  assert.doesNotMatch(briefFor(locked, 'review'), /secret-|rex_calculate/)
  assert.doesNotMatch(leadPrompt(locked, true, true), /secret-decision/)
  assert.doesNotMatch(briefFor(p, 'work-2'), /rex_calculate|secret-/)
})
test('checks run on drafts, stale approvals, manual updates and rechecked excerpts, without auto-approval', () => {
  let p = withCap(project())
  for (const text of [
    '未核算 CNY',
    '## 核算\n金额待核',
    '核算\ncnY 报 价',
    '核算\nCNY' + '长'.repeat(20),
    '## 核算\nCNY\n核算',
  ]) {
    assert.throws(() => mark(p, 'review', text, true), /acceptance/)
    p = saveDraft(p, 'review', text)
    assert.equal(agenda(p).items.find((i) => i.id === 'review')?.reason, 'checks')
  }
  p = saveDraft(p, 'review', ok)
  assert.equal(statuses(p).review, 'draft')
  assert.equal(agenda(p).items.find((i) => i.id === 'review')?.reason, 'draft')
  const done = mark(mark(p, 'review', ok), 'result', 'final')
  assert.match(publish(done), /final/)
  current(done, 'review')!.text = 'invalid'
  assert.throws(() => publish(loadBoard(done)))
})
test('permissions cannot travel via plans and malformed policies cannot silently broaden scope', () => {
  const p = project()
  for (const patch of [
    { calculator: 'yes' },
    { skills: ['shell'] },
    { inputs: ['result'] },
    { notes: 'public' },
    { shell: true },
    { maxChars: -1 },
    { maxChars: 12001 },
    { required: ['报 价'] },
    { sections: ['核算', '核 算'] },
    { forbidden: ['cny'] },
    { skills: new Array(11).fill('cost') },
  ]) {
    assert.throws(() => withCap(p, { ...cap, ...patch }))
  }
  assert.throws(() => start({ ...p.plan, ...{ capabilities: { review: cap } } }))
  assert.deepEqual(start(withCap(p).plan).plan, p.plan)
  assert(!briefFor(p, 'review').includes('rex_calculate'))
})
test('evidence collected before permission changes needs manual review, even after a new chat', () => {
  let p = bindChat(withCap(project()), 'review', 'calc')
  p = appendExcerpt(p, 'review', { session: 'calc', message: 'm', segments: [{ number: 1, text: ok }] })
  p = bindChat(withCap(p, { ...cap, calculator: false }), 'review', 'text')
  assert(earlierExcerpts(p, 'review', ok))
  assert.throws(() => mark(p, 'review', ok), /earlier/)
  assert.equal(statuses(mark(p, 'review', ok, true)).review, 'approved')
})
test('a new edge cannot silently add an input to a restricted card', () => {
  let p = withCap(project(), { ...cap, inputs: [] }, 'work-2')
  const n = p.plan.cards.find((c) => c.id === 'work-2')!
  p = revise(p, { ...n, depends: [...n.depends, 'work-1'] })
  assert.doesNotMatch(briefFor(loadBoard(p), 'work-2'), /private-work-1/)
})
test('a hidden input never returns through an assigned decision, and no goal excerpt bypasses opt-out', () => {
  let p = project()
  p = record(p, {
    kind: 'memory',
    goalQuote: true,
    text: 'private-brief',
    targets: ['review'],
    source: { card: 'brief', version: 1 },
    why: 'hidden quote',
  })
  p = record(p, {
    kind: 'decision',
    text: 'sensitive',
    targets: ['review'],
    source: { card: 'work-2', version: 1 },
    why: 'hidden cost',
  })
  const restricted = withCap(p, { ...cap, notes: 'all' })
  assert.doesNotMatch(briefFor(restricted, 'review'), /hidden|sensitive|private-brief/)
  assert.doesNotMatch(leadPrompt(restricted, true, true), /sensitive/)
  const reconnected = withCap(restricted, { ...cap, notes: 'all', inputs: ['work-1', 'work-2'] })
  assert.match(briefFor(reconnected, 'review'), /sensitive/)
  assert.equal(assigned(reconnected, 'review').length, 1)
})
test('a removed and re-added dependency stays excluded after a restricted profile loses its only exclusion', () => {
  const p = withCap(project(), {
    ...cap,
    notes: 'all',
    calculator: false,
    goal: true,
    skills: [],
    sections: [],
    required: [],
    forbidden: [],
    maxChars: undefined,
    inputs: ['work-1', 'work-3'],
  })
  const n = p.plan.cards.find((n) => n.id === 'review')!
  const result = p.plan.cards.find((n) => n.id === 'result')!
  const connected = revise(p, { ...result, depends: ['review', 'work-2'] })
  const detached = revise(connected, { ...n, depends: ['work-1', 'work-3'] })
  const changed = revise(loadBoard(detached), n)
  assert.doesNotMatch(briefFor(changed, 'review'), /private-work-2/)
})
test('an excluded source cannot leak via notes if a direct dependency becomes transitive', () => {
  let p = project()
  const one = p.plan.cards.find((c) => c.id === 'work-1')!
  const review = p.plan.cards.find((c) => c.id === 'review')!
  p = revise(p, { ...one, depends: ['brief', 'work-2'] })
  p = mark(p, one.id, 'public')
  p = record(p, {
    kind: 'decision',
    text: 'hidden source',
    why: 'hidden reason',
    source: { card: 'work-2', version: 1 },
    targets: ['review'],
  })
  assert.match(briefFor(p, 'review'), /hidden source/)
  p = withCap(p)
  assert.doesNotMatch(briefFor(p, 'review'), /hidden/)
  const detached = { ...review, depends: ['work-1', 'work-3'] }
  p = loadBoard(revise(p, detached))
  assert.doesNotMatch(briefFor(p, 'review'), /hidden/)
  assert.doesNotMatch(leadPrompt(p, true, true), /hidden/)
  const configured = p.capabilities!.review
  p = revise(p, detached, { ...configured, calculator: false })
  assert.doesNotMatch(briefFor(p, 'review'), /hidden/)
  p = revise(p, review)
  assert.doesNotMatch(briefFor(p, 'review'), /hidden/)
  p = revise(p, review, { ...p.capabilities!.review, inputs: ['work-1', 'work-2'] })
  assert.match(briefFor(p, 'review'), /hidden source/)
})
test('a calculator task never suggests a second unrelated expression or copying review labels',()=>{
  const prompt=briefFor(withCap(project()),'review')
  assert.doesNotMatch(prompt,/\(18\+12\)\*2/)
  assert.match(prompt,/回执/)
  assert.match(prompt,/不要照抄/)
  assert.match(prompt,/「核算」/)
})
