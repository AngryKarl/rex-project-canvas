import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Copy, MessageSquare, Orbit, X } from 'lucide-react'
import { readBlueprint, planningPrompt, localBlueprint, materialize, type Blueprint } from './orchestrate.ts'
import type { Board } from './flow.ts'
import type { Bridge } from './App.tsx'
import type { Planning } from './planning.ts'

type Props = {
  goal: string
  zh: boolean
  bridge?: Bridge
  job?: Planning
  back: () => void
  close: () => void
  store: (job?: Planning) => boolean
  create: (b: Board) => boolean
  current: () => boolean
}
export default function PlanningView({ goal, zh, bridge, job, close, back, store, create, current }: Props) {
  const t = (a: string, b: string) => (zh ? a : b)
  const session = job?.session
  const spaces = bridge?.workspaces() ?? []
  const [choice, choose] = useState(bridge?.workspace ?? '')
  const workspace = spaces.length === 1 ? spaces[0].id : (spaces.find((s) => s.id === choice)?.id ?? '')
  const selectSpace = (id: string) => {
    choose(id)
    if (bridge) bridge.workspace = id
  }
  const [exit, ask] = useState<'back' | 'close'>()
  const initial = useRef<Blueprint>()
  const [invalidField, mark] = useState('')
  const [proposal, show] = useState<Blueprint>()
  const [source, origin] = useState<'local' | 'paste' | 'dsh'>('local')
  const [selection, select] = useState<number[]>([])
  const [raw, paste] = useState('')
  const [error, fail] = useState('')
  const [copied, copy] = useState(false)
  const [busy, working] = useState(false)
  const ticket = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const prompt = planningPrompt(goal, zh)
  const changed = t(
    '项目已在其他窗口更改或无法保存，请重新加载后再试。',
    'Storage unavailable or changed in another window. Reload before continuing.',
  )
  const invalid = t(
    '没有采用这份回复。请核对 JSON、节点连线和记忆原文。',
    'No changes made. Check JSON, dependencies and exact memory quotes.',
  )
  useLayoutEffect(() => {
    working(false)
    return () => {
      ticket.current++
    }
  }, [workspace, session])
  useLayoutEffect(() => {
    if (box.current) {
      box.current.scrollTop = 0
      box.current.focus({ preventScroll: true })
    }
  }, [!!proposal])
  useLayoutEffect(() => {
    if (error && !invalidField) box.current?.scrollTo({ top: 0 })
  }, [error])
  function present(data: Blueprint | undefined, via: typeof source = 'local') {
    fail('')
    mark('')
    ask(undefined)
    initial.current = data
    copy(false)
    select([])
    show(data)
    origin(via)
  }
  function parse(input: string, via: 'dsh' | 'paste') {
    try {
      present(readBlueprint(input, goal), via)
    } catch (e) {
      const kind = e instanceof Error ? e.message : ''
      fail(
        kind.includes('quote')
          ? t(
              '记忆必须逐字摘自目标并保留完整数字。请让总 Agent 修正，或移除这条记忆。',
              'Quote the goal exactly, including full numbers. Correct or remove this memory.',
            )
          : kind.includes('recipient')
            ? t(
                '记忆只可分给工作或交付节点。请核对接收者，移除简报和无效节点。',
                'Send memories to work or result cards only. Remove the brief or unknown IDs.',
              )
            : /dependen|cycle|circular|contribute/i.test(kind)
              ? t(
                  '请检查连线。所有节点都应通向交付，不能循环依赖。',
                  'Check the links. All paths must lead to delivery without cycles.',
                )
              : invalid,
      )
    }
  }
  async function native(action: 'compose' | 'read' | 'open') {
    if (!bridge || busy) return
    if (!current()) return fail(changed)
    const n = ++ticket.current
    const active = () => ticket.current === n && current()
    working(true)
    fail('')
    try {
      if (action === 'compose' && !session) {
        if (workspace) bridge.workspace = workspace
        await bridge.compose(
          prompt,
          (sid) => {
            if (!active() || !store({ session: sid, goal })) throw Error('Unbound')
          },
          workspace,
          active,
        )
      } else if (session && action === 'open') {
        await bridge.open(session)
      } else if (session && action === 'read') {
        const [reply] = await bridge.replies(session, true)
        if (!active()) return
        if (reply) parse(reply.text, 'dsh')
        else
          fail(
            t(
              '最新一轮尚无完整回复，请回到编排对话查看。',
              'No complete answer on the latest turn. Check the planning chat.',
            ),
          )
      }
    } catch {
      if (ticket.current === n)
        fail(
          t(
            '无法访问编排会话。请检查工作区，也可以粘贴回复。',
            'Planning chat unavailable. Check the workspace or paste an answer.',
          ),
        )
    } finally {
      if (ticket.current === n) working(false)
    }
  }
  function leave(next: 'back' | 'close', force = false) {
    if (!force && proposal && JSON.stringify(proposal) !== JSON.stringify(initial.current)) {
      ask(next)
      return
    }
    if (next === 'close') close()
    else if (proposal) present(undefined)
    else back()
  }
  function clearError() {
    if (error) fail('')
    mark('')
    ask(undefined)
  }
  function confirm() {
    if (!proposal) return
    const empty = Array.from(
      box.current?.querySelectorAll<HTMLTextAreaElement>('.rc-plan-list textarea') ?? [],
    ).find((el) => !el.value.trim())
    if (empty) {
      empty.closest('details')!.open = true
      mark(empty.dataset.ui!)
      fail(t('请填写这一项。', 'Fill in this setting.'))
      empty.focus()
      empty.scrollIntoView({ block: 'center' })
      return
    }
    try {
      if (!current() || !create(materialize(proposal, selection))) fail(changed)
    } catch {
      fail(
        t(
          '请补全节点设置，为选中记忆指定接收者。',
          'Complete the card settings and select recipients for shared memories.',
        ),
      )
    }
  }
  const title = (id: string) => proposal!.plan.cards.find((c) => c.id === id)!.title
  const memoryEdit = (i: number, targets: string[]) => {
    if (!proposal || !targets.length) return
    show({ ...proposal, memories: proposal.memories.map((m, j) => (j === i ? { ...m, targets } : m)) })
  }
  return (
    <section className={'rc-new rc-planner' + (proposal ? ' rc-wide' : '')}>
      <div className="rc-title">
        <button
          data-ui={proposal ? 'plan-edit' : 'plan-back'}
          aria-label={t('返回', 'Back')}
          disabled={busy}
          onClick={() => leave('back')}
        >
          <ArrowLeft size={17} />
        </button>
        <h2>{proposal ? t('确认项目编排', 'Review plan') : t('总 Agent 编排', 'Plan with project lead')}</h2>
        <button data-ui="plan-close" aria-label={t('关闭', 'Close')} onClick={() => leave('close')}>
          <X size={18} />
        </button>
      </div>
      <div className="rc-plan-body" tabIndex={-1} ref={box} onChange={clearError}>
        {error && !invalidField && (
          <p className="rc-warn" role="alert" data-ui="plan-error">
            {error}
          </p>
        )}
        <p className="rc-plan-goal">{goal}</p>
        {proposal ? (
          <div data-ui="plan-proposal">
            <div className="rc-plan-heading">
              <strong>{proposal.plan.title}</strong>
              <small>
                {source === 'dsh'
                  ? 'DSH'
                  : source === 'paste'
                    ? t('粘贴的方案', 'Pasted plan')
                    : t('本地拆解', 'Local plan')}{' '}
                · {proposal.plan.cards.length} {t('个节点', 'cards')}
              </small>
            </div>
            <div className="rc-plan-list">
              {proposal.plan.cards.map((card, i) => (
                <details key={card.id}>
                  <summary>
                    <span>{(i + 1).toString().padStart(2, '0')}</span>
                    <div>
                      <b>{card.title}</b>
                      <small>{card.deliverable}</small>
                    </div>
                    <small>
                      {card.depends.length
                        ? t('来自 ', 'From ') + card.depends.map(title).join(' · ')
                        : t('项目简报', 'Brief')}
                    </small>
                  </summary>
                  <div className="rc-form">
                    {(['title', 'task', 'deliverable', 'check'] as const).map((field, j) => (
                      <label key={field}>
                        {
                          (zh
                            ? ['名称', '职责与任务', '交付内容', '验收要求']
                            : ['Name', 'Role and task', 'Deliverable', 'Acceptance criteria'])[j]
                        }
                        <textarea
                          data-ui={'plan-field-' + card.id + '-' + field}
                          aria-invalid={invalidField === 'plan-field-' + card.id + '-' + field}
                          maxLength={field === 'title' ? 240 : 4000}
                          rows={field === 'title' ? 1 : 2}
                          value={card[field]}
                          onChange={(e) => {
                            const cards = proposal.plan.cards.map((c) =>
                              c.id === card.id ? { ...c, [field]: e.target.value } : c,
                            )
                            show({ ...proposal, plan: { ...proposal.plan, cards } })
                          }}
                        />
                        {invalidField === 'plan-field-' + card.id + '-' + field && (
                          <small role="alert" className="rc-warn" data-ui="plan-error">
                            {error}
                          </small>
                        )}
                      </label>
                    ))}
                  </div>
                </details>
              ))}
            </div>
            {proposal.memories.length > 0 && (
              <section className="rc-plan-memories">
                <strong>{t('建议记忆', 'Suggested memories')}</strong>
                <small>
                  {t(
                    '所有节点共享简报。核对上下文后，勾选要额外分配的原文。',
                    'Every card receives the brief. Check each quote before assigning it as a memory.',
                  )}
                </small>
                {proposal.memories.map((m, i) => (
                  <div key={i}>
                    <label>
                      <input
                        type="checkbox"
                        data-ui={'plan-memory-' + i}
                        checked={selection.includes(i)}
                        onChange={(e) =>
                          select(e.target.checked ? [...selection, i] : selection.filter((j) => i !== j))
                        }
                      />
                      <span>{m.text}</span>
                    </label>
                    <details>
                      <summary>
                        {t('接收节点', 'Recipients')} · {m.targets.map(title).join(' / ')}
                      </summary>
                      {proposal.plan.cards.map((c) => (
                        <label key={c.id}>
                          <input
                            type="checkbox"
                            checked={m.targets.includes(c.id)}
                            disabled={
                              c.kind === 'brief' || (m.targets.length === 1 && m.targets.includes(c.id))
                            }
                            onChange={(e) =>
                              memoryEdit(
                                i,
                                e.target.checked
                                  ? [...m.targets, c.id]
                                  : m.targets.filter((id) => id !== c.id),
                              )
                            }
                          />
                          {c.title}
                          {c.kind === 'brief' && t('（原文）', ' (source)')}
                        </label>
                      ))}
                    </details>
                  </div>
                ))}
              </section>
            )}
          </div>
        ) : (
          <>
            {bridge && session ? (
              <div className="rc-plan-group">
                <small>
                  {t(
                    '发送草稿后，等回复完成再读取。只读取这次编排的最新一轮。',
                    'Send the draft in DSH, then read the completed answer from the latest turn.',
                  )}
                </small>
                <div className="rc-actions">
                  <button
                    data-ui="plan-read"
                    className="rc-primary"
                    onClick={() => native('read')}
                    disabled={busy}
                  >
                    {t('读取最新方案', 'Read latest plan')}
                  </button>
                  <button data-ui="plan-return" disabled={busy} onClick={() => native('open')}>
                    {t('编排对话', 'Planning chat')}
                    <ArrowUpRight size={15} />
                  </button>
                </div>
              </div>
            ) : null}
            <div className="rc-plan-group">
              <small>
                {t(
                  '只用这次目标，规划分工、依赖、交付要求和记忆。',
                  'Use only this goal to plan responsibilities, links, outputs and shared memories.',
                )}
              </small>
              <details>
                <summary data-ui="plan-preview">{t('预览编排请求', 'Preview prompt')}</summary>
                <pre data-ui="plan-prompt" tabIndex={0}>
                  {prompt}
                </pre>
                <button
                  className="rc-ref"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(prompt)
                      copy(true)
                    } catch {
                      fail(t('请手动选取预览内容。', 'Select and copy the preview manually.'))
                    }
                  }}
                >
                  <Copy size={14} />
                  {copied ? t('已复制', 'Copied') : t('复制请求', 'Copy prompt')}
                </button>
              </details>
              {bridge && !session && (
                <>
                  <label className="rc-space">
                    {t('工作区', 'Workspace')}{' '}
                    <select disabled={busy} value={workspace} onChange={(e) => selectSpace(e.target.value)}>
                      {!workspace && <option value="">{t('选择工作区', 'Choose workspace')}</option>}
                      {spaces.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="rc-primary"
                    data-ui="plan-compose"
                    disabled={busy || !workspace}
                    onClick={() => native('compose')}
                  >
                    <MessageSquare size={15} />
                    {t('新建 DSH 编排草稿', 'New planning draft in DSH')}
                  </button>
                  <small>
                    {t(
                      '由你发送。回答完成后，回到画布点「继续编排」。',
                      'You decide when to send. Return to the canvas and choose Resume plan.',
                    )}
                  </small>
                </>
              )}
            </div>
            <div className="rc-plan-group">
              <button
                className="rc-ref"
                onClick={() => {
                  try {
                    present(localBlueprint(goal))
                  } catch {
                    fail(invalid)
                  }
                }}
                data-ui="plan-local"
                disabled={busy}
              >
                <Orbit size={15} />
                {t('预览本地拆解', 'Preview local plan')}
              </button>
              <details open={!bridge || undefined}>
                <summary>{t('粘贴编排回复', 'Paste a plan')}</summary>
                <textarea
                  rows={3}
                  data-ui="plan-json"
                  value={raw}
                  onChange={(e) => paste(e.target.value)}
                  disabled={busy}
                  aria-label={t('编排回复', 'Plan JSON')}
                  placeholder={t('粘贴完整的 JSON 回复', 'Paste a full JSON response')}
                />
                <button
                  className="rc-ref"
                  data-ui="plan-parse"
                  disabled={busy}
                  onClick={() => parse(raw, 'paste')}
                >
                  {t('预览方案', 'Review plan')}
                </button>
              </details>
            </div>
            {session && (
              <button
                data-ui="plan-discard"
                className="rc-discard"
                disabled={busy}
                onClick={() => {
                  if (store()) close()
                  else fail(changed)
                }}
              >
                {t('移除待办，保留 DSH 对话', 'Clear reminder and keep DSH chat')}
              </button>
            )}
          </>
        )}
      </div>
      {exit ? (
        <div className="rc-title rc-plan-footer" role="alert">
          <small>{t('放弃未保存的编排修改？', 'Discard your edits?')}</small>
          <button data-ui="plan-stay" autoFocus onClick={() => ask(undefined)}>
            {t('继续编辑', 'Keep editing')}
          </button>
          <button data-ui="plan-leave" onClick={() => leave(exit, true)}>
            {t('放弃修改', 'Discard')}
          </button>
        </div>
      ) : (
        proposal && (
          <div className="rc-title rc-plan-footer">
            <small>
              {t('展开节点可编辑。确认后新建项目。', 'Expand cards to edit. Creates a new project.')}
            </small>
            <button data-ui="plan-apply" className="rc-primary" onClick={confirm}>
              <Check size={15} />
              {t('确认创建', 'Create project')}
            </button>
          </div>
        )
      )}
    </section>
  )
}
