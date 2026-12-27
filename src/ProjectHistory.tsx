import React, { useState } from 'react'
import { ArrowUpRight, Download, Paperclip } from 'lucide-react'
import type { Bridge } from './App.tsx'
import { Source } from './Excerpts.tsx'
import { ClipList } from './SourceCapture.tsx'
import { count, current, statuses, textFor, type Board } from './flow.ts'
import { consumers, receipts } from './handoffs.ts'
import { sources } from './history.ts'

export type RecordView = 'info' | 'results' | 'notes'
type Base = {
  p: Board
  t: (zh: string, en: string) => string
  focus: (id: string, version?: number) => void
}
type Version = Base & { id: string; version: number }

// The historical input order belongs to the saved spec, not today's graph.
export function VersionLinks({ p, t, focus, id, version }: Version) {
  const entry = p.log[id][version - 1]
  const received = entry.spec.depends.flatMap((from) => {
    const log = receipts(p, from, id).find((r) => r.version === version)
    return log ? [{ target: from, version: log.input, included: log.included }] : []
  })
  const used = consumers(p, id, version)
  if (!received.length && !used.length) return null
  return (
    <div className="rc-paths">
      {[received, used].map((links, i) =>
        links.map(({ target, version: v, included }) => (
          <button
            key={i + ':' + target + ':' + v}
            data-ui={i ? 'receipt-to' : 'receipt-from'}
            disabled={!included}
            onClick={() => focus(target, v)}
          >
            <small>
              {!included ? t('仅依赖', 'Dependency only') : i ? t('用于', 'Used by') : t('采用', 'Input')}
            </small>
            <span>
              {p.log[target][v - 1].spec.title} v{v}
            </span>
            {included && <ArrowUpRight size={13} />}
          </button>
        )),
      )}
    </div>
  )
}

export function Information({
  p,
  t,
  focus,
  capture,
  bridge,
  zh,
}: Base & { zh: boolean; capture: () => void; bridge?: Bridge }) {
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!
  const v = count(p, brief.id)
  const items = sources(p)
  const [filterCard, setFilterCard] = useState('')
  const filtered = filterCard
    ? items.filter((item) => item.citedBy.some((c) => c.card === filterCard))
    : items
  const filterCards = p.plan.cards.filter((c) =>
    items.some((item) => item.citedBy.some((cite) => cite.card === c.id)),
  )
  return (
    <section className="rc-history" data-ui="project-info">
      <button className="rc-scope" onClick={() => focus(brief.id, v || undefined)}>
        <small>
          {v ? t('已确认简报', 'Approved brief') + ' · v' + v : t('初始目标', 'Initial goal')}{' '}
          <ArrowUpRight size={14} />
        </small>
        <span>{current(p, brief.id)?.text ?? p.plan.goal}</span>
      </button>
      <div className="rc-actions">
        <button data-ui="capture" onClick={capture}>
          <Paperclip size={14} />
          {t('摘录资料', 'Capture source')}
        </button>
      </div>
      {(items.length > 4 || filterCard) && filterCards.length > 1 && (
        <div className="rc-filter-row" role="group" aria-label={t('按节点筛选', 'Filter by card')}>
          <button type="button" aria-pressed={!filterCard} onClick={() => setFilterCard('')}>
            {t('全部', 'All')}
          </button>
          {filterCards.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-pressed={filterCard === c.id}
              onClick={() => setFilterCard(filterCard === c.id ? '' : c.id)}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}
      {filtered.map(({ key, source, citedBy }) => {
        const excerpt =
          'clip' in source ? source.clip.text : source.origin.segments.map((s) => s.text).join(' ')
        return (
          <article key={key} className="rc-entry" data-ui="source-item">
            <p className="rc-snippet">{excerpt}</p>
            {'clip' in source ? (
              <ClipList clips={[source.clip]} t={t} />
            ) : (
              <Source origin={source.origin} bridge={bridge} zh={zh} />
            )}
            <div className="rc-paths">
              {citedBy.map(({ card, version }) => (
                <button
                  key={card + ':' + version}
                  data-ui="source-result"
                  onClick={() => focus(card, version)}
                >
                  <small>{version ? t('收录于', 'In') : t('待核', 'Draft')}</small>
                  <span>
                    {version
                      ? p.log[card][version - 1].spec.title + ' v' + version
                      : p.plan.cards.find((c) => c.id === card)!.title}
                  </span>
                  <ArrowUpRight size={13} />
                </button>
              ))}
            </div>
          </article>
        )
      })}
    </section>
  )
}

export function Results({
  p,
  t,
  focus,
  deliver,
  deliverDeliverable,
}: Base & { deliver?: () => void; deliverDeliverable?: () => void }) {
  const state = statuses(p)
  const label = {
    approved: t('已确认', 'Approved'),
    ready: t('待开始', 'Ready'),
    blocked: t('等待上游', 'Waiting'),
    stale: t('待复核', 'Review'),
    draft: t('草稿', 'Draft'),
  }
  const rows = p.plan.cards.filter(({ id }) => count(p, id) || p.drafts[id]?.trim()).reverse()
  return (
    <section className="rc-history" data-ui="project-results">
      {deliver && (
        <div className="rc-actions">
          {deliverDeliverable && (
            <button data-ui="export-deliverable" className="rc-accent-btn" onClick={deliverDeliverable}>
              <Download size={14} />
              {t('仅导出交付稿', 'Deliverable only')}
            </button>
          )}
          <button data-ui="export-results" onClick={deliver}>
            <Download size={14} />
            {t('导出完整归档', 'Export full Markdown')}
          </button>
        </div>
      )}
      {!rows.length && <small>{t('还没有草稿或已确认成果。', 'No drafts or approved results yet.')}</small>}
      {rows.map(({ id, title }) => {
        const v = count(p, id)
        const draft = Object.hasOwn(p.drafts, id)
        return (
          <article key={id} className="rc-entry">
            <button
              className="rc-result-title"
              data-ui={'result-' + id}
              onClick={() => focus(id, state[id] === 'approved' ? v : undefined)}
            >
              <b>{title}</b>
              <small>
                {draft && state[id] !== 'draft' ? label.draft + ' · ' : ''}
                {label[state[id]]}
                {v && !draft ? ' · v' + v : ''}
              </small>
              <ArrowUpRight size={14} />
            </button>
            <p className="rc-snippet">{textFor(p, id)}</p>
            {!!v && (
              <details>
                <summary data-ui="record-versions">
                  {t('已确认版本', 'Approved versions')} · {v}
                </summary>
                {p.log[id]
                  .map((row, i) => (
                    <section key={i} className="rc-result-row">
                      <button data-ui="record-version" onClick={() => focus(id, i + 1)}>
                        <b>
                          v{i + 1} · {row.spec.title}
                        </b>
                        <ArrowUpRight size={14} />
                      </button>
                      <VersionLinks p={p} id={id} version={i + 1} t={t} focus={focus} />
                    </section>
                  ))
                  .reverse()}
              </details>
            )}
          </article>
        )
      })}
    </section>
  )
}
