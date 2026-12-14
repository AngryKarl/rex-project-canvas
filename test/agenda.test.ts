import assert from 'node:assert/strict'
import test from 'node:test'
import { agenda } from '../src/agenda.ts'
import {
  appendExcerpt,
  bindChat,
  mark,
  record,
  retire,
  revise,
  saveDraft,
  start,
  statuses,
  type Board,
  type Entry,
} from '../src/flow.ts'
import { planGoal } from '../src/planner.ts'

const initial = () => start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
function complete() {
  let p = initial()
  for (const card of p.plan.cards) p = mark(p, card.id, card.title + ' v1')
  return p
}
function limit(text: string, targets = ['work-1']): Entry {
  return { kind: 'decision', text, targets, why: 'Input for human review' }
}
const item = (p: Board, id: string) => agenda(p).items.find((entry) => entry.id === id)!

test('agenda follows the last approved scope and never leaks local drafts or unshared records', () => {
  const p = initial()
  assert.equal(agenda(p).goal, p.plan.goal)
  assert.deepEqual(item(p, 'brief'), { id: 'brief', state: 'ready', waiting: [], changes: [] })
  const q = record(saveDraft(complete(), 'brief', 'Private draft'), limit('Private record', []))
  const a = agenda(q)
  assert.equal(a.goal, '明确目标 v1')
  assert.deepEqual([a.done, a.total, a.items.length], [0, 6, 6])
  assert.equal(a.items[0].reason, 'draft')
  assert.deepEqual(a.issues, [])
  assert(!JSON.stringify(a).includes('Private'))
  assert.deepEqual(agenda(mark(q, 'brief', 'Updated')).goal, 'Updated')
  assert.equal(agenda(complete()).done, 6)
})
test('prioritize actionable changes, identify exact input versions and distinguish blocked from ready', () => {
  const b = complete()
  const p = mark(b, 'work-1', 'New venue')
  const a = agenda(p)
  assert.deepEqual(a.items[0], {
    id: 'review',
    state: 'stale',
    reason: 'inputs',
    changes: [{ id: 'work-1', was: 1, now: 2 }],
    waiting: [],
  })
  assert.deepEqual(a.items[1], {
    id: 'result',
    state: 'stale',
    reason: 'inputs',
    changes: [],
    waiting: ['review'],
  })
  assert.equal(a.done, 4)
  assert.equal(item(p, 'work-2').state, 'approved')
  const q = saveDraft(mark(initial(), 'brief', 'A'), 'work-2', 'B')
  assert.deepEqual(
    agenda(q).items.map((x) => x.id),
    ['work-2', 'work-1', 'work-3', 'review', 'result', 'brief'],
  )
  assert.deepEqual(item(q, 'review').waiting, ['work-1', 'work-2', 'work-3'])
  assert.equal(item(q, 'review').state, 'blocked')
})
test('distinguish task edits, record changes, and evidence that must be refreshed', () => {
  const p = complete()
  assert.equal(item(revise(p, { ...p.plan.cards[1], check: 'Cost breakdown' }), 'work-1').reason, 'task')
  const draft = record(p, { ...limit('报名上限 18 人', ['review']), source: { card: 'work-1', version: 1 } })
  assert.equal(item(draft, 'review').reason, 'notes')
  const next = record(draft, limit('报名上限 12 人', ['review']))
  const changed = mark(next, 'work-1', 'v2')
  assert.equal(item(changed, 'review').reason, 'evidence')
  assert.deepEqual(agenda(changed).issues, [
    { kind: 'evidence', card: 'review', notes: [draft.records[0].id] },
  ])
  assert.deepEqual(agenda(retire(changed, draft.records[0].id)).issues, [])
  const q = record(p, { ...limit('Private', []), source: { card: 'work-1', version: 1 } })
  assert.deepEqual(agenda(mark(q, 'work-1', 'v2')).issues, [])
})
test('stale chats and still actionable excerpts expose only card IDs', () => {
  const id = 'work-1'
  const b = appendExcerpt(bindChat(complete(), id, 'original-chat'), id, {
    session: 'original-chat',
    message: 'private-message',
    segments: [{ number: 1, text: 'Only for this draft' }],
  })
  const q = record(b, limit('报名上限 18 人'))
  const issues = agenda(q).issues
  assert.deepEqual(issues, [
    { kind: 'chat', card: id, notes: [] },
    { kind: 'excerpt', card: id, notes: [] },
  ])
  assert(!JSON.stringify(agenda(q)).includes('original-chat'))
  const rebound = bindChat(q, id, 'new-chat')
  assert.deepEqual(agenda(rebound).issues, [issues[1]])
  assert.deepEqual(agenda(mark(rebound, id, q.drafts[id], true)).issues, [])
})
test('potential conflicts are grouped by target and metric and never alter approval rules', () => {
  let b = record(complete(), limit('报名上限 18 人', ['work-1', 'work-2']))
  b = record(b, limit('报名上限：12人', ['work-2', 'work-3']))
  b = record(b, limit('报名上限为 12.00 人', ['work-2']))
  b = mark(b, 'work-2', 'Checked')
  const before = structuredClone(b)
  const report = agenda(b)
  assert.deepEqual(report.issues, [
    { kind: 'conflict', card: 'work-2', notes: b.records.map((n) => n.id), metric: '报名上限' },
  ])
  assert.deepEqual(b, before)
  assert.deepEqual(agenda(b), report)
  assert.equal(statuses(b)['work-2'], 'approved')
  assert.equal(item(b, 'work-2').state, 'approved')
  const resolved = record(b, limit('报名上限 12 人', ['work-2']), b.records[0].id)
  assert.deepEqual(agenda(resolved).issues, [])
  const en = record(
    record(initial(), limit('Registration cap: 20 people')),
    limit('Registration cap: 15 people'),
  )
  assert.equal(agenda(en).issues[0].kind, 'conflict')
})
test('ignore different units, metrics, scopes, dates, min/max, equal quantities and ambiguous prose', () => {
  const b = record(initial(), limit('报名上限 18 人'))
  for (const note of [
    limit('报名下限 6 人'),
    limit('到场上限 12 人'),
    limit('报名上限 18.00 人'),
    limit('报名上限 15 组'),
    limit('报名上限 16 人', ['work-2']),
    limit('报名上限 12 人', []),
    { ...limit('报名上限 12 人'), kind: 'memory' as const },
    limit('报名上限 12 人，候补 6 人'),
    limit('报名上限 12-18 人'),
    limit('报名上限约为 12 人'),
  ])
    assert.deepEqual(agenda(record(b, note)).issues, [], note.text)
  for (const [a, z] of [
    ['活动日期 12 日', '活动日期 16 日'],
    ['2026-05-02', '2026-06-02'],
    ['预算 1 万元', '预算 10000 元'],
    ['Capacity 1 MB', 'Capacity 2 Mb'],
  ]) {
    assert.deepEqual(agenda(record(record(b, limit(a)), limit(z))).issues, [])
  }
})

test('compare formatted limits exactly, skipping estimates, missing metric names and dates', () => {
  const pair = (a: string, b: string) => agenda(record(record(initial(), limit(a)), limit(b))).issues
  for (const [a, b] of [
    ['约 20 人', '约 25 人'],
    ['最多 20 人', '最多 18 人'],
    ['报名约 18 人', '报名约 20 人'],
    ['报名预计 18 人', '报名预计 20 人'],
    ['Max 10 people', 'Max 20 people'],
    ['日期 20260101', '日期 20261212'],
  ])
    assert.deepEqual(pair(a, b), [], a)
  assert.equal(pair('预算上限 １，５００ 元', '预算上限 1500.00 元').length, 0)
  assert.equal(pair('预算上限 １，５００ 元', '预算上限 1400 元').length, 1)
  assert.equal(pair('报名人数不超过 18 人', '报名人数不少于 12 人').length, 0)
  assert.equal(pair('报名人数不超过 18 人', '报名人数不超过 12 人').length, 1)
})
