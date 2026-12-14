import test from 'node:test'
import assert from 'node:assert/strict'
import { planGoal } from '../src/planner.ts'
import * as f from '../src/flow.ts'
function full() {
  let p = f.start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  for (const n of p.plan.cards) p = f.mark(p, n.id, n.title + ' 初版')
  return p
}
const note = { kind: 'decision' as const, text: '预留两个座位', why: '方便迟到的嘉宾', targets: ['work-1'] }
test('a project decision is scoped, revisioned and invalidates only its readers and their dependents', () => {
  assert.equal(typeof f.record, 'function')
  const original = full()
  let b = f.record(original, note)
  assert.equal(f.statuses(b)['work-1'], 'stale')
  assert.equal(f.statuses(b)['work-2'], 'approved')
  assert.equal(f.statuses(b).result, 'stale')
  assert(!f.briefFor(b, 'work-2').includes(note.text))
  assert(!f.briefFor(full(), 'work-1').includes(note.text))
  assert(f.briefFor(b, 'work-1').includes(note.why))
  const first = b.records[0]
  b = f.mark(b, 'work-1', '20人')
  assert.deepEqual(f.current(b, 'work-1')?.refs, [first.id])
  const revised = f.record(b, { ...note, text: '预留三席' }, first.id)
  assert.equal(f.statuses(revised)['work-1'], 'stale')
  assert.equal(f.statuses(b)['work-1'], 'approved')
  assert(!f.briefFor(revised, 'work-1').includes(note.text))
  assert.equal(revised.records.length, 2)
  assert.equal(f.activeRecords(revised).length, 1)
  assert.throws(() => f.record(revised, note, first.id))
  assert.throws(() => f.record(b, { ...note, why: '' }))
  assert.throws(() => f.record(b, { ...note, targets: ['alien'] }))
  const retired = f.retire(b, first.id)
  assert(!f.briefFor(retired, 'work-1').includes(note.text))
  assert.equal(f.statuses(retired)['work-1'], 'stale')
  assert.equal(f.activeRecords(retired).length, 0)
  assert.deepEqual(f.loadBoard(JSON.parse(JSON.stringify(revised))), revised)
})
test('evidence requires an approved version, freezes it and gates stale decisions', () => {
  assert.equal(typeof f.record, 'function')
  const a = full()
  const entry = { ...note, targets: ['review'], source: { card: 'work-1', version: 1 } }
  assert.throws(() => f.record(a, { ...entry, targets: ['work-1'] }))
  assert.throws(() => f.record(a, { ...entry, source: { card: 'work-1', version: 4 } }))
  let b = f.record(a, entry)
  b = f.mark(b, 'review', 'new')
  b = f.mark(b, 'result', 'final')
  assert(!f.publish(b).includes(note.why))
  assert(!JSON.stringify(b.plan).includes(note.text))
  b = f.mark(b, 'work-1', '已变更')
  assert.equal(f.recordNeedsReview(b, b.records[0]), true)
  assert.equal(f.statuses(b).review, 'stale')
  assert.throws(() => f.briefFor(b, 'review'))
  assert.throws(() => f.mark(b, 'review', 'not reviewed'))
  b = f.record(b, { ...entry, source: { card: 'work-1', version: 2 } }, b.records[0].id)
  assert(f.briefFor(b, 'review').includes(note.text))
  assert.equal(b.records[0].source?.version, 1)
  assert(f.changedInputs(b).some(([from, to]) => from === 'work-1' && to === 'review'))
})
test('unassigned entries stay private even on delivery, old records migrate and tampering fails', () => {
  const raw = JSON.parse(JSON.stringify(full()))
  delete raw.records
  delete raw.origins
  const b = f.loadBoard(raw)
  assert.deepEqual(b.records, [])
  const p = f.record(b, { ...note, targets: [] })
  assert.deepEqual(f.statuses(b), f.statuses(p))
  assert(!f.publish(p).includes(note.text))
  assert.throws(() => f.loadBoard({ ...p, records: [{ ...p.records[0], targets: ['alien'] }] }))
  assert.throws(() => f.loadBoard({ ...p, records: [p.records[0], p.records[0]] }))
})
test('excerpt provenance survives rebind and is removed on deletion of quoted text', () => {
  const b = f.bindChat(full(), 'work-1', 'first-chat')
  assert.equal(typeof f.appendExcerpt, 'function')
  const origin = {
    session: 'first-chat',
    message: 'message-3',
    segments: [{ number: 1, text: '只采用这段' }],
  }
  assert.throws(() => f.appendExcerpt(b, 'work-2', origin))
  const draft = f.appendExcerpt(b, 'work-1', origin)
  assert.equal(f.statuses(draft)['work-1'], 'draft')
  assert.equal(draft.drafts['work-1'], '场地 初版\n\n只采用这段')
  assert.throws(() => f.appendExcerpt(draft, 'work-1', origin))
  assert.throws(() => f.appendExcerpt(b, 'work-1', { ...origin, segments: [{ number: 0, text: 'bad' }] }))
  const removed = f.saveDraft(draft, 'work-1', 'rewritten')
  assert(!removed.origins['work-1']?.length)
  const rebound = f.bindChat(draft, 'work-1', 'second-chat')
  const p = f.mark(rebound, 'work-1', draft.drafts['work-1'])
  assert.deepEqual(f.current(p, 'work-1')?.origins, [{ ...origin, context: b.contexts['work-1'] }])
  assert.deepEqual(f.loadBoard(JSON.parse(JSON.stringify(p))), p)
  assert(!JSON.stringify(p.plan).includes('first-chat'))
  const final = f.mark(f.mark(p, 'review', '继续'), 'result', 'approved')
  assert(!f.publish(final).includes('first-chat'))
  assert(!f.publish(final).includes('message-3'))
})
test('a chat tied to outdated inputs is never silently reused for a new approval', () => {
  const b = full()
  assert.equal(typeof f.bindChat, 'function')
  const p = f.bindChat(b, 'review', 'analysis-1')
  const updated = f.mark(p, 'work-1', '场地紧张')
  assert(f.chatOutdated(updated, 'review'))
  assert(!f.chatOutdated(p, 'review'))
  const origin = { session: 'analysis-1', message: 'a1', segments: [{ number: 1, text: '旧判断' }] }
  assert.throws(() => f.appendExcerpt(updated, 'review', origin))
  assert(!f.chatOutdated(f.bindChat(updated, 'review', 'analysis-2'), 'review'))
  assert(f.chatOutdated(f.record(p, { ...note, targets: ['review'] }), 'review'))
  const reloaded = f.loadBoard(JSON.parse(JSON.stringify(updated)))
  assert(f.chatOutdated(reloaded, 'review'))
  assert(!JSON.stringify(p.plan).includes('analysis-1'))
})
test('a sourced record blocks use, including on an as yet unapproved card', () => {
  const b = full()
  delete b.log.result
  let p = f.record(b, { ...note, targets: ['result'], source: { card: 'work-1', version: 1 } })
  p = f.mark(f.mark(p, 'work-1', '新地点'), 'review', '新的计划')
  assert.equal(f.statuses(p).result, 'blocked')
  assert.throws(() => f.briefFor(p, 'result'))
})
test('appending an identical result after clearing cannot corrupt reload', () => {
  const b = f.bindChat(full(), 'work-1', 'thread')
  const cleared = f.saveDraft(b, 'work-1', '')
  const source = {
    session: 'thread',
    message: 'id',
    segments: [{ number: 1, text: b.log['work-1'][0].text }],
  }
  assert.throws(() => f.appendExcerpt(cleared, 'work-1', source))
  assert.deepEqual(f.loadBoard(JSON.parse(JSON.stringify(cleared))), cleared)
})
test('changes after collecting need explicit review of the old excerpt', () => {
  const b = f.bindChat(full(), 'work-1', 'one')
  const before = f.appendExcerpt(b, 'work-1', {
    session: 'one',
    message: 'earlier',
    segments: [{ number: 1, text: '18 seats' }],
  })
  const changed = f.record(before, note)
  const text = changed.drafts['work-1']
  assert(f.earlierExcerpts(changed, 'work-1'))
  assert.throws(() => f.mark(changed, 'work-1', text))
  const confirmed = f.mark(changed, 'work-1', text, true)
  assert.equal(f.statuses(confirmed)['work-1'], 'approved')
  assert.deepEqual(f.current(confirmed, 'work-1')?.origins?.[0].context?.refs, [])
  assert.equal(f.current(confirmed, 'work-1')?.refs?.length, 1)
})
