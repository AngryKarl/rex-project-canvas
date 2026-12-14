import test from 'node:test'
import assert from 'node:assert/strict'
import { readPlanning } from '../src/planning.ts'
import { start, bindChat } from '../src/flow.ts'
import { planGoal } from '../src/planner.ts'
import { bindLead } from '../src/lead.ts'
const p = bindLead(
  bindChat(start(planGoal('Compare four delivery options.')), 'brief', 'brief-chat'),
  'review-chat',
  false,
)
const job = { goal: 'Study a different market.', session: 'plan-chat' }
test('resume only a valid separate planning draft, never a card or project review session', () => {
  assert.deepEqual(readPlanning(job, [p]), job)
  assert.equal(readPlanning(undefined, [p]), undefined)
  for (const raw of [
    null,
    [],
    {},
    { ...job, session: 'brief-chat' },
    { ...job, session: 'review-chat' },
    { ...job, goal: '' },
    { ...job, session: '' },
    { ...job, goal: 'x'.repeat(2001) },
    { ...job, session: 'x'.repeat(256) },
    { ...job, reply: 'do not restore a model plan' },
  ])
    assert.equal(readPlanning(raw, [p]), undefined)
})

import { localBlueprint, materialize } from '../src/orchestrate.ts'
import { record, mark, retire, loadBoard, briefFor, recordNeedsReview, statuses } from '../src/flow.ts'
import { agenda } from '../src/agenda.ts'

const goal = '为读书会策划活动，比较场地、预算和报名，人数上限 18 人。'
const make = (targets = ['work-1']) =>
  materialize({ ...localBlueprint(goal), memories: [{ text: '18 人', targets }] }, [0])

test('goal excerpts track the first approved brief, reject partial numbers, and never block the brief itself', () => {
  assert.throws(() => make(['brief', 'work-1']))
  for (const size of ['12', '118']) {
    const changed = loadBoard(mark(make(), 'brief', goal.replace('18', size)))
    assert.equal(statuses(changed)['work-1'], 'blocked')
    assert.throws(() => briefFor(changed, 'work-1'))
    assert.throws(() => mark(changed, 'work-1', '旧文'))
    assert.equal(agenda(changed).items.find((n) => n.id === 'work-1')?.reason, 'evidence')
    const next = retire(changed, changed.records[0].id)
    assert.equal(statuses(next)['work-1'], 'ready')
    assert.ok(briefFor(next, 'work-1').includes(size + ' 人'))
  }
})

test('an unrelated edit preserves a goal excerpt but a changed limit needs a sourced revision', () => {
  const initial = mark(make(), 'brief', goal + ' 不限场地。')
  assert.equal(recordNeedsReview(initial, initial.records[0]), false)
  const first = mark(initial, 'work-1', '原计划')
  const second = mark(first, 'brief', goal.replace('18', '12'))
  assert.equal(statuses(second)['work-1'], 'stale')
  assert.throws(() => briefFor(second, 'work-1'))
  const revised = loadBoard(
    record(
      second,
      { kind: 'memory', text: '12 人', why: '', targets: ['work-1'], source: { card: 'brief', version: 2 } },
      first.records[0].id,
    ),
  )
  assert.doesNotMatch(briefFor(revised, 'work-1'), /18 人/)
  assert.deepEqual(revised.log['work-1'][0].refs, [first.records[0].id])
  const forged = structuredClone(revised)
  forged.records[0].text = '10 人'
  assert.throws(() => loadBoard(forged))
})

test('never reattach a stale quote by changing the version, padding, or citing a partial number', () => {
  const p = mark(make(), 'brief', goal.replace('18', '12'))
  const put = (text: string, manual = false) =>
    record(
      p,
      {
        kind: 'memory',
        text,
        why: '说明',
        targets: ['work-1'],
        ...(manual ? {} : { source: { card: 'brief', version: 1 } }),
      },
      p.records[0].id,
    )
  for (const text of ['18 人', ' 18 人 ', '2 人', '16 人']) assert.throws(() => put(text))
  assert.throws(() => put('  18 人 ', true))
  const revised = loadBoard(put('12 人'))
  const next = mark(revised, 'brief', goal.replace('18', '15'))
  const prev = next.records.at(-1)!
  const amend = (text: string) =>
    record(
      next,
      { kind: 'memory', text, why: '', targets: prev.targets, source: { card: 'brief', version: 2 } },
      prev.id,
    )
  assert.throws(() => amend('12 人'))
  assert.throws(() => amend('5 人'))
  const corrected = loadBoard(amend('15 人'))
  assert.match(briefFor(corrected, 'work-1'), /15 人/)
  assert.equal(corrected.records.at(-1)?.goalQuote, true)
  assert.equal(statuses(loadBoard(retire(corrected, corrected.records.at(-1)!.id)))['work-1'], 'ready')
})

test('before approval, changing recipients alone cannot silently detach a goal excerpt', () => {
  const p = make()
  const next = record(p, { kind: 'memory', text: '18 人', why: '', targets: ['work-2'] }, p.records[0].id)
  assert.equal(statuses(mark(next, 'brief', goal.replace('18', '12')))['work-2'], 'blocked')
})
