import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults } from '../src/capabilities.ts'
import {
  appendExcerpt,
  bindChat,
  briefFor,
  loadBoard,
  mark,
  record,
  retire,
  revise,
  saveDraft,
  start,
  statuses,
  type Board,
} from '../src/flow.ts'
import { consumers, handoffNotes, handoffs, receipts } from '../src/handoffs.ts'
import { planGoal } from '../src/planner.ts'

const plan = planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案')
const card = (id: string) => plan.cards.find((c) => c.id === id)!
const edge = (p: Board, source = 'work-1', target = 'review') =>
  handoffs(p).find((e) => e.source === source && e.target === target)!
const approved = () => plan.cards.reduce((p, c) => mark(p, c.id, c.title), start(plan))

test('only a confirmed upstream passage can cross the link, without its chat metadata', () => {
  const blank = start(plan)
  assert.equal(handoffs(blank).length, 7)
  assert(handoffs(blank).every((e) => e.kind === 'waiting' && !e.version && !e.text))
  let p = bindChat(mark(blank, 'brief', 'scope'), 'work-1', 'local-session')
  p = appendExcerpt(p, 'work-1', {
    session: 'local-session',
    message: 'local-message',
    segments: [{ number: 1, text: '30 seats' }],
  })
  assert(!JSON.stringify(handoffs(p)).includes('30 seats'))
  p = mark(p, 'work-1', '30 seats')
  assert.equal(statuses(p).review, 'blocked')
  assert.deepEqual(edge(p), {
    source: 'work-1',
    target: 'review',
    version: 1,
    kind: 'ready',
    included: true,
    text: '30 seats',
  })
  assert.doesNotMatch(JSON.stringify(handoffs(p)), /local-session|local-message/)
})

test('waiting, change and reuse follow approvals independently along each branch', () => {
  const initial = approved()
  let p = saveDraft(initial, 'work-1', '18 seats')
  assert.equal(edge(p).kind, 'waiting')
  assert.equal(edge(p).text, undefined)
  assert.equal(edge(p).previousText, '场地')
  assert.equal(edge(p, 'work-2').kind, 'used')
  assert.equal(edge(p, 'review', 'result').kind, 'waiting')
  p = mark(p, 'work-1', '18 seats')
  assert.deepEqual(edge(p), {
    source: 'work-1',
    target: 'review',
    kind: 'changed',
    version: 2,
    previous: 1,
    included: true,
    previousIncluded: true,
    text: '18 seats',
    previousText: '场地',
  })
  p = mark(p, 'review', 'new synthesis')
  assert.equal(edge(p).kind, 'used')
  assert.equal(edge(p, 'review', 'result').kind, 'changed')
  assert.deepEqual(handoffs(loadBoard(JSON.parse(JSON.stringify(p)))), handoffs(p, statuses(p)))
  assert.equal(edge(initial).text, '场地')
  assert(!edge(start(plan)).previous)
})

test('a missing historical input never falls back to the latest confirmation', () => {
  const p = approved()
  p.log.review[0].inputs[0] = 7
  assert.equal(edge(p).previousText, undefined)
  assert.throws(() => loadBoard(p))
})

test('new and reordered dependencies use the correct historical source IDs', () => {
  let p = mark(approved(), 'work-2', 'revised budget')
  p = mark(p, 'review', 'revised synthesis')
  p = revise(p, { ...card('review'), depends: ['work-2', 'work-1', 'work-3', 'brief'] })
  assert.equal(edge(p, 'work-2').previous, 2)
  assert.equal(edge(p).previous, 1)
  assert.equal(edge(p, 'brief').kind, 'ready')
  assert.equal(edge(p, 'brief').previous, undefined)
  p = revise(p, { ...card('result'), depends: ['work-3', 'review'] })
  p = revise(p, { ...card('review'), depends: ['work-1', 'work-2'] })
  assert.equal(edge(p, 'work-3'), undefined)
  assert.equal(edge(p, 'work-3', 'result').kind, 'ready')
})

test('dependency-only links withhold both versions, including after revoking or restoring access', () => {
  const review = card('review')
  const all = defaults(review, 'brief')
  let p = revise(approved(), review, { ...all, inputs: ['work-2'] })
  assert.equal(edge(p).kind, 'changed')
  assert.equal(edge(p).included, false)
  assert.equal(edge(p).previousIncluded, true)
  assert.equal(edge(p).text, undefined)
  assert.equal(edge(p).previousText, undefined)
  p = mark(p, 'review', 'dependency only')
  assert.equal(edge(p).kind, 'used')
  p = mark(p, 'work-1', 'restricted body')
  assert.equal(edge(p).kind, 'changed')
  assert.equal(edge(p).text, undefined)
  assert.doesNotMatch(briefFor(p, 'review'), /restricted body/)
  p = mark(p, 'review', 'new dependency')
  p = revise(loadBoard(p), review, all)
  assert.equal(edge(p).kind, 'changed')
  assert.equal(edge(p).text, 'restricted body')
  assert.equal(edge(p).previousIncluded, false)
  assert.equal(edge(p).previousText, undefined)
})

test('the goal setting controls the brief, even when a custom plan renamed its ID', () => {
  const p = start({
    ...plan,
    cards: plan.cards.map((c) => ({
      ...c,
      id: c.kind === 'brief' ? 'scope' : c.id,
      depends: c.depends.map((id) => (id === 'brief' ? 'scope' : id)),
    })),
  })
  const target = p.plan.cards.find((c) => c.id === 'work-1')!
  const next = revise(mark(p, 'scope', 'hidden scope'), target, { ...defaults(target, 'scope'), goal: false })
  assert.equal(edge(next, 'scope', target.id).text, undefined)
  assert.equal(edge(next, 'scope', 'work-2').text, 'hidden scope')
  assert.doesNotMatch(briefFor(next, target.id), /hidden scope/)
  const p2 = mark(next, target.id, 'dependency only')
  assert.deepEqual(consumers(p2, 'scope', 1), [{ target: 'work-1', version: 1, included: false }])
})

test('trace all receiving versions by the frozen dependency order and permissions', () => {
  const changed = { ...card('review'), depends: ['work-3', 'work-2', 'work-1'] }
  const restricted = { ...defaults(changed, 'brief'), inputs: ['work-2'] }
  let p = mark(approved(), 'work-3', 'second risk assessment')
  p = mark(revise(p, changed, restricted), 'review', 'review without venue input')
  p = mark(p, 'work-1', 'venue v2')
  p = mark(revise(p, changed, defaults(changed, 'brief')), 'review', 'review with new venue')
  p = revise(p, { ...card('result'), depends: ['review', 'work-1'] })
  p = mark(p, 'result', 'new plan')
  p = revise(p, { ...changed, depends: ['work-3', 'work-2'] })
  p = loadBoard(JSON.parse(JSON.stringify(p)))
  assert.equal(edge(p), undefined)
  assert.deepEqual(consumers(p, 'work-1', 1), [
    { target: 'review', version: 1, included: true },
    { target: 'review', version: 2, included: false },
  ])
  assert.deepEqual(consumers(p, 'work-1', 2), [
    { target: 'review', version: 3, included: true },
    { target: 'result', version: 2, included: true },
  ])
  assert.deepEqual(consumers(p, 'work-1', 3), [])
  assert.deepEqual(consumers(p, 'missing', 1), [])
  assert.deepEqual(
    receipts(p, 'work-1', 'review').map((r) => r.input),
    [1, 1, 2],
  )
})

test('only notes still assigned on the selected branch are visible, including a paused decision', () => {
  const decision = {
    kind: 'decision' as const,
    text: '28 attendees',
    why: 'Two staff seats',
    targets: ['review'],
    source: { card: 'work-1', version: 1 },
  }
  const memory = { kind: 'memory' as const, text: 'Free registration', why: '', targets: ['review'] }
  let p = record(approved(), memory)
  p = record(p, decision)
  p = record(p, { ...memory, text: 'Budget', source: { card: 'work-2', version: 1 } })
  p = record(p, { ...memory, text: 'Private', targets: [] })
  p = mark(p, 'review', 'confirmed')
  p = mark(p, 'work-1', '18 seats')
  const notes = (p: Board) => handoffNotes(p, edge(p))
  assert.deepEqual(
    notes(p).map(({ note, paused, adopted }) => [note.text, paused, adopted]),
    [
      ['28 attendees', true, true],
      ['Free registration', false, true],
    ],
  )
  const oldLink = edge(p)
  const review = card('review')
  const cap = defaults(review, 'brief')
  assert.deepEqual(handoffNotes(revise(p, review, { ...cap, inputs: [] }), oldLink), [])
  assert.deepEqual(notes(revise(p, review, { ...cap, notes: 'none' })), [])
  p = record(
    p,
    { ...decision, text: '16 attendees', source: { card: 'work-1', version: 2 } },
    p.records[1].id,
  )
  p = retire(p, p.records[0].id)
  assert.deepEqual(
    notes(p).map(({ note, paused, adopted }) => [note.text, paused, adopted]),
    [['16 attendees', false, false]],
  )
  assert.doesNotMatch(JSON.stringify(notes(p)), /28 attendees|Free registration|Budget|Private/)
  p = mark(p, 'review', 'confirmed revised')
  assert.equal(notes(loadBoard(p))[0].adopted, true)
  delete p.log.review.at(-1)!.refs
  assert.equal(notes(p)[0].adopted, undefined)
})
