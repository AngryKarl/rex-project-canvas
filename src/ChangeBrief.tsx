import React, { useRef, useState } from 'react'
import { Copy, MessageSquare, X } from 'lucide-react'
import type { Board } from './flow.ts'
import { changeBrief } from './changeBrief.ts'
import css from './changeBrief.css'

type Props = {
  p: Board
  zh: boolean
  source?: string
  target?: string
  spaces: { id: string; title: string }[]
  space: string
  choose: (id: string) => void
  busy: boolean
  close: () => void
  send?: (text: string, workspace?: string) => Promise<'draft' | 'preserved' | 'unavailable' | 'changed'>
  storageCurrent: () => boolean
}

export default function ChangeBrief({
  p,
  zh,
  source,
  target,
  spaces,
  space,
  choose,
  busy,
  close,
  send,
  storageCurrent,
}: Props) {
  const t = (cn: string, en: string) => (zh ? cn : en)
  const [opened] = useState({ p, source, target, zh })
  const [selected, select] = useState<string[]>([])
  const [separate, setSeparate] = useState(false)
  const [message, notify] = useState('')
  const [expired, expire] = useState(false)
  const [pending, wait] = useState(false)
  const preview = useRef<HTMLPreElement>(null)
  const stale =
    expired || p !== opened.p || source !== opened.source || target !== opened.target || zh !== opened.zh
  const brief = stale ? undefined : changeBrief(p, zh, source, target, selected)
  const create = !p.leadChat || brief?.fresh || separate
  const locked = pending || busy
  const missing = create && !spaces.some((w) => w.id === space && !!space)
  const current = () => {
    if (!storageCurrent()) {
      expire(true)
      return false
    }
    return true
  }

  async function prepare() {
    if (!brief || locked || !send || missing || !current()) return
    wait(true)
    notify('')
    try {
      const result = await send(brief.text, create ? space : undefined)
      if (result === 'changed') expire(true)
      if (result === 'preserved')
        notify(t('原草稿已保留。复制后可手动粘贴。', 'Original draft kept. Copy and paste manually.'))
      if (result === 'unavailable')
        notify(t('无法填入。请复制或换用新对话。', 'Could not fill the draft. Copy or start a new chat.'))
    } catch {
      notify(t('无法填入，请复制内容。', 'Could not fill the draft. Copy the text instead.'))
    } finally {
      wait(false)
    }
  }

  async function copy() {
    if (!brief || locked || !current()) return
    wait(true)
    try {
      await navigator.clipboard.writeText(brief.text)
      notify(t('已复制，尚未发送。', 'Copied. Not sent.'))
    } catch {
      if (preview.current) window.getSelection()?.selectAllChildren(preview.current)
      notify(t('请手动复制预览内容。', 'Copy the preview manually.'))
    } finally {
      wait(false)
    }
  }

  return (
    <div className="rc-change" data-ui="change-brief">
      <style>{css}</style>
      <div className="rc-title">
        <h2>{t('带给总 Agent', 'Brief the lead Agent')}</h2>
        <button data-ui="change-close" autoFocus onClick={close} aria-label={t('关闭', 'Close')}>
          <X size={17} />
        </button>
      </div>
      {!brief ? (
        <small role="status">{t('项目已变化，请重新预览。', 'Project changed. Open a new preview.')}</small>
      ) : (
        <>
          <pre data-ui="change-preview" ref={preview} tabIndex={0}>
            {brief.text}
          </pre>
          {brief.evidence.map(({ key, label }) => (
            <label key={key}>
              <input
                type="checkbox"
                data-ui="change-evidence"
                disabled={locked}
                checked={selected.includes(key)}
                onChange={(e) => {
                  notify('')
                  select(e.target.checked ? [...selected, key] : selected.filter((k) => key !== k))
                }}
              />
              {t('附上摘录', 'Include excerpt')} · {label}
            </label>
          ))}
          {send && p.leadChat && (
            <label>
              <input
                type="checkbox"
                data-ui="change-new"
                checked={create}
                disabled={brief.fresh || locked}
                onChange={(e) => {
                  setSeparate(e.target.checked)
                  notify('')
                }}
              />
              {brief.fresh
                ? t('接收范围变化，使用新对话', 'Access changed. Use a new chat.')
                : t('改用新对话', 'Start a new chat')}
            </label>
          )}
          {send &&
            create &&
            (spaces.length ? (
              <label className="rc-space">
                {t('DSH 工作区', 'DSH workspace')}
                <select
                  data-ui="change-space"
                  value={space}
                  disabled={locked}
                  onChange={(e) => {
                    choose(e.target.value)
                    notify('')
                  }}
                >
                  {!space && <option value="">{t('选择工作区', 'Choose workspace')}</option>}
                  {spaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <small>{t('请先选择 DSH 工作区。', 'Choose a DSH workspace first.')}</small>
            ))}
          <div className="rc-change-actions">
            <small role="status">{message || (send && t('由你确认发送', 'You decide when to send'))}</small>
            <button
              data-ui="change-copy"
              className={send ? '' : 'rc-primary'}
              onClick={copy}
              disabled={locked}
            >
              <Copy size={14} />
              {t('复制', 'Copy')}
            </button>
            {send && (
              <button
                data-ui="change-prepare"
                className="rc-primary"
                onClick={prepare}
                disabled={locked || missing}
              >
                <MessageSquare size={14} />
                {create ? t('填入新对话', 'Fill new chat') : t('填入草稿', 'Fill draft')}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
