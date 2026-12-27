import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, MessageSquare, Copy, X } from 'lucide-react'
import type { Bridge } from './App.tsx'
import type { Agenda, Item, Issue } from './agenda.ts'
import { unwrap, type Field } from './proposal.ts'
import {
  applyProposal,
  bindLead,
  chatSummary,
  leadCurrent,
  leadPrompt,
  preview,
  type Proposal,
} from './lead.ts'
import { count, type Board } from './flow.ts'

type Props = {
  p: Board
  report: Agenda
  zh: boolean
  space: string
  choose: (space: string) => void
  bridge?: Bridge
  save: (b: Board, remember?: boolean) => void
  focus: (id: string) => void
  journal: (notes: string[]) => void
  briefLead: () => void
  openChat?: () => void
  close: () => void
  highlight: (id?: string) => void
  storageCurrent: () => boolean
}
export default function Lead({
  p,
  report,
  zh,
  space,
  choose,
  bridge,
  save,
  focus,
  journal,
  briefLead,
  openChat,
  close,
  highlight,
  storageCurrent,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const session = p.lead?.session
  const actions = p.lead?.actions ?? []
  const spaces = bridge?.workspaces() ?? []
  const [busy, working] = useState(false)
  const [detailed, expand] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [manual, edit] = useState(false)
  const [proposal, show] = useState<Proposal>()
  const [copied, copiedNow] = useState(false)
  const copyLabel = t('复制进度摘要', 'Copy progress summary')
  const [error, fail] = useState('')
  const [notice, notify] = useState('')
  const [json, write] = useState('')
  const ticket = useRef(0)
  const panel = useRef<HTMLElement>(null)
  const fieldNames = {
    task: t('任务', 'Task'),
    check: t('验收要求', 'Acceptance criteria'),
    deliverable: t('交付内容', 'Deliverable'),
  }
  const card = (id: string) => p.plan.cards.find((c) => c.id === id)!
  const title = (id: string) => card(id).title
  const { items, issues, goal, total, done } = report
  const pending = items.filter((i) => i.state !== 'approved' || i.reason === 'revision')
  const completed = items.filter((i) => i.state === 'approved' && i.reason !== 'revision')
  const conflicts = issues.filter((i) => i.notes.length)
  const other = issues.filter((i) => !i.notes.length)
  const actionable = pending.filter((i) => !i.waiting.length && i.reason !== 'evidence')
  const waiting = pending.filter((i) => i.waiting.length && i.reason !== 'evidence')
  const [target, pick] = useState((pending[0] ?? items[0]).id)
  const [field, setField] = useState<Field>('check')
  const [value, replace] = useState(card(target)[field])
  const [reason, explain] = useState('')
  const prompt = leadPrompt(p, detailed, zh)
  const outdated = session && !leadCurrent(p)
  const invalid = t(
    '建议无效。请提供一个已有节点、可修改字段、新内容和理由。',
    'Invalid change. Check the card ID, field, new text and reason.',
  )
  const reset = () => {
    show(undefined)
    highlight()
    fail('')
    notify('')
  }
  useLayoutEffect(() => {
    working(false)
    return () => {
      ticket.current++
    }
  }, [p, space])
  useLayoutEffect(() => {
    if (proposal || error || notice) panel.current?.scrollTo({ top: 0 })
  }, [proposal, error, notice])
  async function copyProgress() {
    copiedNow(false)
    fail('')
    try {
      await navigator.clipboard.writeText(chatSummary(p, zh))
      copiedNow(true)
    } catch {
      fail(t('复制失败，请重试', 'Could not copy progress. Try again.'))
    }
  }
  React.useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => copiedNow(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  function inspect(raw: string, from?: string) {
    reset()
    if (/^\s*\{\s*"ok"\s*:\s*true\s*\}\s*$/.test(raw.length <= 24000 ? unwrap(raw) : '')) {
      notify(t('本轮没有修改建议。', 'No change recommended.'))
      return
    }
    try {
      const next = preview(p, raw, from)
      show(next)
      highlight(next.card)
      edit(false)
      write('')
    } catch {
      fail(invalid)
    }
  }
  async function request(mode: 'compose' | 'read' | 'return') {
    if (!bridge || busy) return
    if (mode !== 'return' && !storageCurrent()) return
    const id = ++ticket.current
    const active = () => ticket.current === id && storageCurrent()
    reset()
    working(true)
    try {
      if (mode === 'compose') {
        await bridge.compose(
          prompt,
          (sid) => {
            if (active()) save(bindLead(p, sid, detailed))
          },
          space,
          active,
        )
      } else if (session && mode === 'return') {
        await bridge.open(session)
      } else if (session && leadCurrent(p)) {
        const [reply] = await bridge.replies(session, true)
        if (!active()) return
        if (!reply)
          fail(
            t(
              '还没有已完成的回复。请在原对话中检查发送状态。',
              'No completed reply. Check the original chat.',
            ),
          )
        else inspect(reply.text, session)
      }
    } catch {
      if (active())
        fail(
          t(
            '无法访问 DSH 会话，请检查工作区后重试。',
            'Session unavailable. Check the DSH workspace and retry.',
          ),
        )
    } finally {
      if (ticket.current === id) working(false)
    }
  }
  function apply() {
    if (!proposal) return
    reset()
    if (!storageCurrent()) {
      fail(t('更改未保存，请重新加载项目再评审。', 'Changes unsaved. Reload the project before reviewing.'))
      return
    }
    try {
      const next = applyProposal(p, proposal)
      save(next, true)
      replace(next.plan.cards.find((c) => c.id === target)![field])
      explain('')
      notify(
        title(proposal.card) +
          t(
            ' 已更新。原有成果保留，可在画布撤销。',
            ' updated. Earlier versions are preserved. Undo on the canvas.',
          ),
      )
    } catch {
      fail(t('项目已变更，请重新评审。', 'Project changed. Review again.'))
    }
  }
  function hint(i: Item) {
    if (i.reason === 'revision') return t('待比较修订', 'Compare revision')
    if (i.reason === 'checks') return t('验收未通过 · ' + i.failed + ' 项', 'Failed checks · ' + i.failed)
    if (i.reason === 'evidence') return t('先复核记录依据', 'Recheck evidence')
    if (i.waiting.length) return t('等待 ', 'Waiting for ') + i.waiting.map(title).join(' · ')
    if (i.changes.length)
      return (
        t('复核 ', 'Recheck ') + i.changes.map((c) => title(c.id) + ' v' + c.was + ' → v' + c.now).join(' · ')
      )
    if (i.reason === 'notes') return t('复核更新的项目记录', 'Check revised entries')
    if (i.reason === 'task') return t('按新要求复核', 'Review against new requirements')
    return {
      ready: t('可以开始', 'Ready'),
      approved: t('已确认', 'Approved'),
      draft: t('审阅草稿', 'Review draft'),
      blocked: t('等待输入', 'Waiting'),
      stale: t('复核成果', 'Review again'),
    }[i.state]
  }
  function row(i: Item) {
    return (
      <button key={i.id} data-ui={'lead-go-' + i.id} className="rc-queue" onClick={() => focus(i.id)}>
        <span>
          {title(i.id)}
          {count(p, i.id) > 0 && <small> v{count(p, i.id)}</small>}
        </span>
        <small>{hint(i)}</small>
        <ChevronRight size={14} />
      </button>
    )
  }
  function issueRow(i: Issue, k: number) {
    const text = {
      conflict: t('可能冲突，请核对', 'Possible conflict. Compare decisions'),
      evidence: t('依据已更新，复核记录', 'Evidence changed. Check entries'),
      chat: t('原对话上下文已变化', 'Earlier chat context changed'),
      excerpt: t('摘录来自旧任务', 'Excerpt from an earlier task'),
    }[i.kind]
    return (
      <button
        key={k}
        className={'rc-queue' + (i.notes.length ? ' rc-flag' : '')}
        onClick={() => (i.notes.length ? journal(i.notes) : focus(i.card!))}
      >
        <span>
          {title(i.card!)}
          {i.metric ? ' · ' + i.metric : ''}
        </span>
        <small>{text}</small>
        <ArrowUpRight size={14} />
      </button>
    )
  }
  return (
    <aside className="rc-panel rc-lead" ref={panel} aria-label={t('总 Agent 协作', 'Project lead')}>
      <div className="rc-title">
        <h2>{t('总 Agent', 'Project lead')}</h2>
        <small>
          {done} / {total} {t('已确认', 'approved')}
        </small>
        <button data-ui="lead-summary" aria-label={copyLabel} title={copyLabel} onClick={copyProgress}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <button data-ui="lead-close" onClick={close} aria-label={t('关闭', 'Close')}>
          <X size={18} />
        </button>
      </div>
      {error && (
        <p role="alert" data-ui="lead-error" className="rc-warn">
          {error}
        </p>
      )}
      {notice && (
        <p className="rc-highlight" role="status">
          {notice}
        </p>
      )}
      {proposal && (
        <section className="rc-diff" data-ui="lead-diff">
          <strong>
            {title(proposal.card)} · {fieldNames[proposal.field]}
          </strong>
          <p>{proposal.reason}</p>
          <small>{t('当前', 'Current')}</small>
          <p>{proposal.before}</p>
          <small>{t('拟改为', 'Proposed')}</small>
          <p className="rc-replacement">{proposal.value}</p>
          <small>{t('影响范围', 'Affected cards')}</small>
          <p>
            {proposal.affected.map((id) => title(id) + (count(p, id) ? ' v' + count(p, id) : '')).join(' · ')}
          </p>
          <small>
            {t(
              '只改此项设置。已确认的相关成果需复核，修改内容会随模板导出。',
              'Only this setting changes. Affected approvals need review. The new text is exported in templates.',
            )}
          </small>
          <div className="rc-actions">
            <button data-ui="lead-dismiss" onClick={reset}>
              {t('暂不修改', 'Dismiss')}
            </button>
            <button data-ui="lead-apply" className="rc-primary" onClick={apply}>
              <Check size={15} />
              {t('确认修改', 'Apply change')}
            </button>
          </div>
        </section>
      )}
      <div data-ui="lead-inbox" className="rc-inbox">
        <p className="rc-mission">{goal}</p>
        <div className="rc-actions rc-lead-hub-actions">
          {openChat && (
            <button className="rc-accent-btn" data-ui="lead-hub-chat" onClick={openChat} disabled={busy}>
              <MessageSquare size={15} />
              {p.leadChat ? t('继续总 Agent 对话', 'Resume lead chat') : t('开启总 Agent 对话', 'Open lead chat')}
            </button>
          )}
          <button className="rc-ref" data-ui="lead-changes" onClick={briefLead} disabled={busy}>
            <MessageSquare size={15} />
            {t('带给总 Agent', 'Brief lead')}
          </button>
        </div>
        {conflicts.map(issueRow)}
        {actionable.map(row)}
        {waiting.length > 0 && (
          <details>
            <summary data-ui="lead-waiting">
              {t('等待上游', 'Waiting for inputs')} · {waiting.length}
            </summary>
            {waiting.map(row)}
          </details>
        )}
        {completed.length > 0 && (
          <details>
            <summary>
              {done === total
                ? t('全部确认，可导出成果', 'All approved. Ready to export')
                : t('已确认', 'Approved') + ' · ' + done}
            </summary>
            {completed.map(row)}
          </details>
        )}
        {other.length > 0 && (
          <details>
            <summary>
              {t('对话与摘录提醒', 'Chat and excerpt alerts')} · {other.length}
            </summary>
            {other.map(issueRow)}
          </details>
        )}
      </div>
      {!proposal && (
        <>
          {bridge && session && (
            <div className="rc-review-session">
              {outdated && (
                <small data-ui="lead-stale">
                  {t(
                    '项目已变化。原对话可回看，采纳建议需重新评审。',
                    'Project changed. Start a fresh review before importing another suggestion.',
                  )}
                </small>
              )}
              <div className="rc-actions">
                {!outdated && (
                  <button
                    className="rc-primary"
                    data-ui="lead-read"
                    disabled={busy}
                    onClick={() => request('read')}
                  >
                    {t('读取最新建议', 'Read latest suggestion')}
                  </button>
                )}
                <button data-ui="lead-return" disabled={busy} onClick={() => request('return')}>
                  {t('回到评审对话', 'Open review chat')}
                  <ArrowUpRight size={14} />
                </button>
              </div>
            </div>
          )}
          <details open={reviewOpen} onToggle={(e) => setReviewOpen(e.currentTarget.open)}>
            <summary data-ui="lead-review">{t('项目评审', 'Project review')}</summary>
            <section className="rc-review">
              <small>
                {t(
                  '含简报、节点设置与进度，发送前请预览。',
                  'Includes the brief, settings and progress. Preview before sending.',
                )}
              </small>
              <label className="rc-opt">
                <input
                  data-ui="lead-details"
                  type="checkbox"
                  checked={detailed}
                  disabled={busy}
                  onChange={(e) => expand(e.target.checked)}
                />
                {t(
                  '附上已确认成果节选与有效决策',
                  'Include approved excerpts and current assigned decisions',
                )}
              </label>
              <details>
                <summary data-ui="lead-preview">{t('预览评审内容', 'Preview review prompt')}</summary>
                <pre data-ui="lead-prompt" tabIndex={0}>
                  {prompt}
                </pre>
              </details>
              {bridge && spaces.length === 1 && (
                <small>
                  {t('工作区', 'Workspace')} · {spaces[0].title}
                </small>
              )}
              {bridge && spaces.length !== 1 && (
                <label className="rc-space">
                  {t('工作区', 'Workspace')}
                  <select disabled={busy} value={space} onChange={(e) => choose(e.target.value)}>
                    {!space && <option value="">{t('选择 DSH 工作区', 'Choose DSH workspace')}</option>}
                    {spaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {bridge && (
                <button
                  data-ui="lead-compose"
                  className={session ? '' : 'rc-primary'}
                  disabled={!space || busy}
                  onClick={() => request('compose')}
                >
                  <MessageSquare size={15} />
                  {t('新建 DSH 评审草稿', 'New review draft in DSH')}
                </button>
              )}
              <button
                data-ui="lead-manual"
                aria-expanded={manual}
                disabled={busy}
                onClick={() => {
                  reset()
                  edit(!manual)
                }}
              >
                {manual
                  ? t('收起建议编辑', 'Hide editor')
                  : t('手动提议或粘贴回复', 'Suggest an edit or paste a reply')}
              </button>
              {manual && (
                <div
                  className="rc-form"
                  ref={(el) => {
                    if (el) el.inert = busy
                  }}
                >
                  <label>
                    {t('节点', 'Card')}
                    <select
                      value={target}
                      onChange={(e) => {
                        pick(e.target.value)
                        explain('')
                        replace(card(e.target.value)[field])
                      }}
                    >
                      {p.plan.cards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('字段', 'Setting')}
                    <select
                      value={field}
                      onChange={(e) => {
                        const f = e.target.value as Field
                        setField(f)
                        explain('')
                        replace(card(target)[f])
                      }}
                    >
                      {Object.entries(fieldNames).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t('新内容', 'New text')}
                    <textarea value={value} maxLength={4000} onChange={(e) => replace(e.target.value)} />
                  </label>
                  <label>
                    {t('修改理由', 'Reason')}
                    <textarea value={reason} maxLength={1200} onChange={(e) => explain(e.target.value)} />
                  </label>
                  <button
                    disabled={busy || !reason.trim() || !value.trim() || value.trim() === card(target)[field]}
                    onClick={() => inspect(JSON.stringify({ card: target, field, value, reason }))}
                  >
                    {t('预览修改', 'Review edit')}
                  </button>
                  <label>
                    {t('或粘贴评审回复 · JSON', 'Or paste a JSON reply')}
                    <textarea
                      data-ui="lead-json"
                      value={json}
                      maxLength={24000}
                      onChange={(e) => write(e.target.value)}
                    />
                  </label>
                  <button data-ui="lead-parse" disabled={busy} onClick={() => inspect(json)}>
                    {t('解析建议', 'Review reply')}
                  </button>
                </div>
              )}
            </section>
          </details>
        </>
      )}
      {!!actions.length && (
        <details>
          <summary data-ui="lead-history">
            {t('修改记录', 'Change history')} · {actions.length}
          </summary>
          {actions
            .slice()
            .reverse()
            .map((a, i) => (
              <div className="rc-entry" key={i}>
                <small>
                  {new Date(a.at).toLocaleString(zh ? 'zh-CN' : 'en')} ·{' '}
                  {a.via === 'session' ? 'DSH' : t('手动', 'Manual')}
                </small>
                <p>
                  <b>
                    {title(a.card)} · {fieldNames[a.field]}
                  </b>
                </p>
                <p>{a.reason}</p>
                {card(a.card)[a.field] !== a.value && (
                  <small>{t('当前设置已不同', 'The current setting differs')}</small>
                )}
                <details>
                  <summary>{t('查看当时修改', 'Compare at the time')}</summary>
                  <p>{a.before}</p>
                  <p className="rc-highlight">{a.value}</p>
                </details>
              </div>
            ))}
        </details>
      )}
    </aside>
  )
}
