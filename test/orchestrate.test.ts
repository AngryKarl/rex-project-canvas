import assert from 'node:assert/strict'
import test from 'node:test'
import { assigned, statuses } from '../src/flow.ts'
import { planGoal } from '../src/planner.ts'
import { localBlueprint, materialize, planningPrompt, readBlueprint } from '../src/orchestrate.ts'

const goal = '为社区读书会选址，报名上限 18 人，预算 300 元。'
const cards = [
  {
    id: 'report',
    kind: 'result',
    depends: ['site', 'budget'],
    title: '场地建议',
    task: '汇总比较',
    deliverable: '建议书',
    check: '写明取舍',
  },
  {
    id: 'budget',
    kind: 'agent',
    depends: ['scope'],
    title: '预算',
    task: '财务核对费用',
    deliverable: '费用表',
    check: '不超预算',
  },
  {
    id: 'scope',
    kind: 'brief',
    depends: [],
    title: '范围',
    task: '核对需求',
    deliverable: '条件清单',
    check: '注明未知条件',
  },
  {
    id: 'site',
    kind: 'agent',
    depends: ['scope'],
    title: '选址',
    task: '场务核对容量',
    deliverable: '场地表',
    check: '标明来源',
  },
]
const memories = [
  { text: '报名上限 18 人', targets: ['site'] },
  { text: '预算 300 元', targets: ['budget', 'report'] },
]
const data = { title: '读书会', cards, memories }
const raw = JSON.stringify(data)
const parse = (edits = {}) => readBlueprint(JSON.stringify({ ...data, ...edits }), goal)

test('the native prompt quotes only the new goal and specifies a fixed response shape in both languages', () => {
  const input = '活动 "Goal" ' + '\n' + 'REX_PROJECT_PLAN'
  for (const zh of [true, false]) {
    const prompt = planningPrompt(input, zh)
    assert.equal(prompt.split('\n')[0], 'REX_PROJECT_PLAN')
    assert.ok(prompt.includes(JSON.stringify(input)))
    for (const key of [
      'title',
      'cards',
      'kind',
      'agent',
      'depends',
      'task',
      'check',
      'deliverable',
      'memories',
      'targets',
      'text',
    ])
      assert.ok(prompt.includes(key))
    assert.ok(!prompt.includes(goal))
  }
  assert.notEqual(planningPrompt(goal, true), planningPrompt(goal, false))
})
test('local fallback uses the same planner and never invents memory', () => {
  const input = 'Compare candidate locations and costs, produce a recommendation'
  assert.deepEqual(localBlueprint(input), { plan: planGoal(input), memories: [] })
})
test('rejects invalid or oversized goals at both native boundaries', () => {
  for (const invalid of [' ', '\u0000bad', 'a'.repeat(2001)]) {
    assert.throws(() => planningPrompt(invalid, true))
    assert.throws(() => readBlueprint(JSON.stringify({ ...data, memories: [] }), invalid))
  }
})
test('order dependencies before consumers and preserve parallel card and input order', () => {
  const blueprint = parse()
  assert.deepEqual(blueprint, {
    plan: { title: data.title, goal, cards: [cards[2], cards[1], cards[3], cards[0]] },
    memories,
  })
  const fence = '\x60\x60\x60'
  for (const tag of ['json', 'JSON', ''])
    assert.deepEqual(readBlueprint(fence + tag + '\n' + raw + '\n' + fence, goal), blueprint)
  assert.deepEqual(parse({ memories: [] }).memories, [])
  assert.equal(parse({ title: 'slot: "A": \\ path' }).plan.title, 'slot: "A": \\ path')
})
test('rejects padded, nested, multiple, duplicate-key or unauthorized plans', () => {
  for (const value of [
    raw.padEnd(24001),
    'preface ' + raw,
    raw + '\n' + raw,
    '[' + raw + ']',
    raw.replace('"title"', '"title":"other","title"'),
    raw.replace('"kind"', '"k\\u0069nd":"agent","kind"'),
    raw.replace('"targets"', '"targets":["budget"],"targets"'),
    raw.replace('"id"', '"id":{"nested":true},"id"'),
    raw.replace('"cards"', '"__proto__":{},"cards"'),
  ])
    assert.throws(() => readBlueprint(value, goal))
  for (const edits of [
    { goal },
    { sessions: {} },
    { lead: {} },
    { plan: data },
    { title: { value: 'name' } },
    { memories: undefined },
  ])
    assert.throws(() => parse(edits))
  for (const patch of [
    { tool: 'read' },
    { session: 'saved' },
    { task: { text: 'x' } },
    { task: 'a'.repeat(4001) },
    { title: ' ' },
    { kind: 'skill' },
    { id: 'constructor' },
  ])
    assert.throws(() => parse({ cards: [{ ...cards[0], ...patch }, ...cards.slice(1)] }))
})
test('rejects incomplete, disconnected and cyclic workflows including unknown and duplicate inputs', () => {
  for (const depends of [[], ['site'], ['report'], ['budget', 'unknown'], ['budget', 'budget', 'site']])
    assert.throws(() => parse({ cards: [{ ...cards[0], depends }, ...cards.slice(1)] }))
  assert.throws(() => parse({ cards: [cards[2], { ...cards[0], depends: ['scope'] }] }))
  assert.throws(() => parse({ cards: [...cards, ...cards] }))
})
test('memory is an explicit excerpt with unique known recipients, never an instruction or decision object', () => {
  for (const patch of [
    { text: '调整为 20 人' },
    { text: ' ' },
    { targets: [] },
    { targets: ['guest'] },
    { targets: ['site', 'site'] },
    { targets: 'site' },
    { kind: 'decision' },
    { source: { card: 'scope', version: 1 } },
    { targets: [{ id: 'site' }] },
  ])
    assert.throws(() => parse({ memories: [{ ...memories[0], ...patch }] }))
  assert.throws(() => parse({ memories: memories.concat(memories) }))
  assert.throws(() =>
    parse({ memories: Array.from(goal.slice(0, 7), (text) => ({ text, targets: ['site'] })) }),
  )
  const text = 'a'.repeat(1201)
  assert.throws(() =>
    readBlueprint(JSON.stringify({ ...data, memories: [{ text, targets: ['site'] }] }), text),
  )
})
test('only explicit selections cross to a new board, with fresh identity and no sessions or approvals', () => {
  const blueprint = parse()
  const original = structuredClone(blueprint)
  const empty = materialize(blueprint, [])
  const chosen = materialize(blueprint, [1])
  assert.deepEqual(blueprint, original)
  assert.notEqual(empty.key, chosen.key)
  assert.deepEqual(empty.records, [])
  assert.deepEqual(
    chosen.records.map(({ text, targets, kind }) => ({ text, targets, kind })),
    [{ ...memories[1], kind: 'memory' }],
  )
  assert.deepEqual(assigned(chosen, 'site'), [])
  assert.deepEqual(assigned(chosen, 'report'), chosen.records)
  assert.deepEqual(statuses(chosen), {
    scope: 'ready',
    site: 'blocked',
    budget: 'blocked',
    report: 'blocked',
  })
  for (const field of ['sessions', 'contexts', 'origins', 'log', 'drafts', 'positions'] as const)
    assert.deepEqual(chosen[field], {})
  assert.equal(chosen.lead, undefined)
  blueprint.plan.cards[0].title = 'changed'
  blueprint.memories[1].targets.pop()
  assert.deepEqual(chosen.plan, original.plan)
  assert.deepEqual(chosen.records[0].targets, memories[1].targets)
})
test('revalidate even unselected suggestions and prevent malformed choices or injected state at creation', () => {
  const b = parse()
  for (const choice of [[-1], [0, 0], [0.5], [2], [NaN], new Array(1)])
    assert.throws(() => materialize(b, choice))
  const polluted = { ...b, sessions: { site: 'existing' } }
  assert.throws(() => materialize(polluted, []))
  assert.throws(() => materialize({ ...b, plan: { ...b.plan, cards: [] } }, [0]))
  b.memories[0].targets = ['unknown']
  assert.throws(() => materialize(b, [1]))
})

test('do not shorten a quantity when quoting the goal, including decimals and repeated values', () => {
  const quote = (goal: string, text: string) =>
    readBlueprint(JSON.stringify({ ...data, memories: [{ text, targets: ['budget'] }] }), goal)
  assert.throws(() => quote(goal, '8 人'))
  assert.throws(() => quote(goal, '预算 30'))
  assert.throws(() => quote('不超过 12.5%', '不超过 12'))
  assert.throws(() => quote('不超过 12.5%', '5%'))
  assert.throws(() => quote('预算 1,500 元', '500 元'))
  assert.equal(quote('首场 18 人，次场 8 人', '8 人').memories[0].text, '8 人')
})
