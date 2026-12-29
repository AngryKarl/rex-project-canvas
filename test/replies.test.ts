import test from 'node:test'
import assert from 'node:assert/strict'
import { readReplies, type ReplySource } from '../src/replies.ts'

function reply(turn: number, step = 1) {
  return {
    target: 'chat',
    kind: 'assistant-step',
    visibility: 'visible',
    data: {
      status: 'settled',
      finalNode: {
        kind: 'assistant',
        turn,
        step,
        messageId: 'answer-' + turn,
        blocks: [
          { kind: 'reasoning', text: 'internal' },
          { kind: 'image', text: 'image metadata' },
          { kind: 'text', text: 'Reply ' + turn },
          { kind: 'other', text: 'private' },
          { kind: 'text', text: 'Budget' },
        ],
      },
    },
  }
}
function completed(turn: number, step = 1) {
  return {
    turn,
    status: 'closed',
    steps: [{ step, status: 'closed' }],
    end: { type: 'turn/end', data: { reason: { kind: 'completed' } } },
  }
}

const active = { sessionId: 'bound', openState: 'open', removed: false }
function source(rows: unknown[], turns: ReturnType<typeof completed>[], state = active) {
  const calls: string[] = []
  const session = { sessionId: state.sessionId, getSnapshot: () => state }
  const binding = { sessionId: state.sessionId, session }
  const host: ReplySource = {
    sessions: {
      async using(id, opts, run) {
        assert.equal(opts.facets?.conversation, true)
        calls.push(id, opts.source)
        try {
          return await run({ ready: Promise.resolve(binding) })
        } finally {
          calls.push('released')
        }
      },
    },
    uiConversation: {
      binding(retained) {
        assert.equal(retained, binding)
        return {
          activate(name) {
            calls.push('activate ' + name)
          },
          target(name) {
            assert.equal(name, 'chat')
            return {
              getSnapshot: () => ({
                order: rows.map((_, i) => String(i)),
                nodes: { get: (key: string) => rows[Number(key)] },
                timeline: { turns: new Map(turns.map((t) => [t.turn, t])) },
              }),
            }
          },
        }
      },
    },
  }
  return { host, calls }
}

test('one retained chat supplies just visible final text in reverse order', async () => {
  const { host, calls } = source([reply(1), reply(2), reply(2, 2)], [completed(1), completed(2, 2)])
  assert.deepEqual(await readReplies(host, 'bound'), [
    { id: 'answer-2', text: 'Reply 2\n\nBudget' },
    { id: 'answer-1', text: 'Reply 1\n\nBudget' },
  ])
  assert.deepEqual(calls, ['bound', 'controllerOperation', 'activate chat', 'released'])
})
test('ignore non-chat rows, hidden text, partial output, tool rows and missing durable IDs', async () => {
  const r = reply(1),
    f = r.data.finalNode
  const rows = [
    null,
    {},
    { ...r, target: 'trajectory' },
    { ...r, visibility: 'hidden' },
    { ...r, kind: 'user' },
    { ...r, kind: 'tool' },
    { ...r, data: { ...r.data, status: 'running' } },
    ...[
      { kind: 'user' },
      { interrupted: true },
      { messageId: undefined },
      { messageId: '' },
      { blocks: [{ kind: 'text', text: '  ' }] },
      { blocks: [...f.blocks, { kind: 'tool-call' }] },
    ].map((patch) => ({ ...r, data: { ...r.data, finalNode: { ...f, ...patch } } })),
  ]
  assert.deepEqual(await readReplies(source(rows, [completed(1)]).host, 'bound'), [])
})
test('ignore incomplete, aborted, failed, and token-limited turns', async () => {
  const turns = [completed(1), completed(2), completed(3), completed(4), completed(5)]
  turns[0].status = 'open'
  turns[1].steps[0].status = 'open'
  turns[2].end.data.reason.kind = 'interrupted'
  turns[3].end.data.reason.kind = 'error'
  turns[4].end.data.reason.kind = 'max-tokens'
  assert.deepEqual(
    await readReplies(
      source(
        [1, 2, 3, 4, 5, 6].map((i) => reply(i)),
        turns,
      ).host,
      'bound',
    ),
    [],
  )
})
test('refuse a different, removed or unopened session before accessing chat data', async () => {
  for (const patch of [{ sessionId: 'other' }, { removed: true }, { openState: 'error' }]) {
    const { host, calls } = source([reply(1)], [completed(1)], { ...active, ...patch })
    await assert.rejects(readReplies(host, 'bound'))
    assert.deepEqual(calls, ['bound', 'controllerOperation', 'released'])
  }
})

test('no binding is borrowed for a missing ID and previews stop at twenty', async () => {
  const numbers = Array.from({ length: 22 }, (_, i) => i + 1)
  const { host, calls } = source(
    numbers.map((i) => reply(i)),
    numbers.map((i) => completed(i)),
  )
  await assert.rejects(readReplies(host, ''))
  assert.deepEqual(calls, [])
  const previews = await readReplies(host, 'bound')
  assert.equal(previews.length, 20)
  assert.equal(previews.at(-1)?.id, 'answer-3')
})

test('deduplicate a visible reply by message ID across a repeated view row', async () => {
  const { host } = source([reply(1), reply(1)], [completed(1)])
  assert.equal((await readReplies(host, 'bound')).length, 1)
})

test('project review never falls back to an earlier turn when the latest is unusable', async () => {
  for (const reason of ['interrupted', 'error', 'max-tokens', 'completed']) {
    const latest = completed(2)
    latest.end.data.reason.kind = reason
    const { host } = source([reply(1), reply(2)], [completed(1), latest])
    const actual = await readReplies(host, 'bound', true)
    assert.deepEqual(
      actual.map((r) => r.id),
      reason === 'completed' ? ['answer-2'] : [],
    )
  }
  const running = completed(2)
  running.status = 'open'
  const { host } = source([reply(1)], [completed(1), running])
  assert.deepEqual(await readReplies(host, 'bound', true), [])
  assert.equal((await readReplies(host, 'bound')).length, 1)
})

test('revision reads require the original preset before inspecting conversation content', async () => {
  const { host } = source([reply(1)], [completed(1)])
  await assert.rejects(readReplies(host, 'bound', true, false), /preset/)
})
