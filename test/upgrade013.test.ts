import assert from 'node:assert/strict'
import test from 'node:test'
import { capability, defaults, executionMode } from '../src/capabilities.ts'
import {
  addCard,
  briefFor,
  canRemoveCard,
  canRemoveLink,
  loadBoard,
  mark,
  publish,
  record,
  removeCard,
  removeLink,
  revise,
  start,
  statuses,
} from '../src/flow.ts'
import { planGoal, validatePlan } from '../src/planner.ts'
import { assertPreset, requestSession, TEXT_PRESET, CALCULATOR_PRESET } from '../src/preset.ts'

test('publish separates deliverable-only export from full internal archive', () => {
  let b = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  b = mark(b, 'brief', '周六下午书店读书会')
  b = mark(b, 'work-1', '书店二楼 18 座')
  b = mark(b, 'work-2', '内部预算上限 600 元')
  b = mark(b, 'work-3', '预计 16 人报名')
  b = mark(b, 'review', '二楼 16 人，预算 600 元')
  b = mark(b, 'result', '周六下午独立书店二楼读书会，限 16 人，免费参加。')

  const full = publish(b)
  const external = publish(b, 'deliverable')
  assert(full.includes('内部预算上限 600 元') && full.includes('限 16 人'))
  assert(external.includes('限 16 人'))
  assert(!external.includes('600 元'), 'Deliverable-only export must not leak internal budget')
  assert(!external.includes('## '), 'Deliverable-only export should contain only the final deliverable section')
})

test('DAG topology supports 3-12 cards, safe add/remove card and unlink without breaking provenance', () => {
  let b = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  assert.equal(b.plan.cards.length, 6)

  // Add cards up to 12
  let lastId = ''
  while (b.plan.cards.length < 12) {
    const added = addCard(b, true, 'brief')
    b = added.board
    lastId = added.id
  }
  assert.equal(b.plan.cards.length, 12)
  assert.throws(() => addCard(b, true, 'brief'), /Card limit/)
  assert.throws(() =>
    validatePlan({
      ...b.plan,
      cards: [
        ...b.plan.cards.slice(0, -1),
        { ...b.plan.cards[1], id: 'work-extra' },
        { ...b.plan.cards.at(-1)!, depends: [...b.plan.cards.at(-1)!.depends, 'work-extra'] },
      ],
    }),
  )

  // Newly added unapproved card can be cleanly removed
  assert.equal(canRemoveCard(b, lastId), true)
  assert.equal(canRemoveCard(b, 'brief'), false)
  assert.equal(canRemoveCard(b, 'result'), false)
  b = removeCard(b, lastId)
  assert.equal(b.plan.cards.length, 11)

  // Card with approved history or record reference cannot be removed (preserves immutable provenance)
  b = mark(b, 'brief', '目标')
  b = mark(b, 'work-1', '已确认场地')
  assert.equal(canRemoveCard(b, 'work-1'), false)
  assert.throws(() => removeCard(b, 'work-1'))

  b = record(b, { kind: 'memory', text: '仅限二楼', why: '', targets: ['work-2'] })
  assert.equal(canRemoveCard(b, 'work-2'), false)

  // Unlink works when DAG remains valid and refuses when it would detach a branch
  let g = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  // Add an extra edge brief -> review, then remove it
  const review = g.plan.cards.find((c) => c.id === 'review')!
  g = revise(g, { ...review, depends: [...review.depends, 'brief'] })
  assert.equal(canRemoveLink(g, 'brief', 'review'), true)
  g = removeLink(g, 'brief', 'review')
  assert(!g.plan.cards.find((c) => c.id === 'review')!.depends.includes('brief'))
  // Removing brief -> work-1 would leave work-1 with 0 dependencies -> refused
  assert.equal(canRemoveLink(g, 'brief', 'work-1'), false)
  assert.throws(() => removeLink(g, 'brief', 'work-1'))
})

test('tiered DSH native agent mode requires explicit opt-in, rejects conflict with calculator, and updates prompt safely', () => {
  const projection = (preset: unknown) => ({
    projections: {
      faceOf: (key: string) => ({ getSnapshot: () => (key === 'agentPreset' ? preset : undefined) }),
    },
  })

  // Native mode requests workspace default without REX sandbox override
  assert.deepEqual(requestSession('ws-1', 'native'), { workspaceId: 'ws-1' })
  assert.doesNotThrow(() => assertPreset(projection('standard'), 'native'))
  assert.doesNotThrow(() => assertPreset(projection(undefined), 'native'))
  assert.throws(() => assertPreset(projection(TEXT_PRESET), 'native'))
  assert.throws(() => assertPreset(projection(CALCULATOR_PRESET), 'native'))

  let b = start(planGoal('比较三家物流商的时效、价格和服务，输出选型建议'))
  b = mark(b, 'brief', '比较三家物流商')
  const card = b.plan.cards.find((c) => c.id === 'work-1')!
  const base = defaults(card, 'brief')

  // Default is text-only
  assert.equal(executionMode(undefined), 'text')
  assert.match(briefFor(b, 'work-1'), /不要使用工具/)

  // Mutual exclusion: calculator + native fails closed
  assert.throws(() => capability({ ...base, calculator: true, native: true }, card, 'brief'))
  assert.throws(() => capability({ ...base, native: 'yes' }, card, 'brief'))

  // Explicit native opt-in survives serialization, updates brief policy, and invalidates prior approvals
  b = mark(b, 'work-1', '初步结论')
  const withNative = loadBoard(
    revise(b, card, capability({ ...base, calculator: false, native: true }, card, 'brief')),
  )
  assert.equal(executionMode(withNative.capabilities?.['work-1']), 'native')
  assert.equal(statuses(withNative)['work-1'], 'stale')
  const nativePrompt = briefFor(withNative, 'work-1')
  assert.match(nativePrompt, /已授权的工具/)
  assert.doesNotMatch(nativePrompt, /不要使用工具/)
})
