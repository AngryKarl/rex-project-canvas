import assert from 'node:assert/strict'
import test from 'node:test'
import { planGoal, validatePlan, type Plan } from '../src/planner.ts'

const bookstore = '为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'
const examples = [
  [bookstore, '周末读书会', ['场地', '预算', '报名风险'], '活动方案'],
  ['比较三家物流商的时效、价格和服务，输出选型建议', '三家物流商', ['时效', '价格', '服务'], '选型建议'],
  [
    '研究独立开发者的痛点和付费意愿，交付产品立项备忘录',
    '独立开发者',
    ['痛点', '付费意愿'],
    '产品立项备忘录',
  ],
  [
    'Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.',
    'community podcast launch',
    ['audiences', 'costs', 'distribution'],
    'launch brief',
  ],
  [
    'Compare three foundries on lead time, pricing, and quality. Produce a shortlist.',
    'three foundries',
    ['lead time', 'pricing', 'quality'],
    'shortlist',
  ],
] as const

for (const [goal, subject, topics, output] of examples) {
  test('decomposes ' + subject, () => {
    const plan = planGoal(goal)
    assert.deepEqual(plan, planGoal(goal))
    assert.equal(plan.goal, goal)
    assert.ok(plan.title.includes(subject))
    const cards = plan.cards
    const branches = cards.slice(1, -2)
    assert.deepEqual(
      branches.map((card) => card.title),
      topics,
    )
    assert.equal(cards[0].id, 'brief')
    assert.equal(cards[0].kind, 'brief')
    branches.forEach((card) => {
      assert.equal(card.kind, 'agent')
      assert.deepEqual(card.depends, ['brief'])
      assert.ok(card.task.includes(card.title))
    })
    for (const key of ['task', 'deliverable', 'check'] as const) {
      assert.equal(new Set(branches.map((card) => card[key])).size, topics.length)
    }
    assert.equal(cards.at(-2)?.id, 'review')
    assert.deepEqual(
      cards.at(-2)?.depends,
      branches.map((card) => card.id),
    )
    assert.equal(cards.at(-1)?.id, 'result')
    assert.equal(cards.at(-1)?.kind, 'result')
    assert.equal(cards.at(-1)?.deliverable, output)
    assert.deepEqual(cards.at(-1)?.depends, ['review'])
  })
}

test('preserves purpose and folds overflow into the third work card', () => {
  const { cards } = planGoal('比较苗圃的土壤、水源、租金和交通，以便选定新址，输出选址建议')
  assert.match(cards[0].task, /选定新址/)
  assert.deepEqual(
    cards.slice(1, -2).map((c) => c.title),
    ['土壤', '水源', '租金、交通'],
  )
  assert.equal(cards.at(-1)?.title, '选址建议')
})

test('orders the proposed stages at review', () => {
  const { cards } = planGoal('筹备春季市集，先选址，再安排摊位，最后邀请摊主，交付筹备计划')
  assert.deepEqual(
    cards.slice(1, -2).map((c) => c.title),
    ['选址', '安排摊位', '邀请摊主'],
  )
  assert.match(cards.at(-2)!.task, /交接/)
  const en = planGoal('Plan an orchard. First survey the plot, then select trees. Write a proposal.')
  assert.deepEqual(
    en.cards.slice(1, -2).map((c) => c.title),
    ['survey the plot', 'select trees'],
  )
  assert.equal(en.cards.at(-1)?.title, 'proposal')
})

test('makes distinct editable work for an unrecognized subject', () => {
  const p = planGoal('Organize a brass quintet recital')
  const branches = p.cards.slice(1, -2)
  assert.ok(branches.every((c) => !c.task.includes('brass quintet recital')))
  assert.equal(new Set(branches.map((c) => c.check)).size, branches.length)
  p.cards[1].task = 'Confirm availability of the musicians.'
  const copy = validatePlan(p)
  assert.deepEqual(copy, p)
  copy.cards[1].depends.pop()
  assert.deepEqual(p.cards[1].depends, ['brief'])
})

test('rejects blank, malformed or oversized goals', () => {
  for (const goal of [' ', 'x'.repeat(2001), 'text\u0000']) assert.throws(() => planGoal(goal), TypeError)
})

test('accepts an edited graph and rejects invalid fields and disconnected or cyclic graphs', () => {
  const modified = planGoal(bookstore)
  modified.cards[2].depends = ['work-1']
  assert.deepEqual(validatePlan(modified), modified)
  function invalid(edit: (plan: Plan) => void) {
    const plan = planGoal(bookstore)
    edit(plan)
    assert.throws(() => validatePlan(plan), TypeError)
  }
  invalid((p) => Object.assign(p, { extra: true }))
  invalid((p) => Object.assign(p.cards[1], { extra: true }))
  invalid((p) => {
    p.cards[1].task = ' '
  })
  invalid((p) => {
    p.cards[1].kind = 'result'
  })
  invalid((p) => {
    p.cards[0].kind = 'agent'
  })
  invalid((p) => {
    p.cards[1].depends = []
  })
  invalid((p) => {
    p.cards[1].depends = ['brief', 'brief']
  })
  invalid((p) => {
    p.cards[1].depends = ['missing']
  })
  invalid((p) => {
    p.cards[1].depends = ['review']
  })
  invalid((p) => {
    p.cards[1].depends = ['work-1']
  })
  invalid((p) => {
    p.cards.at(-2)!.depends.pop()
  })
  invalid((p) => {
    p.cards[1].id = 'brief'
  })
  invalid((p) => {
    p.cards.push({ ...p.cards[1], id: 'work-4' })
  })
  invalid((p) => {
    p.cards = p.cards.slice(0, 2)
  })
  for (const id of ['constructor', '__proto__', 'prototype', '../card', 'a b']) {
    invalid((p) => {
      p.cards[1].id = id
      p.cards.at(-2)!.depends[0] = id
    })
  }
})

test('separates trailing purpose, a deliverable label and conjunctions in the subject', () => {
  const zh = planGoal('评估翠鸟栖息地，比较植被，水质和噪声，交付物：一份建议书，以便选定保护区')
  assert.deepEqual(
    zh.cards.slice(1, -2).map((c) => c.title),
    ['植被', '水质', '噪声'],
  )
  assert.equal(zh.cards.at(-1)?.title, '建议书')
  assert.match(zh.cards[0].task, /选定保护区/)
  const en = planGoal(
    'Plan a workshop for teachers and parents. Compare venues and costs. Deliver a memo so that organizers can choose.',
  )
  assert.deepEqual(
    en.cards.slice(1, -2).map((c) => c.title),
    ['venues', 'costs'],
  )
  assert.equal(en.cards.at(-1)?.title, 'memo')
  assert.match(en.cards[0].task, /organizers can choose/)
})

test('an extra sentence after the requested deliverable remains part of the brief only', () => {
  const goal = '书店周末活动，比较预算、场地和报名风险，输出执行建议。读本支出上限 200 元。'
  const p = planGoal(goal)
  assert.equal(p.goal, goal)
  assert.equal(p.cards.at(-1)?.title, '执行建议')
})
