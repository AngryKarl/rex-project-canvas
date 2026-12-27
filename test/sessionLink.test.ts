import assert from 'node:assert/strict'
import test from 'node:test'
import { nodeAction } from '../src/canvasAction.ts'
import { bindChat, mark, saveDraft, start, statuses } from '../src/flow.ts'
import { bindLead, bindLeadChat } from '../src/lead.ts'
import { readPlanning } from '../src/planning.ts'
import type { Plan } from '../src/planner.ts'
import { beginRevision } from '../src/revision.ts'
import { classifySessionStatus, findLinkedSession } from '../src/sessionLink.ts'

const planA: Plan = {
  title: 'Event Launch',
  goal: 'Organize an event.',
  cards: [
    {
      id: 'brief',
      kind: 'brief',
      title: '简报',
      depends: [],
      task: 'Confirm goal.',
      deliverable: 'Brief',
      check: 'Keep time.',
    },
    {
      id: 'venue',
      kind: 'agent',
      title: '场地',
      depends: ['brief'],
      task: 'Pick venue.',
      deliverable: 'Venue note',
      check: 'Keep seat count.',
    },
    {
      id: 'result',
      kind: 'result',
      title: '公告',
      depends: ['venue'],
      task: 'Draft notice.',
      deliverable: 'Notice',
      check: 'Accurate details.',
    },
  ],
}

const planB: Plan = {
  title: 'Second Project',
  goal: 'Run another flow.',
  cards: [
    {
      id: 'brief',
      kind: 'brief',
      title: 'Brief',
      depends: [],
      task: 'Define goal.',
      deliverable: 'Brief',
      check: 'Concise.',
    },
    {
      id: 'draft',
      kind: 'agent',
      title: 'Draft',
      depends: ['brief'],
      task: 'Write draft.',
      deliverable: 'Draft',
      check: 'Clear.',
    },
    {
      id: 'result',
      kind: 'result',
      title: 'Final',
      depends: ['draft'],
      task: 'Finalize.',
      deliverable: 'Final',
      check: 'Ready.',
    },
  ],
}

test('classifySessionStatus enforces priority: waiting-user > running > failed > unread', () => {
  assert.equal(classifySessionStatus(undefined), undefined)
  assert.equal(classifySessionStatus({}), undefined)
  assert.equal(classifySessionStatus({ running: false, pendingInteraction: null }), undefined)
  assert.equal(classifySessionStatus({ completionUnread: true }), 'unread')
  assert.equal(classifySessionStatus({ completionFailed: true, completionUnread: true }), 'failed')
  assert.equal(
    classifySessionStatus({ running: true, completionFailed: true, completionUnread: true }),
    'running',
  )
  assert.equal(
    classifySessionStatus({
      running: true,
      pendingInteraction: { kind: 'approval' },
      completionFailed: true,
      completionUnread: true,
    }),
    'waiting-user',
  )
})

test('findLinkedSession resolves card, revision, lead, planning, and ignores unrelated sessions', () => {
  let a = start(planA)
  a = mark(a, 'brief', 'Saturday afternoon')
  a = bindChat(a, 'venue', 'sess-card-venue')
  a = saveDraft(a, 'venue', 'Draft venue')
  a = beginRevision(a, 'venue', 'sess-rev-venue')
  a = bindLeadChat(a, 'sess-lead-chat')
  a = bindLead(a, 'sess-lead-review', false)

  let b = start(planB)
  b = mark(b, 'brief', 'Goal B')
  b = bindChat(b, 'draft', 'sess-b-draft')

  const planning = readPlanning({ goal: 'Plan something new', session: 'sess-planning' }, [a, b])

  const cardHit = findLinkedSession([a, b], planning, true, 'sess-card-venue')
  assert.equal(cardHit?.role, 'card')
  assert.equal(cardHit?.projectKey, a.key)
  assert.equal(cardHit?.cardId, 'venue')
  assert.equal(cardHit?.cardTitle, '场地')
  assert.equal(cardHit?.deliverable, 'Venue note')
  assert.equal(cardHit?.check, 'Keep seat count.')

  const revHit = findLinkedSession([a, b], planning, true, 'sess-rev-venue')
  assert.equal(revHit?.role, 'revision')
  assert.equal(revHit?.cardId, 'venue')

  const leadChatHit = findLinkedSession([a, b], planning, true, 'sess-lead-chat')
  assert.equal(leadChatHit?.role, 'lead-chat')
  assert.equal(leadChatHit?.projectKey, a.key)

  const leadReviewHit = findLinkedSession([a, b], planning, true, 'sess-lead-review')
  assert.equal(leadReviewHit?.role, 'lead-review')
  assert.equal(leadReviewHit?.projectKey, a.key)

  const planHit = findLinkedSession([a, b], planning, false, 'sess-planning')
  assert.equal(planHit?.role, 'planning')
  assert.equal(planHit?.projectTitle, 'Plan something new')
  assert.equal(planHit?.zh, false)

  const secondBoardHit = findLinkedSession([a, b], planning, false, 'sess-b-draft')
  assert.equal(secondBoardHit?.role, 'card')
  assert.equal(secondBoardHit?.projectKey, b.key)
  assert.equal(secondBoardHit?.cardId, 'draft')

  assert.equal(findLinkedSession([a, b], planning, true, 'sess-unrelated'), undefined)
  assert.equal(findLinkedSession([a, b], planning, true, ''), undefined)
})

test('nodeAction surfaces live DSH session states cleanly and never overrides approved cards', () => {
  let b = start(planA)
  b = mark(b, 'brief', 'Saturday afternoon')
  b = bindChat(b, 'venue', 'sess-venue')
  let st = statuses(b)

  const waiting = nodeAction(b, st, 'venue', true, true, 'waiting-user')
  assert.equal(waiting?.kind, 'open-chat')
  assert.equal(waiting?.tone, 'warn')
  assert.equal(waiting?.session, 'sess-venue')
  assert.match(waiting!.label, /确认/)

  const running = nodeAction(b, st, 'venue', true, true, 'running')
  assert.equal(running?.kind, 'open-chat')
  assert.equal(running?.session, 'sess-venue')
  assert.match(running!.label, /运行中/)

  const failed = nodeAction(b, st, 'venue', true, true, 'failed')
  assert.equal(failed?.kind, 'open-chat')
  assert.equal(failed?.tone, 'warn')
  assert.equal(failed?.session, 'sess-venue')

  const unreadCollect = nodeAction(b, st, 'venue', true, true, 'unread')
  assert.equal(unreadCollect?.kind, 'collect')
  assert.match(unreadCollect!.label, /新回复/)

  // Offline mode ignores live session state
  assert.equal(nodeAction(b, st, 'venue', false, true, 'running')?.kind, 'prepare')

  // Pending revision with unread reply highlights new revision
  b = saveDraft(b, 'venue', 'draft 1')
  b = beginRevision(b, 'venue', 'sess-venue-rev')
  st = statuses(b)
  const revRunning = nodeAction(b, st, 'venue', true, true, 'running')
  assert.equal(revRunning?.kind, 'open-chat')
  assert.equal(revRunning?.session, 'sess-venue-rev')
  const revUnread = nodeAction(b, st, 'venue', true, true, 'unread')
  assert.equal(revUnread?.kind, 'revision')
  assert.match(revUnread!.label, /新修订稿/)

  // Once approved, stale unread status does not regress nodeAction to open-chat
  b = mark(b, 'venue', 'Confirmed venue')
  st = statuses(b)
  assert.equal(nodeAction(b, st, 'venue', true, true, 'unread')?.kind, 'downstream')
  assert.equal(nodeAction(b, st, 'venue', true, true, 'running')?.kind, 'downstream')
})
