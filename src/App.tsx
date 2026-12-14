import React, { useEffect, useState, useRef } from 'react'
import {
  ArrowRight,
  Orbit,
  BookOpen,
  Route,
  Check,
  ChevronDown,
  Download,
  FileJson,
  Globe2,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Undo2,
  Upload,
  Waypoints,
  X,
} from 'lucide-react'
import { agenda } from './agenda.ts'
import Lead from './Lead.tsx'
import Canvas from './Canvas.tsx'
import { planGoal, validatePlan, type Card } from './planner.ts'
import {
  start,
  bindChat,
  chatOutdated,
  earlierExcerpts,
  assigned,
  activeRecords,
  recordNeedsReview,
  appendExcerpt,
  changedInputs,
  current,
  count,
  statuses,
  revise,
  saveDraft,
  mark,
  briefFor,
  publish,
  loadBoard,
  loadBoards,
  type Board,
} from './flow.ts'
import css from './theme.css'
import { Records, RecordLine } from './Records.tsx'
import { Collect, Source } from './Excerpts.tsx'
import type { Reply } from './replies.ts'
import { impact } from './impact.ts'

export type Bridge = {
  replies: (id: string, latestOnly?: boolean) => Promise<Reply[]>
  subscribe: (notify: () => void) => () => void
  workspaces: () => { id: string; title: string }[]
  compose: (
    text: string,
    bind: (id: string) => void,
    workspaceId: string,
    active: () => boolean,
  ) => Promise<void>
  open: (id: string) => Promise<void>
}
type T = (cn: string, en: string) => string
const examples = [
  [
    '为独立书店策划周末读书会，比较场地、预算和报名风险，输出活动方案',
    'Plan a community podcast launch. Compare audiences, costs and distribution. Deliver a launch brief.',
  ],
  [
    '比较三家物流商的时效、价格和服务，输出选型建议',
    'Compare three couriers on speed, price and service. Deliver a recommendation.',
  ],
  [
    '研究独立开发者的痛点和付费意愿，交付产品立项备忘录',
    'Research independent developers. Compare unmet needs and willingness to pay. Deliver a product memo.',
  ],
]
const storageKey = 'rex-project-canvas-v2'
const legacyKey = 'rex-project-canvas-v1'
type Shelf = { boards: Board[]; zh: boolean }
function read(): Shelf {
  const zh = navigator.language.startsWith('zh')
  try {
    const raw = localStorage.getItem(storageKey) ?? localStorage.getItem(legacyKey)
    if (raw) {
      const { boards, zh } = JSON.parse(raw)
      if (Array.isArray(boards) && boards.length) return { boards: loadBoards(boards), zh: !!zh }
    }
  } catch {
    /* Never overwrite unreadable records. */
  }
  return { boards: [start(planGoal(examples[0][zh ? 0 : 1]))], zh }
}
function download(name: string, body: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/octet-stream' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
function config(card: Card, board: Board, t: T, onChange: (next: Card) => void) {
  return (
    <form
      className="rc-form"
      key={JSON.stringify(card)}
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        onChange({
          ...card,
          title: String(data.get('title')),
          task: String(data.get('task')),
          check: String(data.get('check')),
          deliverable: String(data.get('deliverable')),
          depends: data.getAll('depends').map(String),
        })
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
                  defaultChecked={card.depends.includes(c.id)}
                  value={c.id}
                />
                {c.title}
              </label>
            ))}
        </fieldset>
      )}
      <button className="rc-primary">{t('保存设置', 'Save settings')}</button>
    </form>
  )
}

export default function App({ bridge }: { bridge?: Bridge }) {
  const [shelf, set] = useState(read)
  const { boards, zh } = shelf
  const [p, ...rest] = boards
  const t: T = (a, b) => (zh ? a : b)
  const [error, fail] = useState('')
  const [memory, warn] = useState(false)
  const [chosen, choose] = useState('')
  const [, refresh] = useState(0)
  useEffect(() => bridge?.subscribe(() => refresh((k) => k + 1)), [bridge])
  const spaces = bridge?.workspaces() ?? []
  const space = spaces.length === 1 ? spaces[0].id : (spaces.find((w) => w.id === chosen)?.id ?? '')
  const [reviewed, ack] = useState(false)
  const pending = useRef(0)
  useEffect(
    () => () => {
      pending.current++
    },
    [],
  )
  const [busy, working] = useState(false)
  const [selected, select] = useState<string>()
  const [panel, show] = useState<string>()
  const [journal, openJournal] = useState<{ from?: string; notes?: string[] }>()
  const [lead, openLead] = useState(false)
  const [previewCard, highlight] = useState<string>()
  const report = React.useMemo(() => agenda(p), [p])
  const conflicts = report.issues.filter((i) => i.kind === 'conflict').length
  const [trace, setTrace] = useState<{ from?: string }>()
  const [version, reveal] = useState<number>()
  const [editing, edit] = useState(false)
  const [goal, setGoal] = useState('')
  const [deleting, askDelete] = useState(false)
  const [popover, pop] = useState<'menu' | 'new'>()
  const [past, history] = useState<Board[]>([])
  const shell = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!popover || !shell.current) return
    const root = shell.current
    const content = root.querySelectorAll<HTMLElement>('.rc-top,.rc-stage')
    const trigger = root.querySelector<HTMLElement>(
      popover === 'new' ? '[data-ui="new"]' : '[data-ui="more"]',
    )
    content.forEach((node) => (node.inert = true))
    root.querySelector<HTMLElement>(popover === 'new' ? '[data-ui="goal"]' : 'nav button')?.focus()
    return () => {
      content.forEach((node) => (node.inert = false))
      trigger?.focus({ preventScroll: true })
    }
  }, [popover])
  const upload = useRef<HTMLInputElement>(null)
  const initial = useRef(shelf)
  const original = useRef<string | null | undefined>(undefined)
  if (original.current === undefined) {
    try {
      original.current = localStorage.getItem(storageKey)
      const existing = original.current ?? localStorage.getItem(legacyKey)
      if (existing !== null && JSON.parse(existing).boards[0].key !== p.key) original.current = undefined
    } catch {
      original.current = undefined
    }
  }
  useEffect(() => {
    try {
      if (original.current === undefined || localStorage.getItem(storageKey) !== original.current)
        throw Error()
      // Viewing a saved project in a second tab must not rewrite the first tab's snapshot.
      if (shelf === initial.current && original.current !== null) return
      const serialized = JSON.stringify(shelf)
      localStorage.setItem(storageKey, serialized)
      original.current = serialized
      warn(false)
    } catch {
      warn(true)
    }
  }, [shelf])
  useEffect(() => {
    if (error) {
      const id = setTimeout(() => fail(''), 4800)
      return () => clearTimeout(id)
    }
  }, [error])
  function storageCurrent() {
    try {
      if (original.current !== undefined && localStorage.getItem(storageKey) === original.current) return true
    } catch {
      /* unavailable */
    }
    warn(true)
    return false
  }
  const close = () => {
    pending.current++
    ack(false)
    askDelete(false)
    openJournal(undefined)
    openLead(false)
    highlight(undefined)
    setTrace(undefined)
    reveal(undefined)
    pop(undefined)
    show(undefined)
    edit(false)
    select(undefined)
  }
  function journalView(from?: string) {
    close()
    openJournal({ from })
  }
  function traceView(from?: string) {
    close()
    setTrace({ from })
  }
  function focus(id: string, v?: number) {
    close()
    reveal(v)
    select(id)
    show(id)
  }
  function switchBoard(next: Board) {
    close()
    choose('')
    history([])
    setGoal('')
    set({ zh, boards: [next, ...boards.filter((b) => b.key !== next.key)] })
  }
  function update(board: Board, remember = false) {
    pending.current++
    ack(false)
    if (remember) history([...past.slice(-19), p])
    set({ zh, boards: [board, ...rest] })
  }
  function change(card: Card) {
    try {
      update(revise(p, card), true)
      edit(false)
    } catch {
      fail(
        t(
          '请检查字段和连线，保留从简报到交付的完整路径，避免循环。',
          'Check fields and links. Keep a connected, acyclic path to delivery.',
        ),
      )
    }
  }
  const states = statuses(p)
  const cards = p.plan.cards
  const n = cards.find((c) => c.id === panel)
  const notes = activeRecords(p)
  const assignedNotes = n ? assigned(p, n.id) : []
  const evidenceBlocked = assignedNotes.some((item) => recordNeedsReview(p, item))
  const needsReview = notes.filter((item) => recordNeedsReview(p, item))
  const live = impact(
    p.plan,
    Object.fromEntries(cards.map((c) => [c.id, current(p, c.id) ? states[c.id] : 'ready'])),
    undefined,
    changedInputs(p),
  )
  const path = trace?.from ? impact(p.plan, states, trace.from) : trace ? live : undefined
  const done = cards.filter((c) => states[c.id] === 'approved').length
  const complete = done === cards.length
  const candidate = report.items.find(
    (i) =>
      i.state !== 'approved' &&
      !i.waiting.length &&
      (!path || path.roots.includes(i.id) || path.affected.includes(i.id)),
  )
  const next = cards.find((c) => c.id === candidate?.id)
  const alertTarget = next && needsReview.some((x) => x.targets.includes(next.id))
  const ready = !evidenceBlocked && n?.depends.every((id) => states[id] === 'approved')
  const preview = n && ready ? briefFor(p, n.id) : ''
  const text = n ? (p.drafts[n.id] ?? current(p, n.id)?.text ?? (n.kind === 'brief' ? p.plan.goal : '')) : ''
  const back = n && p.sessions[n.id]
  const earlier = n && earlierExcerpts(p, n.id, text)
  const staleChat = n && back && chatOutdated(p, n.id)
  async function compose() {
    if (!n || !ready || busy || !storageCurrent()) return
    working(true)
    try {
      if (!bridge) {
        await navigator.clipboard.writeText(preview)
        fail(t('已复制任务和已确认的输入', 'Brief copied'))
        return
      }
      const ticket = ++pending.current
      await bridge.compose(
        preview,
        (sid) =>
          set((s) => ({
            ...s,
            boards: s.boards.map((b) => (b.key === p.key ? bindChat(b, n.id, sid) : b)),
          })),
        space,
        () => pending.current === ticket && storageCurrent(),
      )
    } catch {
      fail(
        t('未能打开草稿，请展开任务预览并手动复制。', 'Could not prepare draft. Copy the preview manually.'),
      )
    } finally {
      working(false)
    }
  }
  useEffect(() => {
    if (version)
      shell.current?.querySelector('[data-version="' + version + '"]')?.scrollIntoView({ block: 'center' })
  }, [version, panel])
  const deliver = () => storageCurrent() && download('delivery.md', publish(p))
  return (
    <section
      ref={shell}
      className="rc-shell"
      lang={zh ? 'zh-CN' : 'en'}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <style>{css}</style>
      <header className="rc-top">
        <div className="rc-logo">
          <Waypoints size={23} />
          <strong>
            REX <span>Project Canvas</span>
          </strong>
        </div>
        <label className="rc-picker">
          <select
            value={p.key}
            aria-label={t('项目', 'Projects')}
            onChange={(e) => switchBoard(boards.find((b) => b.key === e.target.value)!)}
          >
            {boards.map((b) => (
              <option key={b.key} value={b.key}>
                {b.plan.title}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <button
          data-ui="lead"
          className="rc-records-button"
          aria-pressed={lead}
          aria-label={t('总 Agent', 'Project lead')}
          title={t('总 Agent', 'Project lead')}
          onClick={() => {
            close()
            openLead(!lead)
          }}
        >
          <Orbit size={17} />
          <span>{t('总 Agent', 'Project lead')}</span>
          {conflicts > 0 && <i>{conflicts}</i>}
        </button>
        <button
          data-ui="records"
          className="rc-records-button"
          aria-label={t('记忆与决策', 'Project journal')}
          aria-pressed={!!journal}
          title={t('记忆与决策', 'Project journal')}
          onClick={() => (journal ? close() : journalView())}
        >
          <BookOpen size={16} />
          <span>{t('记忆与决策', 'Journal')}</span>
          {needsReview.length > 0 && <i>{needsReview.length}</i>}
        </button>
        <button
          data-ui="new"
          className="rc-primary"
          onClick={() => {
            close()
            pop('new')
          }}
        >
          <Plus size={16} />
          {t('新项目', 'New project')}
        </button>
        <button
          aria-label={t('更多', 'More')}
          data-ui="more"
          onClick={() => {
            askDelete(false)
            pop(popover === 'menu' ? undefined : 'menu')
          }}
        >
          <MoreHorizontal size={18} />
        </button>
      </header>
      <input
        hidden
        type="file"
        ref={upload}
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            if (f.size > 500000) throw Error()
            switchBoard(start(validatePlan(JSON.parse(await f.text()))))
          } catch {
            fail(t('无法读取模板，请选择有效的画布 JSON。', 'Choose a valid canvas JSON template.'))
          }
        }}
      />
      <div className="rc-stage">
        <Canvas
          key={p.key}
          plan={p.plan}
          zh={zh}
          selected={selected}
          panelOpen={!!n}
          overviewOpen={lead}
          positions={p.positions}
          statuses={states}
          impact={previewCard ? impact(p.plan, states, previewCard) : path}
          onPositions={(positions) => update({ ...p, positions }, true)}
          onSelect={(id) => {
            if (!id || id !== panel) close()
            select(id)
          }}
          onOpen={(id) => focus(id)}
          onLinks={(id, depends) => change({ ...cards.find((c) => c.id === id)!, depends })}
        />
        <div className="rc-floating">
          <button
            data-ui="undo"
            title={t('撤销布局或配置', 'Undo layout or settings')}
            disabled={!past.length}
            onClick={() => {
              const last = past.at(-1)!
              try {
                update(loadBoard({ ...p, plan: last.plan, positions: last.positions }))
              } catch {
                fail(
                  t(
                    '记录仍在使用这条依赖，请先调整接收节点。',
                    'An entry needs this link. Update its recipients first.',
                  ),
                )
                return
              }
              history(past.slice(0, -1))
              edit(false)
            }}
          >
            <Undo2 size={16} />
          </button>
          <button onClick={() => focus(cards.find((c) => c.kind === 'brief')!.id)} title={p.plan.goal}>
            {t('项目简报', 'Project brief')}
          </button>
          {!!live.roots.length && !trace && (
            <button data-ui="impact" className="rc-live" onClick={() => traceView()}>
              <Route size={15} />
              {t('变更影响', 'Changes')}
            </button>
          )}
        </div>
        {lead && (
          <Lead
            key={p.key}
            p={p}
            report={report}
            zh={zh}
            bridge={bridge}
            space={space}
            choose={choose}
            focus={focus}
            save={update}
            close={close}
            highlight={highlight}
            storageCurrent={storageCurrent}
            journal={(notes) => {
              close()
              openJournal({ notes })
            }}
          />
        )}
        {journal && (
          <Records
            key={p.key}
            board={p}
            t={t}
            close={close}
            save={(b) => update(b)}
            focus={focus}
            from={journal.from}
            featured={journal.notes}
          />
        )}
        {path && (
          <div className="rc-next rc-trace">
            <Route size={16} />
            <b>{trace?.from ? t('影响预览', 'Preview') : t('变更影响', 'Changes')}</b>
            <span>
              {path.affected.length}
              {t(' 个下游', ' downstream')}
            </span>
            {next && !trace?.from && (
              <button data-ui="trace-next" onClick={() => (alertTarget ? journalView() : focus(next.id))}>
                {t('处理', 'Review')}
                <ArrowRight size={15} />
              </button>
            )}
            <button data-ui="exit-impact" onClick={close} aria-label={t('退出影响视图', 'Exit impact view')}>
              <X size={16} />
            </button>
          </div>
        )}
        {!n && !journal && !lead && !trace && (
          <button
            data-ui="next"
            className="rc-next"
            onClick={() => (complete ? deliver() : alertTarget ? journalView() : next && focus(next.id))}
          >
            <span className="rc-dots">
              {cards.map((c) => (
                <i key={c.id} data-state={states[c.id]} />
              ))}
            </span>
            <span>
              {done} / {cards.length}
            </span>
            <b>
              {complete
                ? t('导出 Markdown', 'Export Markdown')
                : alertTarget
                  ? t('复核决策依据', 'Review evidence')
                  : t('下一步 · ', 'Next · ') + next?.title}
            </b>
            {complete ? <Download size={16} /> : <ArrowRight size={16} />}
          </button>
        )}
        {n && (
          <aside className="rc-panel" key={p.key + n.id}>
            <div className="rc-title">
              <h2>{n.title}</h2>
              <button data-ui="settings" onClick={() => edit(!editing)}>
                {editing ? t('返回', 'Back') : t('设置', 'Settings')}
              </button>
              <button data-ui="close" aria-label={t('关闭', 'Close')} onClick={close}>
                <X size={18} />
              </button>
            </div>
            {editing ? (
              config(n, p, t, change)
            ) : (
              <>
                <p>{n.task}</p>
                {n.depends.map((k) => (
                  <button className="rc-ref" key={k} onClick={() => focus(k)}>
                    {states[k] === 'approved' ? <Check size={15} /> : <ArrowRight size={15} />}
                    {cards.find((c) => c.id === k)!.title} ·{' '}
                    {states[k] === 'approved' ? 'v' + count(p, k) : t('待复核', 'Review required')}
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
                      '任务、上游版本或项目记录有变化，请复核原成果。',
                      'Task, inputs or project notes changed. Review this result.',
                    )}
                  </p>
                )}
                {ready ? (
                  <>
                    <details>
                      <summary>{t('任务预览', 'Preview brief')}</summary>
                      <pre>{preview}</pre>
                    </details>
                    {bridge &&
                      (!spaces.length ? (
                        <small>
                          {t('请先在 DSH 中创建或选择工作区。', 'Create or choose a DSH workspace first.')}
                        </small>
                      ) : (
                        <label className="rc-space">
                          {t('DSH 工作区', 'DSH workspace')}{' '}
                          <select value={space} onChange={(e) => choose(e.target.value)}>
                            {!space && <option value="">{t('选择工作区', 'Choose workspace')}</option>}
                            {spaces.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.title}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    <div className="rc-actions">
                      <button
                        data-ui="compose"
                        disabled={busy || (!!bridge && !space) || (!text.trim() && n.kind === 'brief')}
                        onClick={compose}
                      >
                        <MessageSquare size={15} />
                        {bridge ? t('新建 DSH 草稿', 'Draft in DSH') : t('复制任务', 'Copy brief')}
                      </button>
                      {back && bridge && (
                        <button
                          data-ui="return"
                          onClick={() =>
                            bridge.open(back).catch(() => fail(t('会话不可用', 'Session unavailable')))
                          }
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
                      {back && bridge && !staleChat && (
                        <Collect
                          key={p.key + n.id}
                          session={back}
                          bridge={bridge}
                          zh={zh}
                          remaining={12000 - text.length - (text ? 2 : 0)}
                          onApply={(origin) => {
                            try {
                              update(appendExcerpt(p, n.id, origin))
                            } catch {
                              fail(
                                t(
                                  '请检查是否已选过这段内容，或重新打开对话。',
                                  'Check for duplicate passages or reopen this chat.',
                                ),
                              )
                            }
                          }}
                        />
                      )}
                    </div>
                  </>
                ) : evidenceBlocked ? (
                  <button className="rc-warn" data-ui="review-evidence" onClick={() => journalView()}>
                    {t('决策依据已变化，前往复核', 'Review changed evidence')}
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
                <label className="rc-writing">
                  {n.kind === 'brief'
                    ? t('目标与约定', 'Scope and decisions')
                    : t('成果与决策依据', 'Result and rationale')}
                  <textarea
                    key={count(p, n.id)}
                    data-ui="copy"
                    rows={6}
                    maxLength={12000}
                    value={text}
                    placeholder={t('在此填写或粘贴对话成果…', 'Write or paste the result here…')}
                    onChange={(e) => update(saveDraft(p, n.id, e.currentTarget.value))}
                  />
                </label>
                <div className="rc-actions rc-minor">
                  {states[n.id] === 'approved' && (
                    <button data-ui="decide-from" onClick={() => journalView(n.id)}>
                      {t('据此决策', 'Record decision')}
                    </button>
                  )}
                  {n.kind !== 'result' && (
                    <button data-ui="preview-impact" onClick={() => traceView(n.id)}>
                      <Route size={14} />
                      {t('预览影响', 'Preview impact')}
                    </button>
                  )}
                </div>
                {count(p, n.id) > 0 && (
                  <details open={!!version || undefined}>
                    <summary data-ui="versions">
                      {t('已确认版本', 'Approved versions')} · {count(p, n.id)}
                    </summary>
                    {p.log[n.id]
                      .map((v, i) => (
                        <div key={i} data-version={i + 1} className={version === i + 1 ? 'rc-highlight' : ''}>
                          <b>
                            v{i + 1} · {v.spec.title}
                          </b>
                          <pre>{v.text}</pre>
                          {v.origins?.map((origin, j) => (
                            <Source key={j} origin={origin} bridge={bridge} zh={zh} />
                          ))}
                          {!!v.refs?.length && (
                            <details>
                              <summary>
                                {t('当时的记录', 'Notes at approval')} · {v.refs.length}
                              </summary>
                              {v.refs.map((id) => (
                                <RecordLine key={id} t={t} note={p.records.find((x) => x.id === id)!} />
                              ))}
                            </details>
                          )}
                          <small>
                            {v.spec.depends
                              .map((d, j) => p.log[d][v.inputs[j] - 1].spec.title + ' v' + v.inputs[j])
                              .join(' · ')}
                          </small>
                        </div>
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
                <button
                  className="rc-primary"
                  data-ui="approve"
                  disabled={!ready || states[n.id] === 'approved' || !text.trim() || (!!earlier && !reviewed)}
                  onClick={() => {
                    update(mark(p, n.id, text, reviewed))
                    close()
                  }}
                >
                  <Check size={16} />
                  {states[n.id] === 'approved' ? t('已确认', 'Approved') : t('确认这版', 'Approve version')}
                </button>
              </>
            )}
          </aside>
        )}
      </div>
      {popover && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={popover === 'new' ? t('新项目', 'New project') : t('更多', 'More')}
          onKeyDown={(e) => {
            if (e.key !== 'Tab') return
            const elements = e.currentTarget.querySelectorAll<HTMLElement>('textarea,button:enabled')
            const first = elements[0],
              last = elements[elements.length - 1]
            if (e.shiftKey && e.target === first) {
              e.preventDefault()
              last.focus()
            }
            if (!e.shiftKey && e.target === last) {
              e.preventDefault()
              first.focus()
            }
          }}
          className={'rc-overlay ' + (popover === 'menu' ? 'rc-clear' : '')}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) pop(undefined)
          }}
        >
          {popover === 'menu' ? (
            <nav>
              <button
                onClick={() => {
                  pop(undefined)
                  upload.current?.click()
                }}
              >
                <Upload size={16} />
                {t('导入模板', 'Import template')}
              </button>
              <button
                data-ui="template"
                onClick={() => {
                  if (storageCurrent()) download('canvas.json', JSON.stringify(p.plan, null, 2))
                  pop(undefined)
                }}
              >
                <FileJson size={16} />
                {t('导出模板（含目标与任务）', 'Export template with goal and tasks')}
              </button>
              <button
                disabled={!complete}
                onClick={() => {
                  deliver()
                  pop(undefined)
                }}
              >
                <Download size={16} />
                {t('导出 Markdown', 'Export Markdown')}
              </button>
              <button
                onClick={() => {
                  set({ ...shelf, zh: !zh })
                  pop(undefined)
                }}
              >
                <Globe2 size={16} />
                {zh ? 'English' : '简体中文'}
              </button>
              {deleting ? (
                <div className="rc-remove">
                  <p>
                    {t(
                      '删除本地项目及所有版本？DSH 会话会保留。',
                      'Delete this board and its versions? DSH chats will remain.',
                    )}
                  </p>
                  <button autoFocus onClick={() => askDelete(false)}>
                    {t('取消', 'Cancel')}
                  </button>
                  <button
                    data-ui="delete"
                    onClick={() => {
                      close()
                      history([])
                      choose('')
                      set({ zh, boards: rest.length ? rest : [start(planGoal(examples[0][zh ? 0 : 1]))] })
                    }}
                  >
                    {t('确认删除', 'Confirm deletion')}
                  </button>
                </div>
              ) : (
                <button data-ui="forget" onClick={() => askDelete(true)}>
                  {t('删除本地项目…', 'Delete local board…')}
                </button>
              )}
            </nav>
          ) : (
            <form
              className="rc-new"
              onSubmit={(e) => {
                e.preventDefault()
                try {
                  if (goal.trim()) switchBoard(start(planGoal(goal)))
                } catch {
                  fail(t('请检查目标文字，再试一次。', 'Check the goal text and try again.'))
                }
              }}
            >
              <div className="rc-title">
                <h2>{t('你想完成什么？', 'What do you want to deliver?')}</h2>
                <button type="button" aria-label={t('关闭', 'Close')} onClick={close}>
                  <X size={18} />
                </button>
              </div>
              <textarea
                autoFocus
                rows={4}
                maxLength={2000}
                data-ui="goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder={examples[0][zh ? 0 : 1]}
              />
              <div className="rc-actions">
                {examples.map((pair, i) => (
                  <button type="button" key={i} onClick={() => setGoal(pair[zh ? 0 : 1])}>
                    {(zh ? ['活动策划', '供应商比选', '产品立项'] : ['Event', 'Sourcing', 'Product'])[i]}
                  </button>
                ))}
              </div>
              <div className="rc-title">
                <small>{t('本地规则拆解 · 所有节点可编辑', 'Local rules · Editable cards')}</small>
                <button data-ui="generate" className="rc-primary" disabled={!goal.trim()}>
                  {t('生成画布', 'Create canvas')}
                  <ArrowRight size={16} />
                </button>
              </div>
            </form>
          )}
        </div>
      )}
      {(memory || error) && (
        <div className="rc-toast" role="status">
          {error ||
            t(
              '存储不可用或已被其他窗口修改，本页更改尚未保存。',
              'Storage unavailable or changed elsewhere. Edits are unsaved.',
            )}
        </div>
      )}
    </section>
  )
}
