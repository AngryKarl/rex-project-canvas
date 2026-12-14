import test from 'node:test'
import assert from 'node:assert/strict'
import { planGoal } from '../src/planner.ts'
import { defaults } from '../src/capabilities.ts'
import { agenda } from '../src/agenda.ts'
import { readPlanning } from '../src/planning.ts'
import {
  appendExcerpt,
  bindChat,
  count,
  current,
  loadBoards,
  mark,
  record,
  revise,
  saveDraft,
  start,
  statuses,
  textFor,
  type Board,
} from '../src/flow.ts'
import {
  revisionPrompt,
  canInclude,
  beginRevision,
  pendingRevision,
  adopt,
  undoRevision,
  revisionKey,
  keep,
} from '../src/revision.ts'

const id = 'work-1'
const setup = () => {
  const b = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  const n = b.plan.cards.find((c) => c.id === id)!
  const p = revise(mark(b, 'brief', '目标秘密'), n, {
    ...defaults(n, 'brief'),
    calculator: true,
    required: ['元'],
    maxChars: 32,
  })
  return saveDraft(bindChat(p, id, 'ordinary'), id, '原稿预算 180')
}
const reopen = (p: Board) => loadBoards(JSON.parse(JSON.stringify([p])))[0]
const text = '建议预算 180 元'
test('revision uses failed checks, scoped materials and feedback, with no new permission', () => {
  const p = setup()
  const prompt = revisionPrompt(p, id, '保留币种')
  assert.match(prompt, /^REX_PROJECT_REVISE\n/)
  for (const word of ['原稿预算 180', '元', '目标秘密', '保留币种', 'rex_calculate', '缺少'])
    assert(prompt.includes(word))
  const n = p.plan.cards.find((c) => c.id === id)!
  const restricted = reopen(revise(p, n, { ...p.capabilities![id], goal: false, calculator: false }))
  assert(!canInclude(restricted, id))
  assert.doesNotMatch(revisionPrompt(restricted, id, ''), /原稿预算|目标秘密|rex_calculate/)
  assert.match(revisionPrompt(restricted, id, '', true), /原稿预算/)
  const old = { ...p, draftContexts: undefined }
  assert(!canInclude(reopen(old), id))
  assert.doesNotMatch(revisionPrompt(old, id, ''), /原稿预算/)
})
test('dedicated current session, draft replacement, source and reversible adoption survive reload', () => {
  const p = beginRevision(setup(), id, 'private-chat')
  const key = revisionKey(p, id)
  assert.equal(agenda(p).items.find((i) => i.id === id)?.reason, 'revision')
  assert.equal(readPlanning({ goal: 'x', session: 'private-chat' }, [p]), undefined)
  assert.throws(() => beginRevision(p, id, 'ordinary'))
  assert.throws(() => loadBoards([p, { ...setup(), sessions: { [id]: 'private-chat' } }]))
  const adopted = reopen(adopt(reopen(p), id, key, text, { session: 'private-chat', id: 'reply' }))
  assert.equal(adopted.sessions[id], 'ordinary')
  assert.equal(adopted.origins[id].length, 1)
  assert.equal(adopted.origins[id][0].session, 'private-chat')
  assert.equal(statuses(adopted)[id], 'draft')
  assert.equal(count(adopted, id), 0)
  assert(!pendingRevision(adopted, id))
  const back = reopen(undoRevision(adopted, id))
  assert.equal(textFor(back, id), textFor(p, id))
  assert.equal(pendingRevision(back, id)?.session, 'private-chat')
  assert(!pendingRevision(keep(back, id), id))
  const approved = reopen(mark(adopted, id, text))
  assert.equal(current(approved, id)?.origins?.[0].message, 'reply')
  assert.throws(() => undoRevision(approved, id))
  assert.throws(() => undoRevision(saveDraft(adopted, id, '手动修改'), id))
})
test('no silent adoption after edits, a scope change, failed checks or another session', () => {
  const p = beginRevision(setup(), id, 'r')
  const key = revisionKey(p, id)
  for (const t of ['', '150', '元'.repeat(33)]) assert.throws(() => adopt(p, id, key, t))
  assert.throws(() => adopt(p, id, key, text, { session: 'other', id: 'fake' }))
  for (const changed of [
    saveDraft(p, id, 'changed'),
    bindChat(p, id, 'another'),
    mark(p, 'brief', '换了项目条件'),
    record(p, { kind: 'memory', text: '附加', why: '', targets: [id] }),
  ]) {
    assert(!pendingRevision(changed, id))
    assert.throws(() => adopt(changed, id, key, text))
  }
})
test('pasting a revision never fakes provenance or changes past releases', () => {
  let p = appendExcerpt(setup(), id, {
    session: 'ordinary',
    message: 'source',
    segments: [{ number: 1, text: '180 元' }],
  })
  const draft = textFor(p, id)
  const proposed = adopt(p, id, revisionKey(p, id), text)
  assert.deepEqual(proposed.origins[id], [])
  assert.deepEqual(undoRevision(reopen(proposed), id).origins[id], p.origins[id])
  p = mark(p, id, draft)
  assert.throws(() => adopt(p, id, revisionKey(p, id), draft))
  const next = adopt(p, id, revisionKey(p, id), text)
  assert.equal(current(next, id)?.text, draft)
  assert.equal(statuses(undoRevision(reopen(next), id))[id], 'approved')
  assert.equal(count(mark(next, id, text), id), 2)
})

test('a revision never becomes a regular chat or a project lead session', async () => {
  const { bindLead, leadCurrent } = await import('../src/lead.ts')
  const before = bindLead(setup(), 'review', false)
  const p = beginRevision(before, id, 'reserved')
  assert(!leadCurrent(p))
  assert.throws(() => bindLead(p, 'reserved', false))
  assert.throws(() => bindChat(p, id, 'reserved'))
  assert(leadCurrent(keep(p, id)))
})
