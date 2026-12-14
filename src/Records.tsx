import React, { useState } from 'react'
import { ArrowUpRight, Check, Plus, X } from 'lucide-react'
import {
  activeRecords,
  count,
  downstream,
  record,
  recordNeedsReview,
  retire,
  statuses,
  type Board,
  type Note,
  type Entry,
} from './flow.ts'
type T = (zh: string, en: string) => string
type Props = {
  board: Board
  t: T
  close: () => void
  save: (next: Board) => void
  focus: (id: string, version?: number) => void
  from?: string
  featured?: string[]
}
type Edit = { kind: Entry['kind']; previous?: Note; from?: string }

export function RecordLine({ note, t }: { note: Note; t: T }) {
  return (
    <div className="rc-record-line">
      <small>
        {note.goalQuote
          ? t('记忆 · 目标摘录', 'Memory · Goal excerpt')
          : note.kind === 'memory'
            ? t('记忆', 'Memory')
            : t('决策', 'Decision')}{' '}
        · {note.at.slice(0, 10)}
      </small>
      <p>{note.text}</p>
      {note.why && <p className="rc-why">{note.why}</p>}
    </div>
  )
}
export function Records({ board: p, t, close, save, focus, from, featured }: Props) {
  const [edit, setEdit] = useState<Edit | undefined>(() => (from ? { kind: 'decision', from } : undefined))
  const [archive, showArchive] = useState(false)
  const [removing, ask] = useState<string>()
  const all = activeRecords(p).reverse()
  if (featured) all.sort((a, b) => Number(featured.includes(b.id)) - Number(featured.includes(a.id)))
  const shown = archive ? p.records.filter((x) => !all.includes(x) && !x.retired).reverse() : all
  const get = (id: string) => p.plan.cards.find((n) => n.id === id)!
  const stop = () => {
    setEdit(undefined)
    ask(undefined)
  }
  return (
    <aside className="rc-panel rc-records" aria-label={t('项目记忆与决策', 'Project journal')}>
      <div className="rc-title">
        <h2>
          {edit
            ? edit.previous
              ? t('修订记录', 'Revise entry')
              : edit.kind === 'decision'
                ? t('记录决策', 'Record a decision')
                : t('添加记忆', 'Add memory')
            : t('记忆与决策', 'Project journal')}
        </h2>
        <button data-ui="close-records" onClick={close} aria-label={t('关闭', 'Close')}>
          <X size={18} />
        </button>
      </div>
      {edit ? (
        <Editor
          t={t}
          board={p}
          edit={edit}
          stop={stop}
          save={(next) => {
            save(next)
            stop()
            showArchive(false)
          }}
        />
      ) : (
        <>
          <div className="rc-actions">
            <button data-ui="new-memory" onClick={() => setEdit({ kind: 'memory' })}>
              <Plus size={14} />
              {t('记忆', 'Memory')}
            </button>
            <button data-ui="new-decision" onClick={() => setEdit({ kind: 'decision' })}>
              <Plus size={14} />
              {t('决策', 'Decision')}
            </button>
            {p.records.length > all.length && (
              <button
                aria-pressed={archive}
                onClick={() => {
                  ask(undefined)
                  showArchive(!archive)
                }}
              >
                {archive ? t('返回当前', 'Current') : t('历史记录', 'History')}
              </button>
            )}
          </div>
          {!shown.length && (
            <div className="rc-criteria">
              <strong>{t('哪些约定值得保留？', 'What should the team remember?')}</strong>
              <p>
                {t(
                  '记忆保存事实和约束。决策记录选择与理由。默认仅本项目可见，选择接收节点后才会写入任务。',
                  'Save constraints as memories and choices with their rationale as decisions. Only selected cards receive them.',
                )}
              </p>
            </div>
          )}
          {shown.map((note) => {
            const ref = note.source
            const obsolete = recordNeedsReview(p, note)
            return (
              <article
                key={note.id}
                className={featured?.includes(note.id) ? 'rc-entry rc-highlight' : 'rc-entry'}
              >
                <RecordLine note={note} t={t} />
                {archive && (
                  <small>
                    {p.records.some((x) => x.replaces === note.id && x.retired)
                      ? t('已停用', 'Retired')
                      : t('已被修订', 'Revised')}
                  </small>
                )}
                {ref && (
                  <button className="rc-ref" onClick={() => focus(ref.card, ref.version)}>
                    {t('依据', 'Source')} · {p.log[ref.card][ref.version - 1].spec.title} v{ref.version}
                    <ArrowUpRight size={14} />
                  </button>
                )}
                {obsolete && !archive && (
                  <p className="rc-warn">
                    {note.goalQuote
                      ? t(
                          '新简报已不含这段原文。请核对后修订或停用。',
                          'The quote is missing from the approved brief. Review, revise or retire it.',
                        )
                      : t(
                          '依据已变化。请核对新版本，修订或停用此记录。',
                          'Source changed. Review the new version, revise or retire this entry.',
                        )}
                  </p>
                )}
                <small>
                  {note.targets.length
                    ? t('接收节点 · ', 'Shared with · ') + note.targets.map((id) => get(id).title).join(' / ')
                    : t('仅本项目留存', 'Journal only')}
                </small>
                {!archive && (
                  <div className="rc-actions">
                    <button
                      data-ui="edit-note"
                      onClick={() => {
                        ask(undefined)
                        setEdit({ kind: note.kind, previous: note })
                      }}
                    >
                      {t('修订', 'Revise')}
                    </button>
                    <button
                      data-ui="retire-note"
                      onClick={() => {
                        if (removing !== note.id) return ask(note.id)
                        save(retire(p, note.id))
                        ask(undefined)
                      }}
                    >
                      {removing === note.id
                        ? t('确认停用并保留历史', 'Retire and keep history')
                        : t('停用', 'Retire')}
                    </button>
                    {removing === note.id && (
                      <button onClick={() => ask(undefined)}>{t('取消', 'Cancel')}</button>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </>
      )}
    </aside>
  )
}
function Editor({
  board: p,
  t,
  edit,
  stop,
  save,
}: Pick<Props, 'board' | 'save' | 't'> & { edit: Edit; stop: () => void }) {
  const prev = edit.previous
  const state = statuses(p)
  const brief = p.plan.cards.find((c) => c.kind === 'brief')!
  const [source, pick] = useState(
    prev?.source?.card ?? edit.from ?? (prev?.goalQuote && state[brief.id] === 'approved' ? brief.id : ''),
  )
  const [targets, assign] = useState(prev?.targets ?? [])
  const [error, fail] = useState(false)
  const cards = p.plan.cards
  const options = source || prev?.goalQuote ? downstream(p, source || brief.id) : cards.map((n) => n.id)
  const needsBrief = prev?.goalQuote && !!count(p, brief.id)
  const decision = edit.kind === 'decision'
  const version = source ? count(p, source) : 0
  const waiting = source && state[source] !== 'approved'
  const revised = prev?.source && source === prev.source.card && version !== prev.source.version
  return (
    <form
      className="rc-form"
      onChange={() => fail(false)}
      onSubmit={(e) => {
        e.preventDefault()
        if (waiting) return
        const data = new FormData(e.currentTarget)
        try {
          save(
            record(
              p,
              {
                kind: edit.kind,
                text: String(data.get('text')),
                why: String(data.get('why')),
                targets,
                ...(source ? { source: { card: source, version } } : {}),
              },
              prev?.id,
            ),
          )
        } catch {
          fail(true)
        }
      }}
    >
      <label>
        {decision ? t('决定', 'Decision') : t('事实或约束', 'Fact or constraint')}
        <textarea
          data-ui="note-text"
          name="text"
          rows={3}
          required
          autoFocus
          maxLength={1200}
          defaultValue={prev?.text}
        />
      </label>
      <label>
        {decision ? t('理由', 'Rationale') : t('补充说明（选填）', 'Context (optional)')}
        <textarea
          data-ui="note-why"
          name="why"
          rows={2}
          maxLength={1200}
          required={decision}
          defaultValue={prev?.why}
        />
      </label>
      <label>
        {t('依据', 'Evidence')}
        <select
          data-ui="evidence"
          value={source}
          onChange={(e) => {
            const id = e.target.value
            pick(id)
            if (id) assign(targets.filter((k) => downstream(p, id).includes(k)))
          }}
        >
          <option value="">
            {prev?.goalQuote
              ? needsBrief
                ? t('选择简报', 'Select a brief')
                : t('原始目标', 'Original goal')
              : t('手动记录', 'Manual entry')}
          </option>
          {cards
            .filter(
              (n) =>
                (!prev?.goalQuote || n.kind === 'brief') && (state[n.id] === 'approved' || n.id === source),
            )
            .map((n) => (
              <option key={n.id} value={n.id}>
                {n.title} · v{count(p, n.id)}
              </option>
            ))}
        </select>
      </label>
      {waiting ? (
        <p className="rc-warn">
          {prev?.goalQuote
            ? t('请先确认简报。', 'Approve the brief first.')
            : t('请先确认来源节点，或改为手动记录。', 'Approve the source first or choose manual entry.')}
        </p>
      ) : (
        source && (
          <details open={!!revised || !!prev?.goalQuote}>
            <summary>
              {revised ? t('核对更新后的依据', 'Check updated evidence') : t('查看依据', 'Read evidence')} · v
              {version}
            </summary>
            {revised && prev?.source && (
              <>
                <small>v{prev.source.version}</small>
                <pre>{p.log[source][prev.source.version - 1].text}</pre>
                <small>v{version}</small>
              </>
            )}
            <pre>{p.log[source][version - 1].text}</pre>
          </details>
        )
      )}
      <fieldset>
        <legend>{t('接收节点', 'Recipients')}</legend>
        {cards
          .filter((n) => options.includes(n.id))
          .map((n) => (
            <label key={n.id}>
              <input
                data-ui={'target-' + n.id}
                type="checkbox"
                checked={targets.includes(n.id)}
                onChange={(e) =>
                  assign(e.target.checked ? [...targets, n.id] : targets.filter((id) => id !== n.id))
                }
              />
              {n.title}
            </label>
          ))}
        <small>
          {source
            ? t('有来源的记录只能发给它的下游。', 'Only downstream cards may receive sourced entries.')
            : t('不勾选则只留在项目记录中。', 'Leave unchecked to keep this in the journal.')}
        </small>
      </fieldset>
      {targets.length > 0 && (
        <small>
          {t(
            '保存会更新所选节点的任务预览，已确认的相关成果需复核。',
            'Saving updates selected briefs and flags affected approvals for review.',
          )}
        </small>
      )}
      {error && (
        <p role="alert">
          {prev?.goalQuote
            ? t(
                '请从当前依据逐字摘录，保留完整数字。无需沿用时可停用这条记忆。',
                'Quote the current source exactly with complete numbers, or retire this memory.',
              )
            : t('请检查内容、依据及接收节点。', 'Check content, evidence and recipients.')}
        </p>
      )}
      <div className="rc-actions">
        <button className="rc-primary" data-ui="save-note" disabled={!!waiting || (!!needsBrief && !source)}>
          <Check size={15} />
          {t('保存记录', 'Save entry')}
        </button>
        <button type="button" onClick={stop}>
          {t('取消', 'Cancel')}
        </button>
      </div>
    </form>
  )
}
