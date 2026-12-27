import React, { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import type { Bridge } from './App.tsx'
import { executionMode, problems, type Translate } from './capabilities.ts'
import { textFor, type Board } from './flow.ts'
import {
  adopt,
  beginRevision,
  canInclude,
  keep,
  pendingRevision,
  revisionIssues,
  revisionKey,
  revisionPrompt,
} from './revision.ts'

type Props = {
  p: Board
  id: string
  t: Translate
  bridge?: Bridge
  space: string
  workspace: React.ReactNode
  active: () => boolean
  save: (next: Board) => boolean
  back: () => void
  close: () => void
}

export default function Revision({ p, id, t, bridge, space, workspace, active, save, back, close }: Props) {
  const job = pendingRevision(p, id)
  const mode = executionMode(p.capabilities?.[id])
  const original = textFor(p, id)
  const trusted = canInclude(p, id)
  const [share, setShare] = useState(false)
  const [note, setNote] = useState('')
  const [paste, setPaste] = useState('')
  const [candidate, compare] = useState<{ text: string; id?: string }>()
  const [message, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const [expanded, expand] = useState(false)
  const key = revisionKey(p, id)
  const panel = useRef<HTMLElement>(null)
  const inView = useRef(false)
  useLayoutEffect(() => {
    inView.current = true
    return () => {
      inView.current = false
    }
  }, [])
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
    panel.current?.focus({ preventScroll: true })
  }, [candidate, job])
  const current = () => inView.current && active()
  const prompt = job ? '' : revisionPrompt(p, id, note, trusted || share)
  const issues = candidate
    ? revisionIssues(p, id, candidate.text, t)
    : problems(p.capabilities?.[id], original, t)
  const unavailable = t('请重新读取最新修订', 'Read the latest revision again')
  const noReply = t('还没有完整回复', 'No completed reply yet')
  async function run(action: () => Promise<void>) {
    if (busy || !current()) return
    setBusy(true)
    notify('')
    try {
      await action()
    } catch {
      if (!inView.current) return
      if (!job && !candidate) expand(true)
      notify(job ? unavailable : t('请从预览手动复制', 'Copy from the preview'))
    } finally {
      if (inView.current) setBusy(false)
    }
  }
  async function compose() {
    if (!bridge) {
      await navigator.clipboard.writeText(prompt)
      notify(t('已复制', 'Copied'))
      return
    }
    if (space) bridge.workspace = space
    await bridge.compose(
      prompt,
      (sid) => {
        if (!current() || !save(beginRevision(p, id, sid))) throw Error('Changed project')
        bridge.returnTo = { project: p.key, card: id, session: sid, workspace: space, revision: true }
      },
      space,
      current,
      mode,
    )
  }
  async function latest() {
    if (!job || !bridge) throw Error('Missing revision chat')
    return (await bridge.replies(job.session, true, mode))[0]
  }
  async function read() {
    const next = await latest()
    if (!current()) return
    if (next) compare(next)
    else notify(noReply)
  }
  async function apply() {
    if (!candidate) return
    if (candidate.id) {
      const reply = await latest()
      if (!current()) return
      if (!reply || reply.id !== candidate.id || reply.text !== candidate.text) {
        compare(undefined)
        notify(unavailable)
        return
      }
    }
    const source = job && candidate.id ? { id: candidate.id, session: job.session } : undefined
    if (current() && save(adopt(p, id, key, candidate.text, source))) back()
  }
  const leave = () => {
    if (job && !save(keep(p, id))) return
    back()
  }
  const manual = (
    <>
      <textarea
        rows={5}
        aria-label={t('修订稿', 'Revision')}
        data-ui="revision-paste"
        placeholder={t('粘贴修订稿…', 'Paste a revision…')}
        value={paste}
        onChange={(e) => setPaste(e.target.value)}
      />
      <button
        data-ui="revision-compare"
        disabled={busy || !paste.trim() || paste.length > 12000}
        onClick={() => {
          notify('')
          compare({ text: paste })
        }}
      >
        {t('比较', 'Compare')}
      </button>
      {paste.length > 12000 && <small role="alert">{t('最多 12000 字符', 'Maximum 12000 characters')}</small>}
    </>
  )
  const keepAction = (
    <button disabled={busy} data-ui="revision-keep" onClick={leave}>
      {t('保留原稿', 'Keep original')}
    </button>
  )
  return (
    <aside ref={panel} tabIndex={-1} className={'rc-panel rc-revision' + (candidate ? ' rc-comparing' : '')}>
      <div className="rc-title">
        <button
          data-ui="revision-back"
          aria-label={t('返回', 'Back')}
          onClick={() => {
            if (!candidate) return back()
            compare(undefined)
            notify('')
          }}
        >
          <ArrowLeft size={17} />
        </button>
        <h2>
          {p.plan.cards.find((c) => c.id === id)?.title} · {t('修订', 'Revise')}
        </h2>
        <button data-ui="close" aria-label={t('关闭', 'Close')} onClick={close}>
          <X size={18} />
        </button>
      </div>
      {candidate && (
        <div className="rc-pair">
          <section>
            <small>
              {t('原稿', 'Original')} · {Array.from(original.trim()).length}
            </small>
            <pre data-ui="revision-before">{original}</pre>
          </section>
          <section>
            <small>
              {t('修订稿', 'Revision')} · {Array.from(candidate.text.trim()).length}
            </small>
            <pre data-ui="revision-after">{candidate.text}</pre>
          </section>
        </div>
      )}
      {(!job || candidate) && !!issues.length && (
        <div className="rc-validation" data-result="fail" role="status">
          {issues.map((issue) => (
            <span key={issue}>{issue}</span>
          ))}
        </div>
      )}
      {!candidate && !job && (
        <>
          <textarea
            data-ui="revision-note"
            aria-label={t('修订意见', 'Feedback')}
            placeholder={t('补充意见（可选）', 'Feedback (optional)')}
            rows={3}
            value={note}
            maxLength={1200}
            onChange={(e) => setNote(e.target.value)}
          />
          {!trusted && (
            <label className="rc-flag">
              <input
                type="checkbox"
                data-ui="revision-include"
                checked={share}
                onChange={(e) => setShare(e.target.checked)}
              />
              {t('附上旧稿（可能含旧资料）', 'Include original (may contain earlier inputs)')}
            </label>
          )}
          <details open={expanded} onToggle={(e) => expand(e.currentTarget.open)}>
            <summary>{t('任务预览', 'Preview brief')}</summary>
            <pre data-ui="revision-preview">{prompt}</pre>
          </details>
          {workspace}
          <button
            className="rc-primary"
            data-ui="revision-compose"
            disabled={busy || (!!bridge && !space)}
            onClick={() => run(compose)}
          >
            {bridge ? t('在 DSH 修订', 'Revise in DSH') : t('复制修订任务', 'Copy revision brief')}
          </button>
        </>
      )}
      {!candidate && job && (
        <div className="rc-revision-buttons">
          {keepAction}
          {bridge && (
            <>
              <button data-ui="revision-open" onClick={() => run(() => bridge.open(job.session))}>
                {t('打开对话', 'Open chat')}
              </button>
              <button
                className="rc-primary"
                data-ui="revision-read"
                disabled={busy}
                onClick={() => run(read)}
              >
                {t('读取修订', 'Read revision')}
              </button>
            </>
          )}
        </div>
      )}
      {message && <small role="status">{message}</small>}
      {!candidate &&
        (bridge ? (
          <details className="rc-manual">
            <summary>{t('手动粘贴', 'Paste manually')}</summary>
            {manual}
          </details>
        ) : (
          manual
        ))}
      {candidate && (
        <div className="rc-revision-buttons">
          {keepAction}
          {job && bridge && (
            <button data-ui="revision-open" onClick={() => run(() => bridge.open(job.session))}>
              {t('打开对话', 'Open chat')}
            </button>
          )}
          <button
            className="rc-primary"
            data-ui="revision-adopt"
            disabled={busy || !!issues.length}
            onClick={() => run(apply)}
          >
            {t('采用修订', 'Use revision')}
          </button>
        </div>
      )}
    </aside>
  )
}
