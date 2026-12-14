import assert from 'node:assert/strict'
import test from 'node:test'
import { planGoal } from '../src/planner.ts'
import { impact, impactRole, linkRole } from '../src/impact.ts'

const plan = planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案')
const approved = Object.fromEntries(plan.cards.map(({ id }) => [id, 'approved']))
const empty = { roots: [], affected: [], links: [] }
const venue = {
  roots: ['work-1'],
  affected: ['review', 'result'],
  links: [
    ['work-1', 'review'],
    ['review', 'result'],
  ],
}

test('preview follows outgoing links only, even when another branch has a draft', () => {
  const preview = impact(plan, { ...approved, 'work-2': 'draft' }, 'work-1')
  assert.deepEqual(preview, venue)
  assert.equal(impactRole(preview, 'work-1'), 'root')
  assert.equal(impactRole(preview, 'work-2'), 'unrelated')
  assert.equal(impactRole(preview, 'review'), 'direct')
  assert.equal(impactRole(preview, 'result'), 'indirect')
})

test('previewing a terminal or missing card cannot spotlight unrelated cards', () => {
  assert.deepEqual(impact(plan, {}, 'result'), { ...empty, roots: ['result'] })
  assert.deepEqual(impact(plan, { review: 'stale' }, 'missing'), empty)
  assert.equal(impactRole(impact(plan, approved), 'work-1'), undefined)
})

test('a draft reaches only existing work that now needs review', () => {
  const changed = { ...approved, 'work-1': 'draft', review: 'stale', result: 'stale' }
  assert.deepEqual(impact(plan, changed), venue)
  assert.deepEqual(impact(plan, { ...changed, result: 'blocked' }), {
    roots: ['work-1'],
    affected: ['review'],
    links: [['work-1', 'review']],
  })
  assert.deepEqual(impact(plan, approved), empty)
})

test('a reapproved input is traced only to the copy that used its earlier version', () => {
  const states = { ...approved, review: 'stale', result: 'stale' }
  assert.deepEqual(
    impact(plan, states, undefined, [
      ['work-1', 'review'],
      ['work-1', 'review'],
      ['brief', 'review'],
      ['brief', 'work-2'],
    ]),
    venue,
  )
  assert.deepEqual(impact(plan, states), {
    roots: ['review'],
    affected: ['result'],
    links: [['review', 'result']],
  })
})

test('multiple causes share one affected card and preserve each causal link', () => {
  const trace = impact(plan, {
    ...approved,
    'work-1': 'stale',
    'work-2': 'draft',
    review: 'stale',
    result: 'stale',
  })
  assert.deepEqual(trace, {
    ...venue,
    roots: ['work-1', 'work-2'],
    links: [
      ['work-1', 'review'],
      ['work-2', 'review'],
      ['review', 'result'],
    ],
  })
})

test('a shortcut in an edited graph wins over an indirect route, regardless of card order', () => {
  const edited = {
    ...plan,
    cards: plan.cards
      .map((card) => (card.id === 'result' ? { ...card, depends: ['review', 'work-1'] } : card))
      .reverse(),
  }
  const trace = impact(edited, {}, 'work-1')
  assert.equal(impactRole(trace, 'result'), 'direct')
  assert.equal(impactRole(trace, 'review'), 'direct')
  assert.equal(trace.links.length, 3)
  assert.equal(trace.affected.length, 2)
})

test('direct and indirect edges remain distinct from untouched inputs', () => {
  const trace = impact(plan, {}, 'work-1')
  assert.equal(linkRole(trace, 'work-1', 'review'), 'direct')
  assert.equal(linkRole(trace, 'review', 'result'), 'indirect')
  assert.equal(linkRole(trace, 'work-2', 'review'), 'unrelated')
  assert.equal(linkRole(undefined, 'work-2', 'review'), undefined)
})
