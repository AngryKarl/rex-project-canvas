import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults } from '../src/capabilities.ts'
import { changeBrief } from '../src/changeBrief.ts'
import { loadBoard, mark, record, retire, revise, saveDraft, start, type Board } from '../src/flow.ts'
import { planGoal } from '../src/planner.ts'

const plan = planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案')
const review = plan.cards.find((c) => c.id === 'review')!
const lead = (p: Board, keys: string[] = []) => changeBrief(p, true, 'work-1', 'review', keys)
const approved = () => {
  const p = record(start(plan), {
    kind: 'memory',
    targets: ['review'],
    text: 'PRIVATE-NOTE',
    why: 'PRIVATE-REASON',
  })
  return plan.cards.reduce((board, c) => mark(board, c.id, 'BODY-' + c.id), p)
}
const updated = () => mark(approved(), 'work-1', '18 seats')

test('a single handoff includes only metadata, impact and one decision until evidence is selected', () => {
  const p = { ...updated(), leadChat: { session: 'LEAD-ID' }, sessions: { 'work-1': 'CARD-ID' } }
  const { text, evidence, fresh } = lead(p)
  assert.equal(fresh, false)
  assert.match(text, /场地 v1 → v2/)
  assert.match(text, /综合判断/)
  assert.match(text, /活动方案/)
  assert.equal(text.match(/？/g)?.length, 1)
  assert(!text.includes(p.plan.goal))
  assert(!text.includes(p.key))
  assert.doesNotMatch(text, /预算|报名风险|18 seats|BODY-|PRIVATE-|LEAD-ID|CARD-ID/)
  assert.equal(evidence.length, 1)
  assert.equal(evidence[0].text, '18 seats')
  const quote = lead(loadBoard(p), [evidence[0].key]).text
  assert.match(quote, /18 seats/)
  assert.doesNotMatch(quote, /BODY-|PRIVATE-|LEAD-ID|CARD-ID/)
  assert.equal(lead(p).text, text)
})

test('project changes omit stable branches and handle draft, pending, and complete projects', () => {
  const initial = approved()
  assert.match(changeBrief(start(plan), false).text, /Approved 0\/6/)
  assert.match(changeBrief(initial, false).text, /Approved 6\/6/)
  const p = saveDraft(initial, 'work-1', 'DRAFT')
  const pending = changeBrief(p, false)
  assert.equal(pending.evidence.length, 0)
  assert.match(pending.text, /draft awaiting approval/)
  assert.doesNotMatch(pending.text, /DRAFT|BODY-|预算|报名风险/)
  const changed = changeBrief(updated(), false)
  assert.match(changed.text, /场地 v1 → v2/)
  assert.match(changed.text, /waiting for upstream approval/)
  assert.doesNotMatch(changed.text, /18 seats|预算|报名风险/)
  assert.equal(changed.evidence.length, 1)
  assert.equal(changeBrief(initial, false, 'brief', 'work-1').evidence.length, 0)
})

test('changed selection keys fail closed across projects, edges, versions, drafts and scope reduction', () => {
  const p = updated()
  const keys = [lead(p).evidence[0].key]
  assert.throws(() => changeBrief(p, true, 'work-1'))
  assert.throws(() => changeBrief(p, true, undefined, 'review'))
  assert.throws(() => changeBrief(p, true, 'work-1', 'result'))
  assert.throws(() => lead(updated(), keys))
  assert.throws(() => changeBrief(p, true, 'work-2', 'review', keys))
  assert.throws(() => changeBrief(p, true, undefined, undefined, keys))
  assert.throws(() => lead(mark(p, 'work-1', '12 seats'), keys))
  assert.throws(() => lead(saveDraft(p, 'work-1', 'pending'), keys))
  const hidden = revise(p, review, { ...defaults(review, 'brief'), inputs: ['work-2'] })
  assert.equal(lead(hidden).fresh, true)
  assert.match(lead(hidden).text, /仅依赖/)
  assert.equal(lead(hidden).evidence.length, 0)
  assert.equal(changeBrief(hidden, false).evidence.length, 0)
  assert.throws(() => lead(hidden, keys))
  assert.doesNotMatch(lead(hidden).text, /BODY-|18 seats/)
})

test('a previously bound chat is unsafe with limited goal, notes or revoked recipients', () => {
  const p = approved()
  const base = defaults(review, 'brief')
  assert.equal(lead(revise(p, review, { ...base, goal: false })).fresh, true)
  assert.equal(lead(revise(p, review, { ...base, notes: 'decisions' })).fresh, true)
  const same = record(p, { ...p.records[0], text: 'new note' }, p.records[0].id)
  assert.equal(lead(same).fresh, false)
  assert.equal(lead(retire(same, same.records[1].id)).fresh, true)
  const reduced = record(p, { ...p.records[0], targets: [] }, p.records[0].id)
  assert.equal(lead(reduced).fresh, true)
  const result = plan.cards.find((c) => c.kind === 'result')!
  const rerouted = revise(p, { ...result, depends: ['review', 'work-1'] })
  const removed = revise(rerouted, { ...review, depends: review.depends.filter((k) => k !== 'work-1') })
  assert.equal(changeBrief(removed, false).fresh, true)
})

test('quoted titles do not reintroduce the goal and excerpts are short, literal data', () => {
  const p = updated()
  const next = revise(p, { ...review, title: 'summary of ' + plan.goal })
  assert(!lead(next).text.includes(plan.goal))
  const long = mark(p, 'work-1', 'a\nb "c" ' + '😊'.repeat(400) + 'TAIL')
  const { evidence } = lead(long)
  assert.equal(Array.from(evidence[0].text).length, 361)
  assert(!evidence[0].text.includes('TAIL'))
  assert(lead(long, [evidence[0].key]).text.includes(JSON.stringify(evidence[0].text)))
})

test('new lead chat remembers its access boundary until a further scope change', async () => {
  const { bindLeadChat } = await import('../src/lead.ts')
  const p = bindLeadChat(approved(), 'first')
  const base = defaults(review, 'brief')
  const limited = revise(p, review, { ...base, inputs: ['work-2'] })
  assert.equal(lead(limited).fresh, true)
  const bound = bindLeadChat(limited, 'isolated')
  assert(!JSON.stringify(bound.leadChat).includes('BODY-'))
  assert.equal(lead(loadBoard(JSON.parse(JSON.stringify(bound)))).fresh, false)
  assert.equal(lead(mark(bound, 'work-2', 'updated')).fresh, false)
  assert.equal(lead(revise(bound, review, { ...base, inputs: [] })).fresh, true)
  assert.equal(lead(retire(bound, bound.records[0].id)).fresh, true)
  assert.equal(lead(revise(bound, review, base)).fresh, true)
})

test('a stale decision asks for review without quoting its private terms or inferring a result', () => {
  const original = record(approved(), {
    kind: 'decision',
    text: 'PRIVATE-TERMS',
    why: 'PRIVATE-REASON',
    targets: ['review'],
    source: { card: 'work-1', version: 1 },
  })
  const p = mark(original, 'work-1', '18 seats')
  const prompt = lead(p, [lead(p).evidence[0].key]).text
  assert.match(prompt, /18 seats/)
  assert.match(prompt, /是否仍适用/)
  assert.doesNotMatch(prompt, /PRIVATE-|BODY-/)
  assert.match(changeBrief(p, false).text, /whether its decision or constraint still applies/)
  assert.doesNotMatch(lead(updated()).text, /是否仍适用/)
})
