import React, { useMemo } from 'react'
import { ArrowRight, ArrowUpRight, GitFork, MessagesSquare, Unlink, X } from 'lucide-react'
import type { Board } from './flow.ts'
import { handoffNotes, receipts, type Handoff } from './handoffs.ts'
import type { Card } from './planner.ts'
import css from './handoff.css'

type Actions = {
  t: (zh: string, en: string) => string
  open: (id: string, version?: number) => void
  close: () => void
}
type View = 'info' | 'results' | 'notes'

export function Parallel({ cards, open, t }: Omit<Actions, 'close'> & { cards: Card[] }) {
  return (
    <div className="rc-branches" role="group" aria-label={t('可并行的任务', 'Parallel tasks')}>
      {cards.map((card, index) => (
        <button key={card.id} data-ui="parallel-option" autoFocus={!index} onClick={() => open(card.id)}>
          <GitFork size={14} />
          <b>{card.title}</b>
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  )
}

export function HandoffView({
  link,
  cards,
  board,
  states,
  journal,
  briefLead,
  onUnlink,
  view,
  setView,
  open,
  close,
  t,
  hasOrigin,
}: Actions & {
  link: Handoff
  cards: Card[]
  board: Board
  states: Record<string, 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'>
  journal: (notes: string[]) => void
  briefLead: (source: string, target: string) => void
  onUnlink?: () => void
  view: View
  setView: (view: View) => void
  hasOrigin: (v: number) => boolean
}) {
  const { source, target, version, previous, kind, included, previousIncluded, text, previousText } = link
  const from = cards.find((c) => c.id === source)!
  const to = cards.find((c) => c.id === target)!
  const notes = useMemo(() => handoffNotes(board, link, states), [board, link, states])
  const last = board.log[target]?.at(-1)
  const unknown = !!last && last.refs === undefined
  const history = included && view === 'results' ? receipts(board, source, target).reverse() : []
  const permissionChange = previousIncluded !== undefined && included !== previousIncluded
  const status = {
    waiting: t('等待上游确认', 'Awaiting approval'),
    ready: t('可交接', 'Ready to hand off'),
    used: t('上次确认已采用', 'Used at last approval'),
    changed: permissionChange ? t('范围已变更', 'Access changed') : t('版本已更新', 'Version changed'),
  }[kind]
  const label = included ? status : t('仅依赖 · 不传正文', 'Dependency only · No text shared')
  const showPrevious =
    previousIncluded &&
    previous !== undefined &&
    previousText !== undefined &&
    (kind === 'waiting' || previous !== version)
  const leadTitle = t('带给总 Agent', 'Brief lead')
  const lead = (
    <button
      data-ui="handoff-lead"
      aria-label={leadTitle}
      title={leadTitle}
      onClick={() => briefLead(source, target)}
    >
      <MessagesSquare size={15} />
      <span>{leadTitle}</span>
    </button>
  )
  function versionLabel(v: number, caption: string) {
    const chat = hasOrigin(v)
    const clip = !!board.log[source]?.[v - 1]?.clips?.length
    return (
      <small>
        {caption} · v{v}
        {chat && (
          <button data-ui="handoff-origin" onClick={() => open(source, v)}>
            {t('对话来源', 'Chat source')}
            <ArrowUpRight size={12} />
          </button>
        )}
        {clip && (
          <button data-ui="handoff-clip" onClick={() => open(source, v)}>
            {t('摘录来源', 'Excerpt')}
            <ArrowUpRight size={12} />
          </button>
        )}
        {!chat && !clip && (
          <button data-ui="handoff-approved" onClick={() => open(source, v)}>
            {t('查看', 'Open')}
            <ArrowUpRight size={12} />
          </button>
        )}
      </small>
    )
  }
  return (
    <section
      className="rc-handoff"
      role="region"
      data-ui="handoff"
      data-kind={kind}
      aria-label={t('成果交接', 'Handoff')}
    >
      <style>{css}</style>
      <div className="rc-route">
        <button data-ui="handoff-source" title={from.title} onClick={() => open(source)}>
          <b>{from.title}</b>
          <ArrowUpRight size={14} />
        </button>
        <ArrowRight size={16} />
        <button data-ui="handoff-target" title={to.title} onClick={() => open(target)}>
          <b>{to.title}</b>
          <ArrowUpRight size={14} />
        </button>
        {onUnlink && (
          <button
            data-ui="handoff-unlink"
            className="rc-handoff-unlink"
            title={t('断开这条依赖（可撤销）', 'Remove this dependency (undoable)')}
            aria-label={t('断开依赖', 'Remove dependency')}
            onClick={onUnlink}
          >
            <Unlink size={14} />
          </button>
        )}
        <button data-ui="handoff-close" autoFocus onClick={close} aria-label={t('关闭交接', 'Close handoff')}>
          <X size={16} />
        </button>
      </div>
      <div className="rc-transfer-info">
        <strong>{label}</strong>
        {included && <span title={from.deliverable}>{from.deliverable}</span>}
        {!included && <span>{kind === 'used' ? t('已满足', 'Satisfied') : status}</span>}
        {!included && lead}
      </div>
      {included && (
        <>
          <div className="rc-handoff-switch" role="group" aria-label={t('交接视图', 'Handoff views')}>
            <button data-ui="handoff-info" aria-pressed={view === 'info'} onClick={() => setView('info')}>
              {t('信息', 'Info')}
            </button>
            <button
              data-ui="handoff-results"
              aria-pressed={view === 'results'}
              onClick={() => setView('results')}
            >
              {t('成果', 'Results')}
            </button>
            <button data-ui="handoff-notes" aria-pressed={view === 'notes'} onClick={() => setView('notes')}>
              {t('记忆', 'Memory')}
              {notes.some((n) => n.paused) && <i role="img" aria-label={t('待复核', 'Review needed')} />}
            </button>
            {lead}
          </div>
          <div key={view} className="rc-handoff-body">
            {view === 'info' && (
              <div className="rc-transfer-copies">
                {showPrevious && (
                  <div>
                    {versionLabel(previous, t('上次采用', 'Last used'))}
                    <p tabIndex={0} data-ui="handoff-previous">
                      {previousText}
                    </p>
                  </div>
                )}
                {text !== undefined ? (
                  <div>
                    {versionLabel(
                      version,
                      kind === 'used' ? t('已采用', 'Used') : t('当前可用', 'Available'),
                    )}
                    <p tabIndex={0} data-ui="handoff-current">
                      {text}
                    </p>
                  </div>
                ) : (
                  !showPrevious && (
                    <button className="rc-handoff-empty" onClick={() => open(source)}>
                      {t('查看上游', 'View upstream')} <ArrowUpRight size={14} />
                    </button>
                  )
                )}
              </div>
            )}
            {view === 'results' &&
              (history.length ? (
                history.map((row) => (
                  <button
                    key={row.version}
                    className="rc-handoff-row"
                    data-ui="handoff-version"
                    disabled={!row.included}
                    onClick={() => open(target, row.version)}
                  >
                    <span>
                      <small>
                        {row.included ? t('采用', 'Used') : t('仅依赖', 'Dependency only')}
                        {' · '}
                        {board.log[source][row.input - 1].spec.title} v{row.input}
                      </small>
                      {board.log[target][row.version - 1].spec.title} v{row.version}
                    </span>
                    {row.included && <ArrowUpRight size={14} />}
                  </button>
                ))
              ) : (
                <button className="rc-handoff-empty" onClick={() => open(target)}>
                  {t('尚无交接记录 · 查看下游', 'No handoffs yet · View downstream')}{' '}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            {view === 'notes' &&
              (notes.length ? (
                notes.map(({ note, paused, adopted }) => (
                  <button
                    key={note.id}
                    className="rc-handoff-row"
                    data-ui="handoff-journal"
                    onClick={() => journal([note.id])}
                  >
                    <span>
                      <small>
                        {note.kind === 'decision' ? t('决策', 'Decision') : t('记忆', 'Memory')}
                        {note.source && ' · v' + note.source.version}
                        {adopted
                          ? t(' · 上次采用', ' · Last used')
                          : unknown
                            ? t(' · 历史未知', ' · History unknown')
                            : t(' · 已分配', ' · Assigned')}
                        {paused && <b>{t('待复核', 'Review needed')}</b>}
                      </small>
                      {note.text}
                    </span>
                    <ArrowUpRight size={14} />
                  </button>
                ))
              ) : (
                <button className="rc-handoff-empty" onClick={() => journal([])}>
                  {unknown
                    ? t('历史未知 · 项目记录', 'History unknown · Project records')
                    : t('未分配记忆 · 项目记录', 'No assigned memory · Project records')}
                  <ArrowUpRight size={14} />
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  )
}
