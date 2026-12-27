import assert from 'node:assert/strict'
import test from 'node:test'
import { afterApproval, inputSummary, nodeAction } from '../src/canvasAction.ts'
import { bindChat, mark, record, revise, saveDraft, start, statuses } from '../src/flow.ts'
import { defaults } from '../src/capabilities.ts'
import { beginRevision } from '../src/revision.ts'
import type { Plan } from '../src/planner.ts'

const plan: Plan = {
  title: 'Bookclub Test',
  goal: 'Prepare a community reading event announcement.',
  cards: [
    {
      id: 'brief',
      kind: 'brief',
      title: '简报',
      depends: [],
      task: 'Confirm goal.',
      deliverable: 'One-line brief',
      check: 'Keep time and venue.',
    },
    {
      id: 'venue',
      kind: 'agent',
      title: '场地',
      depends: ['brief'],
      task: 'Record venue.',
      deliverable: 'Venue note',
      check: 'Keep seat count.',
    },
    {
      id: 'budget',
      kind: 'agent',
      title: '预算',
      depends: ['brief'],
      task: 'Record budget.',
      deliverable: 'Budget cap',
      check: 'Keep total.',
    },
    {
      id: 'signup',
      kind: 'agent',
      title: '报名',
      depends: ['venue', 'budget'],
      task: 'Calculate seats.',
      deliverable: 'Signup note',
      check: 'Use current evidence.',
    },
    {
      id: 'result',
      kind: 'result',
      title: '公告',
      depends: ['signup'],
      task: 'Draft notice.',
      deliverable: 'Notice',
      check: 'No internal notes.',
    },
  ],
}

test('nodeAction guides each stage cleanly without exposing unassigned or hidden inputs', () => {
  let b = start(plan)
  // Unassigned private memory must never enter inputSummary or nodeAction.
  b = record(b, { kind: 'memory', text: 'Private marker Q7', why: '', targets: [] })
  let st = statuses(b)

  // Brief ready -> prepare, blocked downstream points to upstream
  assert.equal(nodeAction(b, st, 'brief', true, true)?.kind, 'prepare')
  const blockedVenue = nodeAction(b, st, 'venue', true, true)
  assert.equal(blockedVenue?.kind, 'upstream')
  assert.equal(blockedVenue?.target, 'brief')

  // Approve brief -> parallel branches unlock; afterApproval does NOT force a branch
  b = mark(b, 'brief', '周六下午书店读书会')
  assert.equal(afterApproval(b, 'brief'), undefined)
  st = statuses(b)
  const briefDone = nodeAction(b, st, 'brief', true, true)
  assert.equal(briefDone?.kind, 'parallel')
  assert.match(briefDone!.label, /2/)

  // Ready card with current DSH chat promotes collect; offline stays prepare
  const venueReady = nodeAction(b, st, 'venue', true, true)
  assert.equal(venueReady?.kind, 'prepare')
  assert.match(venueReady!.label, /1 项输入/)

  b = bindChat(b, 'venue', 'sess-venue-1')
  st = statuses(b)
  assert.equal(nodeAction(b, st, 'venue', true, true)?.kind, 'collect')
  assert.equal(nodeAction(b, st, 'venue', false, true)?.kind, 'prepare')

  // Draft awaiting review takes precedence over collect
  b = saveDraft(b, 'venue', '一楼 30 座')
  st = statuses(b)
  assert.equal(nodeAction(b, st, 'venue', true, true)?.kind, 'review')

  // Pending revision takes precedence when active
  b = beginRevision(b, 'venue', 'sess-venue-rev')
  st = statuses(b)
  assert.equal(nodeAction(b, st, 'venue', true, true)?.kind, 'revision')

  // Approve venue -> signup still waits on budget, so afterApproval is undefined
  b = mark(b, 'venue', '一楼 30 座')
  assert.equal(afterApproval(b, 'venue'), undefined)

  // Assign scoped memory & decision to signup, keep private note unassigned
  b = record(b, { kind: 'memory', text: '免费参加', why: '', targets: ['signup'] })
  b = record(b, {
    kind: 'decision',
    text: '预留 2 席',
    why: '主持与签到',
    targets: ['signup'],
    source: { card: 'venue', version: 1 },
  })

  // Approve budget -> signup is now the single newly eligible downstream!
  b = mark(b, 'budget', '预算上限 600 元')
  assert.equal(afterApproval(b, 'budget'), 'signup')
  st = statuses(b)
  const budgetDone = nodeAction(b, st, 'budget', true, true)
  assert.equal(budgetDone?.kind, 'downstream')
  assert.equal(budgetDone?.target, 'signup')

  // inputSummary lists only authorized inputs + assigned note count, never private note text
  const summary = inputSummary(b, 'signup', true)
  assert.equal(summary.count, 4) // venue v1, budget v1 + 2 assigned notes
  assert.equal(summary.text, '场地 v1 · 预算 v1 · 2 条记录')
  assert(!summary.text.includes('Q7') && !summary.text.includes('免费'))

  // Hiding venue from signup scope immediately removes it from inputSummary
  const signupCard = b.plan.cards.find((c) => c.id === 'signup')!
  const restricted = revise(b, signupCard, {
    ...defaults(signupCard, 'brief'),
    inputs: ['budget'],
  })
  const restrictedSummary = inputSummary(restricted, 'signup', true)
  // venue hidden -> venue-sourced decision is also hidden by assigned()!
  assert.equal(restrictedSummary.count, 2) // budget v1 + 1 non-venue memory
  assert.equal(restrictedSummary.text, '预算 v1 · 1 条记录')
})

test('venue update pauses decision and surfaces downstream evidence review cleanly', () => {
  let b = start(plan)
  b = mark(b, 'brief', '周六下午书店读书会')
  b = mark(b, 'venue', '一楼 30 座')
  b = mark(b, 'budget', '预算上限 600 元')
  b = record(b, {
    kind: 'decision',
    text: '预留 2 席',
    why: '主持与签到',
    targets: ['signup'],
    source: { card: 'venue', version: 1 },
  })
  b = mark(b, 'signup', '一楼 30-2=28 人，预算 600 元')
  assert.equal(afterApproval(b, 'signup'), 'result')
  b = mark(b, 'result', '周六下午书店一楼读书会，限 28 人。')
  assert.equal(afterApproval(b, 'result'), undefined)
  assert.equal(nodeAction(b, statuses(b), 'result', true, true)?.kind, 'export')

  // Update venue to v2 -> signup decision pauses; afterApproval spotlights signup!
  b = mark(b, 'venue', '二楼 18 座')
  assert.equal(afterApproval(b, 'venue'), 'signup')
  const st = statuses(b)
  const signupAct = nodeAction(b, st, 'signup', true, true)
  assert.equal(signupAct?.kind, 'evidence')
  assert.equal(signupAct?.tone, 'warn')
  assert.equal(signupAct?.notes?.length, 1)

  const venueAct = nodeAction(b, st, 'venue', true, true)
  assert.equal(venueAct?.kind, 'downstream-evidence')
  assert.equal(venueAct?.target, 'signup')
  assert.equal(venueAct?.notes?.length, 1)

  // Outdated chat on signup must NOT offer collect after decision is refreshed
  const oldDecisionId = b.records[0].id
  b = record(
    b,
    {
      kind: 'decision',
      text: '预留 2 席',
      why: '主持与签到',
      targets: ['signup'],
      source: { card: 'venue', version: 2 },
    },
    oldDecisionId,
  )
  const st2 = statuses(b)
  assert.equal(nodeAction(b, st2, 'signup', true, true)?.kind, 'stale')
})
