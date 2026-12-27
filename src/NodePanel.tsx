import React, { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, MessageSquare, PenLine, Plus, Route, Trash2, Undo2, X } from 'lucide-react'
import type { Bridge } from './App.tsx'
import { inputSummary } from './canvasAction.ts'
import { CapabilityFields, CapabilityLine, readCapability } from './Capabilities.tsx'
import { defaults, problems, rules, type Capability } from './capabilities.ts'
import { Collect, Source } from './Excerpts.tsx'
import {
  appendExcerpt,
  assigned,
  briefFor,
  canRemoveCard,
  chatOutdated,
  clipsFor,
  count,
  current,
  earlierExcerpts,
  mark,
  recordNeedsReview,
  saveDraft,
  textFor,
  type Board,
} from './flow.ts'
import type { Card } from './planner.ts'
import { VersionLinks } from './ProjectHistory.tsx'
import { RecordLine } from './Records.tsx'
import { pendingRevision, undoRevision } from './revision.ts'
import { ClipList } from './SourceCapture.tsx'

type T = (cn: string, en: string) => string

function Settings({
  card,
  board,
  t,
  onChange,
  onRemove,
}: {
  card: Card
  board: Board
  t: T
  onChange: (next: Card, settings: Capability) => void
  onRemove?: () => void
}) {
  const [deps, setDeps] = useState(card.depends)
  const [error, fail] = useState(false)
  const [confirmRemove, askRemove] = useState(false)
  return (
    <form
      className="rc-form"
      onInput={() => fail(false)}
      key={JSON.stringify(card)}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const updated = {
          ...card,
          title: String(data.get('title')),
          task: String(data.get('task')),
          check: String(data.get('check')),
          deliverable: String(data.get('deliverable')),
          depends: data.getAll('depends').map(String),
        }
        try {
          const profile = readCapability(data, updated, board.plan.cards.find((n) => n.kind === 'brief')!.id)
          fail(false)
          onChange(updated, profile)
        } catch {
          fail(true)
          e.currentTarget.querySelector('details')?.setAttribute('open', '')
        }
      }}
    >
      {(
        [
          ['title', t('名称', 'Name')],
          ['task', t('任务', 'Task')],
          ['deliverable', t('成果要求', 'Deliverable')],
          ['check', t('确认标准', 'Review criteria')],
        ] as const
      ).map(([key, caption]) => (
        <label key={key}>
          {caption}
          {key === 'title' ? (
            <input required name={key} maxLength={240} defaultValue={card[key]} />
          ) : (
            <textarea required name={key} maxLength={4000} rows={3} defaultValue={card[key]} />
          )}
        </label>
      ))}
      {card.kind !== 'brief' && (
        <fieldset>
          <legend>{t('上游输入', 'Inputs')}</legend>
          {board.plan.cards
            .filter((c) => c.id !== card.id && c.kind !== 'result')
            .map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  name="depends"
                  onChange={(e) => setDeps(new FormData(e.currentTarget.form!).getAll('depends').map(String))}
                  defaultChecked={card.depends.includes(c.id)}
                  value={c.id}
                />
                {c.title}
              </label>
            ))}
        </fieldset>
      )}
      <CapabilityFields
        card={{ ...card, depends: deps }}
        cards={board.plan.cards}
        t={t}
        value={
          board.capabilities?.[card.id] ??
          defaults(card, board.plan.cards.find((n) => n.kind === 'brief')!.id)
        }
      />
      {onRemove && (
        <div className="rc-actions rc-minor">
          {confirmRemove ? (
            <>
              <button type="button" data-ui="confirm-remove-card" className="rc-warn" onClick={onRemove}>
                <Trash2 size={14} />
                {t('确认移除此节点（可撤销）', 'Confirm remove card (undoable)')}
              </button>
              <button type="button" onClick={() => askRemove(false)}>
                {t('取消', 'Cancel')}
              </button>
            </>
          ) : (
            <button type="button" data-ui="remove-card" onClick={() => askRemove(true)}>
              <Trash2 size={14} />
              {t('移除此节点…', 'Remove card…')}
            </button>
          )}
        </div>
      )}
      <div className="rc-save-bar">
        {error && (
          <p role="alert" className="rc-warn">
            {t(
              '请检查数量、长度、重复项和禁用词冲突。',
              'Check length, duplicate entries and conflicting phrases.',
            )}
          </p>
        )}
        <button data-ui="save-settings" className="rc-primary">
          {t('保存设置', 'Save settings')}
        </button>
      </div>
    </form>
  )
}

function Snapshot({
  p,
  id,
  number,
  zh,
  bridge,
  t,
  focus,
  highlight,
}: {
  p: Board
  id: string
  number: number
  zh: boolean
  bridge?: Bridge
  t: T
  focus: (id: string, version?: number) => void
  highlight?: boolean
}) {
  const v = p.log[id][number - 1]
  return (
    <div data-version={number} className={highlight ? 'rc-highlight' : ''}>
      <b>
        v{number} · {highlight ? t('已确认版本', 'Approved version') : v.spec.title}
      </b>
      {v.capability && (
        <CapabilityLine
          c={v.capability}
          cards={v.spec.depends.map((d, j) => p.log[d][v.inputs[j] - 1].spec)}
          t={t}
          history
        />
      )}
      <pre>{v.text}</pre>
      <ClipList clips={v.clips} t={t} />
      {v.origins?.map((origin, j) => (
        <Source key={j} origin={origin} bridge={bridge} zh={zh} />
      ))}
      {!!v.refs?.length && (
        <details>
          <summary>
            {t('当时的记录', 'Notes at approval')} · {v.refs.length}
          </summary>
          {v.refs.map((refId) => (
            <RecordLine key={refId} t={t} note={p.records.find((x) => x.id === refId)!} />
          ))}
        </details>
      )}
      <VersionLinks p={p} id={id} version={number} t={t} focus={focus} />
    </div>
  )
}

export type NodePanelProps = {
  p: Board
  n: Card
  states: Record<string, 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'>
  zh: boolean
  t: T
  bridge?: Bridge
  space: string
  workspace: React.ReactNode
  busy: boolean
  editing: boolean
  setEditing: (v: boolean) => void
  version?: number
  reveal: (v?: number) => void
  hasTrail: boolean
  goBack: () => void
  dismissNode: () => void
  follow: (id: string, v?: number) => void
  reviewed: boolean
  ack: (v: boolean) => void
  collectIntent?: string
  clearCollectIntent: () => void
  onChangeCard: (next: Card, profile?: Capability) => void
  onRemoveCard: (id: string) => void
  onCompose: () => void
  onStartRevision: () => void
  onCapture: (id: string) => void
  onJournalView: (from?: string, notes?: string[], editDirect?: boolean) => void
  onTraceView: (from: string) => void
  onUpdate: (board: Board, remember?: boolean, defer?: boolean) => void
  onFlushDraft: () => void
  onPersistBoard: (board: Board, reset?: boolean) => boolean
  onApproved: (nextBoard: Board, id: string) => void
  onFail: (message: string) => void
}

export default function NodePanel({
  p,
  n,
  states,
  zh,
  t,
  bridge,
  space,
  workspace,
  busy,
  editing,
  setEditing,
  version,
  reveal,
  hasTrail,
  goBack,
  dismissNode,
  follow,
  reviewed,
  ack,
  collectIntent,
  clearCollectIntent,
  onChangeCard,
  onRemoveCard,
  onCompose,
  onStartRevision,
  onCapture,
  onJournalView,
  onTraceView,
  onUpdate,
  onFlushDraft,
  onPersistBoard,
  onApproved,
  onFail,
}: NodePanelProps) {
  const cards = p.plan.cards
  const assignedNotes = assigned(p, n.id)
  const evidenceBlocked = assignedNotes.some((item) => recordNeedsReview(p, item, states))
  const ready = !evidenceBlocked && n.depends.every((id) => states[id] === 'approved')
  const preview = ready ? briefFor(p, n.id) : ''
  const text = textFor(p, n.id)
  const cap = p.capabilities?.[n.id]
  const issues = problems(cap, text, t)
  const back = p.sessions[n.id]
  const earlier = earlierExcerpts(p, n.id, text)
  const staleChat = !!(back && chatOutdated(p, n.id))
  const hasCurrentChat = !!(back && bridge && !staleChat)
  const inputs = inputSummary(p, n.id, zh)
  const expandBrief = !!(ready && !hasCurrentChat && (!text.trim() || states[n.id] === 'stale'))

  return (
    <aside className="rc-panel rc-node" key={p.key + n.id}>
      <div className="rc-title">
        {hasTrail && !editing && (
          <button
            data-ui="record-back"
            onClick={goBack}
            aria-label={t('返回', 'Back')}
            title={t('返回', 'Back')}
          >
            <ArrowLeft size={16} />
          </button>
        )}
        <h2>{version ? p.log[n.id][version - 1].spec.title : n.title}</h2>
        {version ? (
          <button data-ui="record-current" onClick={() => reveal(undefined)}>
            {t('当前任务', 'Current task')}
          </button>
        ) : (
          <button data-ui="settings" onClick={() => setEditing(!editing)}>
            {editing ? t('返回', 'Back') : t('设置', 'Settings')}
          </button>
        )}
        <button data-ui="close" aria-label={t('关闭', 'Close')} onClick={dismissNode}>
          <X size={18} />
        </button>
      </div>
      {version ? (
        <div className="rc-node-scroll" key={version}>
          <Snapshot
            p={p}
            id={n.id}
            number={version}
            zh={zh}
            bridge={bridge}
            t={t}
            focus={follow}
            highlight
          />
        </div>
      ) : editing ? (
        <Settings
          card={n}
          board={p}
          t={t}
          onChange={onChangeCard}
          onRemove={canRemoveCard(p, n.id) ? () => onRemoveCard(n.id) : undefined}
        />
      ) : (
        <>
          <div className="rc-node-scroll">
            <p>{n.task}</p>
            {cap && <CapabilityLine c={cap} cards={cards} t={t} />}
            {n.depends.map((k) => (
              <button className="rc-ref" key={k} onClick={() => follow(k)}>
                {states[k] === 'approved' ? <Check size={15} /> : <ArrowRight size={15} />}
                {cards.find((c) => c.id === k)!.title} ·{' '}
                {states[k] === 'approved' ? 'v' + count(p, k) : t('待复核', 'Review required')}
                {cap &&
                  !(cards.find((c) => c.id === k)!.kind === 'brief' ? cap.goal : cap.inputs.includes(k)) && (
                    <small>{t('仅依赖', 'Dependency only')}</small>
                  )}
              </button>
            ))}
            <div className="rc-criteria">
              <strong>{n.deliverable}</strong>
              <p>{n.check}</p>
            </div>
            {assignedNotes.length > 0 && (
              <details className="rc-assigned">
                <summary>
                  {t('分配的记录', 'Assigned notes')} · {assignedNotes.length}
                </summary>
                {assignedNotes.map((note) => (
                  <RecordLine key={note.id} t={t} note={note} />
                ))}
              </details>
            )}
            {states[n.id] === 'stale' && (
              <p className="rc-warn">
                {t(
                  '任务、能力、上游版本或记录有变化，请复核原成果。',
                  'Task, capabilities, inputs or notes changed. Review this result.',
                )}
              </p>
            )}
            {ready ? (
              <>
                <details key={`${p.key}:${n.id}:${hasCurrentChat ? 1 : 0}`} open={expandBrief}>
                  <summary>
                    <span className="rc-brief-label">
                      <span>{t('任务预览', 'Preview brief')}</span>
                      {inputs.text && <small className="rc-preview-meta">{inputs.text}</small>}
                    </span>
                  </summary>
                  <pre>{preview}</pre>
                </details>
                {workspace}
                <div className="rc-actions">
                  {hasCurrentChat ? (
                    <>
                      <Collect
                        key={p.key + n.id}
                        session={back}
                        bridge={bridge}
                        zh={zh}
                        highlight
                        autoOpen={collectIntent === n.id}
                        onAutoOpened={clearCollectIntent}
                        used={p.origins[n.id] ?? current(p, n.id)?.origins}
                        remaining={12000 - text.length - (text ? 2 : 0)}
                        onApply={(origin) => {
                          try {
                            onUpdate(appendExcerpt(p, n.id, origin))
                          } catch {
                            onFail(
                              t(
                                '请检查是否已选过这段内容，或重新打开对话。',
                                'Check for duplicate passages or reopen this chat.',
                              ),
                            )
                          }
                        }}
                      />
                      <button
                        data-ui="return"
                        onClick={() => {
                          bridge.returnTo = { project: p.key, card: n.id, session: back, workspace: space }
                          bridge.open(back).catch(() => {
                            delete bridge.returnTo
                            onFail(t('会话不可用', 'Session unavailable'))
                          })
                        }}
                      >
                        {t('上次对话', 'Last chat')}
                      </button>
                      <button
                        data-ui="compose"
                        className="rc-quiet-btn"
                        title={t(
                          '开启新的 DSH 对话，原对话会保留在 DSH 中',
                          'Start a new DSH chat without altering the earlier one',
                        )}
                        disabled={busy || !space || (!text.trim() && n.kind === 'brief')}
                        onClick={onCompose}
                      >
                        <MessageSquare size={15} />
                        {t('重开草稿', 'New draft')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        data-ui="compose"
                        className="rc-accent-btn"
                        disabled={busy || (!!bridge && !space) || (!text.trim() && n.kind === 'brief')}
                        onClick={onCompose}
                      >
                        <MessageSquare size={15} />
                        {bridge ? t('新建 DSH 草稿', 'Draft in DSH') : t('复制任务', 'Copy brief')}
                      </button>
                      {back && bridge && (
                        <button
                          data-ui="return"
                          onClick={() => {
                            bridge.returnTo = { project: p.key, card: n.id, session: back, workspace: space }
                            bridge.open(back).catch(() => {
                              delete bridge.returnTo
                              onFail(t('会话不可用', 'Session unavailable'))
                            })
                          }}
                        >
                          {t('上次对话', 'Last chat')}
                        </button>
                      )}
                      {staleChat && (
                        <small className="rc-warn">
                          {t(
                            '上次对话的输入已变化或版本未知。请新建草稿后再选取。',
                            'Earlier chat used different or unknown inputs. Start a new draft to collect replies.',
                          )}
                        </small>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : evidenceBlocked ? (
              <button
                className="rc-warn"
                data-ui="review-evidence"
                onClick={() => {
                  const paused = assignedNotes
                    .filter((x) => recordNeedsReview(p, x, states))
                    .map((x) => x.id)
                  onJournalView(undefined, paused, paused.length === 1)
                }}
              >
                {t('记录依据已变化，前往复核', 'Review changed evidence')}
                <ArrowRight size={15} />
              </button>
            ) : (
              <p className="rc-warn">{t('请先确认上游成果', 'Approve the inputs first.')}</p>
            )}
            {n.kind === 'brief' && (
              <small>
                {t(
                  '修改简报会更新下游目标。模板保留原始目标和节点配置，分享前请检查。',
                  'Updating the brief changes downstream scope. Review the original goal and card settings before sharing a template.',
                )}
              </small>
            )}
            <div className="rc-writing">
              <div className="rc-draft-line">
                <label htmlFor={'rc-copy-' + p.key}>
                  {n.kind === 'brief'
                    ? t('目标与约定', 'Scope and decisions')
                    : t('成果与决策依据', 'Result and rationale')}
                </label>
                <button data-ui="node-capture" onClick={() => onCapture(n.id)}>
                  <Plus size={14} />
                  {t('摘录', 'Capture')}
                </button>
                {p.revisionUndo?.[n.id] && (
                  <button data-ui="revision-undo" onClick={() => onPersistBoard(undoRevision(p, n.id))}>
                    <Undo2 size={14} />
                    {t('撤回', 'Undo')}
                  </button>
                )}
                {ready && text.trim() && (
                  <button data-ui="revise" onClick={onStartRevision}>
                    <PenLine size={14} />
                    {pendingRevision(p, n.id) ? t('查看修订', 'Review') : t('修订', 'Revise')}
                  </button>
                )}
              </div>
              <textarea
                key={count(p, n.id)}
                id={'rc-copy-' + p.key}
                data-ui="copy"
                rows={6}
                maxLength={12000}
                value={text}
                placeholder={t('在此填写或粘贴对话成果…', 'Write or paste the result here…')}
                onChange={(e) => onUpdate(saveDraft(p, n.id, e.currentTarget.value), false, true)}
                onBlur={onFlushDraft}
              />
            </div>
            <ClipList clips={clipsFor(p, n.id)} t={t} />
            {cap && !!rules(cap, t).length && (
              <div
                role="status"
                className="rc-validation"
                data-result={!text.trim() ? 'idle' : issues.length ? 'fail' : 'pass'}
                data-ui="checks"
              >
                <b>
                  {!text.trim()
                    ? t('待填写', 'Awaiting draft')
                    : issues.length
                      ? t('验收未通过 · ' + issues.length + ' 项', 'Failed checks · ' + issues.length)
                      : t('格式检查通过', 'Format checks passed')}
                </b>
                {!!text.trim() && issues.map((issue) => <span key={issue}>{issue}</span>)}
              </div>
            )}
            <div className="rc-actions rc-minor">
              {states[n.id] === 'approved' && (
                <button data-ui="decide-from" onClick={() => onJournalView(n.id)}>
                  {t('据此决策', 'Record decision')}
                </button>
              )}
              {n.kind !== 'result' && (
                <button data-ui="preview-impact" onClick={() => onTraceView(n.id)}>
                  <Route size={14} />
                  {t('预览影响', 'Preview impact')}
                </button>
              )}
            </div>
            {count(p, n.id) > 0 && (
              <details>
                <summary data-ui="versions">
                  {t('已确认版本', 'Approved versions')} · {count(p, n.id)}
                </summary>
                {p.log[n.id]
                  .map((_, i) => (
                    <Snapshot
                      key={i}
                      p={p}
                      id={n.id}
                      number={i + 1}
                      zh={zh}
                      bridge={bridge}
                      t={t}
                      focus={follow}
                    />
                  ))
                  .reverse()}
              </details>
            )}
            {earlier && ready && states[n.id] !== 'approved' && (
              <label className="rc-consent">
                <input
                  type="checkbox"
                  data-ui="recheck"
                  checked={reviewed}
                  onChange={(e) => ack(e.target.checked)}
                />
                {t(
                  '摘录来自较早的输入。我已按最新条件核对。',
                  'I checked earlier excerpts against the current inputs.',
                )}
              </label>
            )}
          </div>
          <button
            className="rc-primary"
            data-ui="approve"
            disabled={
              !ready ||
              issues.length > 0 ||
              states[n.id] === 'approved' ||
              !text.trim() ||
              (!!earlier && !reviewed)
            }
            onClick={() => {
              const nextBoard = mark(p, n.id, text, reviewed)
              if (onPersistBoard(nextBoard, false)) onApproved(nextBoard, n.id)
            }}
          >
            <Check size={16} />
            {states[n.id] === 'approved' ? t('已确认', 'Approved') : t('确认这版', 'Approve version')}
          </button>
        </>
      )}
    </aside>
  )
}
