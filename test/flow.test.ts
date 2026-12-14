import test from 'node:test'
import assert from 'node:assert/strict'
import { planGoal } from '../src/planner.ts'
import { start, mark, revise, saveDraft, statuses, briefFor, publish, loadBoard } from '../src/flow.ts'
const initial = () => start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
test('card handoffs require a human check, withhold changed inputs and keep parallel branches intact', () => {
  let p = initial()
  assert.equal(statuses(p).review, 'blocked')
  assert.throws(() => mark(p, 'work-1', '潜在场地'))
  assert.throws(() => mark(p, 'brief', ' '))
  assert.throws(() => publish(p))
  for (const n of p.plan.cards) p = mark(p, n.id, n.title + ' 的确认稿。')
  assert(publish(p).includes('预算 的确认稿。'))
  assert.deepEqual(loadBoard(JSON.parse(JSON.stringify(p))), p)
  assert(!briefFor(p, 'work-2').includes('场地 的确认稿。'))
  const next = saveDraft(p, 'work-1', '场地延期')
  assert.equal(statuses(next)['work-1'], 'draft')
  assert.equal(statuses(next)['work-2'], 'approved')
  assert.equal(statuses(next).review, 'stale')
  assert.equal(statuses(next).result, 'stale')
  assert.throws(() => publish(next))
  assert.throws(() => briefFor(next, 'review'))
  const updated = mark(next, 'work-1', '场地延期')
  assert.match(briefFor(updated, 'review'), /场地延期/)
  assert.equal(statuses(updated).review, 'stale')
  assert.deepEqual(p.log['work-1'], updated.log['work-1'].slice(0, 1))
  assert.equal(statuses(mark(updated, 'review', '新方案')).result, 'stale')
})
test('task edits, links and invalid plans', () => {
  let p = initial()
  p = mark(p, 'brief', '确定范围')
  p = mark(p, 'work-1', '需要复核')
  const n = p.plan.cards[1]
  const changed = revise(p, { ...n, task: '整理新的场地要求' })
  assert.equal(statuses(changed)[n.id], 'stale')
  assert.throws(() => revise(p, { ...n, depends: ['result'] }))
  assert.throws(() => loadBoard({ ...p, plan: { ...p.plan, cards: [] } }))
  assert.throws(() => loadBoard({ ...p, log: { result: [{ text: '伪造记录' }] } }))
})
test('private binding data is never exported or shared with other cards', () => {
  let p = initial()
  p.sessions['work-1'] = 'local-id'
  for (const n of p.plan.cards) p = mark(p, n.id, n.title + ' 已检查')
  assert(!publish(p).includes('local-id'))
  assert(!briefFor(p, 'review').includes('local-id'))
  assert.throws(() => mark(p, 'result', 'X'.repeat(12001)))
})
test('clearing an approved result suspends downstream use until restored', () => {
  const p = mark(initial(), 'brief', 'Current scope')
  const next = saveDraft(p, 'brief', '')
  assert.equal(statuses(next).brief, 'draft')
  assert.throws(() => briefFor(next, 'work-1'))
  const restored = saveDraft(next, 'brief', 'Current scope')
  assert.equal(statuses(restored).brief, 'approved')
  assert.equal(mark(restored, 'brief', 'Current scope').log.brief.length, 1)
})
test('the approved scope supersedes the initial wording in downstream briefs', () => {
  const p = mark(initial(), 'brief', 'A revised event goal')
  const text = briefFor(p, 'work-1')
  assert(text.includes('A revised event goal'))
  assert(!text.includes(p.plan.goal))
})

test('an old subject is not injected into downstream task instructions after scope changes', () => {
  let b = start(planGoal('为旧名书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  b = mark(b, 'brief', 'A revised scope')
  for (const c of b.plan.cards.slice(1)) {
    assert(!briefFor(b, c.id).includes('旧名书店'))
    b = mark(b, c.id, c.title)
  }
  assert(!publish(b).includes('旧名书店'))
})
