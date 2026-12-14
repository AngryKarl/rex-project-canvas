import assert from 'node:assert/strict'
import test from 'node:test'
import {
  start,
  loadBoard,
  loadBoards,
  mark,
  record,
  saveDraft,
  statuses,
  publish,
  bindChat,
  revise,
} from '../src/flow.ts'
import { planGoal } from '../src/planner.ts'
import { leadPrompt, bindLead, leadCurrent, preview, applyProposal } from '../src/lead.ts'
const change = {
  card: 'work-2',
  field: 'check',
  value: 'Reconcile variable and fixed costs.',
  reason: 'Check the total.',
}
const reply = JSON.stringify(change)
function board() {
  let p = start(planGoal('Plan a book fair. Compare venues, fees and promotion. Deliver a launch brief.'))
  p = record(p, { kind: 'decision', text: 'Fee cap 50 USD', why: 'Private rationale', targets: ['work-2'] })
  p = record(p, { kind: 'decision', text: 'Private choice', why: 'Private reason', targets: [] })
  p = record(p, { kind: 'memory', text: 'Private memory', why: 'Reminder', targets: ['work-1'] })
  for (const c of p.plan.cards) p = mark(p, c.id, c.kind === 'brief' ? 'Current scope' : 'Approved ' + c.id)
  return bindChat(p, 'work-1', 'private-chat')
}
test('review disclosure is minimal by default and excludes drafts, journal and session IDs', () => {
  const p = saveDraft(board(), 'work-1', 'Private draft')
  const light = leadPrompt(p, false, true),
    full = leadPrompt(p, true, false)
  for (const s of [light, full]) {
    assert.match(s, /^REX_PROJECT_REVIEW/)
    assert.match(s, /Current scope/)
    assert.doesNotMatch(s, /private|Approved work-1/i)
    assert(!s.includes(p.key))
  }
  assert.doesNotMatch(light, /Fee cap|Approved work-2/)
  assert.match(full, /Fee cap 50 USD/)
  assert.match(full, /Approved work-2/)
})
test('do not send outdated decisions or previous approved bodies in expanded context', () => {
  let p = record(board(), {
    kind: 'decision',
    text: 'Expired rule',
    why: 'Source',
    targets: ['review'],
    source: { card: 'work-1', version: 1 },
  })
  p = mark(p, 'work-1', 'Updated venue')
  assert.doesNotMatch(leadPrompt(p, true, true), /Expired rule|Approved review|Approved work-1/)
})
test('one accepted edit invalidates only its branch, never rewrites evidence, and survives local reload', () => {
  const p = bindLead(board(), 'lead-session', false)
  assert(leadCurrent(loadBoard(p)))
  const proposal = preview(p, '```json\n' + reply + '\n```', 'lead-session')
  assert.deepEqual(proposal.affected, ['work-2', 'review', 'result'])
  assert(!JSON.stringify(p).includes(change.reason))
  const b = applyProposal(p, proposal)
  assert.equal(b.plan.cards.find((c) => c.id === 'work-2')!.check, change.value)
  assert.equal(b.lead!.actions[0].reason, change.reason)
  for (const c of p.plan.cards)
    assert.equal(statuses(b)[c.id], proposal.affected.includes(c.id) ? 'stale' : 'approved')
  assert.deepEqual(loadBoard(JSON.parse(JSON.stringify(b))), b)
  assert.equal(b.log, p.log)
  assert.equal(b.sessions, p.sessions)
  assert.throws(() => publish(b))
  assert(!leadCurrent(b))
  assert.throws(() => applyProposal(b, proposal))
  assert.throws(() => preview(b, reply, 'lead-session'))
  assert.equal(start(b.plan).lead, undefined)
  assert(!JSON.stringify(b.plan).includes(change.reason))
})
test('reject unknown cards, extra or duplicate keys, no-op, hostile or unbounded payloads', () => {
  const p = board()
  const original = p.plan.cards.find((c) => c.id === change.card)!.check
  for (const patch of [
    { card: 'none' },
    { field: 'depends' },
    { field: '__proto__' },
    { tool: 'send' },
    { reason: '' },
    { reason: 0 },
    { value: original },
    { value: ' ' },
    { value: 'x'.repeat(4001) },
  ])
    assert.throws(() => preview(p, JSON.stringify({ ...change, ...patch })))
  for (const raw of [
    '{}',
    'null',
    '[]',
    reply + reply,
    'prefix ' + reply,
    reply.replace('{', '{"field":"task",'),
  ])
    assert.throws(() => preview(p, raw))
})
test('a proposal cannot cross boards, sessions or context revisions. A layout move is harmless', () => {
  const p = bindLead(board(), 'first', true)
  const proposal = preview(p, reply, 'first')
  assert.doesNotThrow(() => applyProposal({ ...p, positions: { brief: { x: 4, y: 3 } } }, proposal))
  for (const other of [
    board(),
    bindLead(p, 'second', true),
    mark(p, 'work-1', 'New evidence'),
    saveDraft(p, 'result', 'Pending'),
    revise(p, { ...p.plan.cards[0], task: 'New instructions' }),
    record(p, { kind: 'decision', text: 'New rule', targets: ['review'], why: 'Updated' }),
  ]) {
    assert.throws(() => applyProposal(other, proposal))
  }
  assert.throws(() => preview(p, reply, 'other'))
  assert.throws(() => loadBoard({ ...p, lead: { ...p.lead, actions: [change] } }))
  assert.throws(() => loadBoard({ ...p, lead: { ...p.lead, session: p.sessions['work-1'] } }))
})
test('do not trust changed review bindings or duplicate session IDs across boards', () => {
  const p = bindLead(board(), 'lead-only', true)
  assert(!leadCurrent(loadBoard({ ...p, lead: { ...p.lead, session: 'other' } })))
  assert(!leadCurrent(loadBoard({ ...p, lead: { ...p.lead, detailed: false } })))
  const other = bindChat(board(), 'work-1', 'lead-only')
  assert.throws(() => loadBoards([p, other]))
  assert.throws(() => loadBoards([p, p]))
})

test('the project chat stays separate from reviews, planning, revisions and work sessions', async () => {
  const { bindLeadChat, chatSummary } = await import('../src/lead.ts')
  const { readPlanning } = await import('../src/planning.ts')
  const { beginRevision } = await import('../src/revision.ts')
  const a = saveDraft(bindLead(board(), 'review-session', true), 'work-2', 'draft-only')
  const p = bindLeadChat(a, 'project-chat')
  const [next] = loadBoards(JSON.parse(JSON.stringify([p])))
  assert.equal(next.leadChat?.session, 'project-chat')
  assert.equal(next.lead?.session, 'review-session')
  assert.equal(next.sessions['work-1'], 'private-chat')
  assert.equal(start(next.plan).leadChat, undefined)
  assert(!readPlanning({ session: 'project-chat', goal: 'plan' }, [p]))
  assert.throws(() => bindLeadChat(p, 'private-chat'))
  assert.throws(() => bindLeadChat(p, 'review-session'))
  assert.throws(() => beginRevision(p, 'work-2', 'project-chat'))
  assert.throws(() => bindLead(p, 'project-chat', false))
  assert.throws(() => bindChat(p, 'work-2', 'project-chat'))
  assert.throws(() => loadBoards([p, { ...start(p.plan), leadChat: p.leadChat }]))
  assert.throws(() => loadBoard({ ...p, leadChat: { session: '' } }))
  for (const zh of [true, false]) {
    const text = chatSummary(p, zh)
    assert(text.includes('4/6') || text.includes('3/6'))
    assert(!text.includes(p.plan.goal))
    assert(!text.includes(p.key))
    assert(!text.includes('REX_PROJECT_'))
    assert.doesNotMatch(
      text,
      /draft-only|review-session|private-chat|project-chat|Private|Fee cap|Current scope|Approved work|\{"/i,
    )
    assert(!leadPrompt(p, true, zh).includes('project-chat'))
  }
})

test('a short objective reused as a title stays out of progress and chat names', async () => {
  const { chatSummary, chatTitle } = await import('../src/lead.ts')
  for (const goal of ['小组讨论仅内部使用。', 'A short private objective.']) {
    const b = start(planGoal(goal))
    assert.doesNotMatch(chatSummary(b, true), /内部使用|private objective/)
    assert.equal(chatTitle(b, true), '当前项目')
    assert.equal(chatTitle(b, false), 'Current project')
  }
})
