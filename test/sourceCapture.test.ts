import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { planGoal } from '../src/planner.ts'
import { checkClips, extractClip, lineRange, maxSourceBytes, readSource } from '../src/sourceCapture.ts'
import {
  appendClip,
  appendExcerpt,
  bindChat,
  briefFor,
  clipsFor,
  current,
  loadBoard,
  mark,
  publish,
  saveDraft,
  start,
  statuses,
  textFor,
} from '../src/flow.ts'
import { adopt, beginRevision, revisionKey, revisionPrompt, undoRevision } from '../src/revision.ts'

const id = 'work-1'
function project() {
  const p = start(planGoal('为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案'))
  return mark(p, 'brief', '规划读书会')
}
async function sample() {
  return extractClip(await readSource('private\n18 seats\ntail', '场地方原话'), 2, 2)
}
const reload = (p: unknown) => loadBoard(JSON.parse(JSON.stringify(p)))

test('original file bytes control source version, selection uses physical lines only', async () => {
  const text = '\uFEFFprivate\r\nA,18\r\nB,10\r\n\r\ntail'
  for (const suffix of ['txt', 'md', 'CSV', 'tsv']) {
    const file = new File([text], 'source.' + suffix)
    const data = await readSource(file)
    const clip = extractClip(data, 2, 4)
    assert.deepEqual(clip, {
      kind: 'file',
      name: file.name,
      start: 2,
      end: 3,
      text: 'A,18\nB,10',
      sha256: createHash('sha256').update(text).digest('hex'),
    })
    assert(!JSON.stringify(appendClip(project(), id, clip)).includes('private'))
    assert(!JSON.stringify(clip).includes('tail'))
    assert.equal(extractClip(data, 1, 1).text, 'private')
    assert.throws(() => extractClip(data, 4, 4))
    for (const [first, last] of [
      [0, 1],
      [1, 6],
      [1.2, 4],
      [3, 2],
      [NaN, 2],
    ])
      assert.equal(lineRange(data.lines, first, last), undefined)
  }
})

test('reject unsupported files, invalid UTF-8, binary, oversize inputs and path labels', async () => {
  for (const file of [
    new File(['private'], 'source.xlsx'),
    new File(['private'], '../source.txt'),
    new File([new Uint8Array([0xff])], 'source.txt'),
    new File(['binary\x00'], 'source.md'),
    new File(['a'.repeat(maxSourceBytes + 1)], 'big.txt'),
  ])
    await assert.rejects(readSource(file))
  await assert.rejects(readSource('x', 'dir/name'))
  await assert.rejects(readSource('a'.repeat(maxSourceBytes + 1), 'a'))
  const data = await readSource('x'.repeat(12001) + '\nkept', 'label')
  assert.throws(() => extractClip(data, 1, 1))
  assert.equal(extractClip(data, 2, 2).text, 'kept')
})

test('identical captures merge on a card only, pending excerpts do not flow downstream', async () => {
  const clip = await sample()
  const old = project()
  assert.deepEqual(reload(old), old)
  const p = appendClip(old, id, clip)
  assert.equal(appendClip(p, id, { ...clip, name: 'another label' }), p)
  assert.equal(statuses(p)[id], 'draft')
  assert.deepEqual(p.origins[id], [])
  assert.deepEqual(p.sessions, {})
  assert.deepEqual(clipsFor(p, id), [clip])
  assert.equal(clipsFor(old, id).length, 0)
  assert.deepEqual(reload(p), p)
  assert.throws(() => briefFor(p, 'review'))
  assert(!briefFor(p, 'work-2').includes(clip.text))
  assert(!JSON.stringify(p.plan).includes(clip.text))
  assert(!JSON.stringify(p).includes('private'))
  assert(revisionPrompt(p, id, '').includes(clip.text))
  assert(!revisionPrompt(p, id, '', false).includes(clip.text))
  assert(!revisionPrompt(p, id, '').includes(clip.name))
  assert.throws(() => appendClip(saveDraft(old, id, 'x'.repeat(11999)), id, clip))
  assert.throws(() => appendClip(old, 'unknown', clip))
})

test('approval freezes provenance, only authored text crosses a handoff and export', async () => {
  const clip = await sample()
  const p = appendClip(project(), id, clip)
  const first = mark(p, id, textFor(p, id))
  assert.deepEqual(current(first, id)?.clips, [clip])
  assert(!first.clips)
  assert.deepEqual(clipsFor(first, id), [clip])
  assert.equal(appendClip(first, id, clip), first)
  let done = first
  for (const n of done.plan.cards) if (!current(done, n.id)) done = mark(done, n.id, n.title)
  for (const content of [briefFor(done, 'review'), publish(done)]) {
    assert(content.includes(clip.text))
    assert(!content.includes(clip.name))
    assert(!content.includes(clip.sha256))
    assert(!content.includes('private'))
  }
  const updated = saveDraft(done, id, '118 seats')
  assert.deepEqual(clipsFor(updated, id), [])
  const second = mark(updated, id, '118 seats')
  assert.equal(statuses(second).review, 'stale')
  assert.deepEqual(reload(second).log[id][0].clips, [clip])
  assert.equal(reload(second).log[id][1].clips, undefined)
  const edited = saveDraft(first, id, '118 seats\n\n18 seats')
  assert.deepEqual(clipsFor(edited, id), [clip])
  assert.deepEqual(clipsFor(saveDraft(edited, id, 'changed'), id), [])
  assert.deepEqual(clipsFor(mark(first, id, 'changed'), id), [])
})

test('native excerpts stay separate, replacement and undo restore the right references across reload', async () => {
  const clip = await sample()
  const p = bindChat(appendClip(project(), id, clip), id, 'work-chat')
  const chat = appendExcerpt(p, id, {
    session: 'work-chat',
    message: 'reply',
    segments: [{ number: 1, text: 'reserve two' }],
  })
  assert.deepEqual(clipsFor(chat, id), [clip])
  const before = beginRevision(chat, id, 'revision-chat')
  const revision = adopt(before, id, revisionKey(before, id), '16 seats', {
    session: 'revision-chat',
    id: 'reply2',
  })
  assert.deepEqual(clipsFor(revision, id), [])
  assert.equal(revision.origins[id][0].session, 'revision-chat')
  const restored = undoRevision(reload(revision), id)
  assert.deepEqual(clipsFor(restored, id), [clip])
  assert.deepEqual(restored.origins[id], chat.origins[id])
  assert.equal(textFor(restored, id), textFor(before, id))
  assert.deepEqual(restored.revisions, before.revisions)
  assert.throws(() =>
    reload({
      ...revision,
      revisionUndo: { [id]: { ...revision.revisionUndo?.[id], clips: [{ ...clip, start: -1 }] } },
    }),
  )
})

test('malformed snapshots, orphan drafts and mutated history fail closed', async () => {
  const clip = await sample()
  const p = appendClip(project(), id, clip)
  assert.throws(() => reload({ ...p, clips: null }))
  assert.throws(() => reload({ ...project(), clips: p.clips }))
  assert.throws(() => checkClips(clip.text, [clip, clip]))
  assert.throws(() => checkClips(clip.text, []))
  const approved = mark(p, id, textFor(p, id))
  for (const change of [
    { kind: 'session' },
    { name: '../private.md' },
    { sha256: 'broken' },
    { start: 0 },
    { end: 99 },
    { text: '8 seats' },
    { text: null },
  ]) {
    const clips = [{ ...clip, ...change }]
    assert.throws(() => reload({ ...p, clips: { [id]: clips } }))
    const log = { ...approved.log, [id]: [{ ...current(approved, id), clips }] }
    assert.throws(() => reload({ ...approved, log }))
  }
})

test('a new source revision stays explicit, keeps TSV cells and old snapshots on approval', async () => {
  const old = await readSource(new File(['header\n\t18 seats\t'], 'seats.tsv'))
  const updated = await readSource(new File(['header\n\t12 seats\t'], 'seats.tsv'))
  const a = extractClip(old, 2, 2)
  const b = extractClip(updated, 2, 2)
  assert.equal(a.text, '\t18 seats\t')
  assert.notEqual(a.sha256, b.sha256)
  const first = mark(appendClip(project(), id, a), id, a.text)
  const draft = appendClip(first, id, b)
  assert.deepEqual(clipsFor(reload(draft), id), [a, b])
  assert.equal(statuses(draft)[id], 'draft')
  assert.deepEqual(first.log[id][0].clips, [a])
  const trimmed = saveDraft(draft, id, b.text)
  assert.deepEqual(clipsFor(trimmed, id), [b])
  const second = mark(trimmed, id, b.text)
  assert.deepEqual(
    reload(second).log[id].map((v) => v.clips),
    [[a], [b]],
  )
})

test('source labels stay local when a brief is edited and the original scope stays unchanged until approval', async () => {
  const p = project()
  const captured = await sample()
  const draft = appendClip(p, 'brief', captured)
  assert.equal(current(draft, 'brief')?.text, current(p, 'brief')?.text)
  assert.equal(draft.plan.goal, p.plan.goal)
  assert.throws(() => briefFor(draft, id))
  const approved = mark(draft, 'brief', textFor(draft, 'brief'))
  const prompt = briefFor(approved, id)
  assert(prompt.includes(captured.text))
  assert(!prompt.includes(captured.name))
  assert(!prompt.includes(captured.sha256))
})
