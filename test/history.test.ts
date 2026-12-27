import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appendClip,
  appendExcerpt,
  bindChat,
  loadBoard,
  mark,
  saveDraft,
  start,
  textFor,
} from '../src/flow.ts'
import { readSource, extractClip } from '../src/sourceCapture.ts'
import { sources } from '../src/history.ts'
import { planGoal } from '../src/planner.ts'

function project() {
  const plan = planGoal('比较场地、预算和报名风险，交付活动方案')
  return mark(start(plan), 'brief', plan.goal)
}

test('source index is project-local and deduplicates the same file and line across approved and pending work', async () => {
  const input = (data: string) => readSource(new File([data], 'agenda.tsv'))
  const clip = extractClip(await input('Private\n18 seats'), 2, 2)
  let p = appendClip(project(), 'work-1', clip)
  p = mark(p, 'work-1', textFor(p, 'work-1'))
  p = mark(p, 'work-1', '18 seats\n\nWith staff')
  p = appendClip(p, 'work-2', clip)
  assert.deepEqual(
    sources(p).map((s) => s.citedBy),
    [
      [
        { card: 'work-1', version: 2 },
        { card: 'work-1', version: 1 },
        { card: 'work-2', version: undefined },
      ],
    ],
  )
  p = saveDraft(p, 'work-2', '')
  assert.equal(sources(p)[0].citedBy.length, 2)
  const other = extractClip(await input('Latest\n18 seats'), 2, 2)
  p = appendClip(p, 'work-2', other)
  assert.equal(sources(p).length, 2)
  assert.deepEqual(sources(loadBoard(JSON.parse(JSON.stringify(p)))), sources(p))
  assert(!JSON.stringify(sources(p)).includes('Private'))
  assert.deepEqual(sources(project()), [])
})

test('a chat excerpt stays traceable to its actual snapshot, not a newer draft of the same card', () => {
  const id = 'work-1'
  const p = appendExcerpt(bindChat(project(), id, 'c'), id, {
    session: 'c',
    message: 'original',
    segments: [{ number: 3, text: 'Only paragraph 3' }],
  })
  const q = saveDraft(mark(p, id, textFor(p, id)), id, 'Updated')
  const [{ source, citedBy }] = sources(q)
  assert.deepEqual(citedBy, [{ card: id, version: 1 }])
  assert('origin' in source && source.origin.message === 'original')
  assert.deepEqual(sources(mark(q, id, 'Updated')), sources(q))
})
