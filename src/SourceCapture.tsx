import React, { useEffect, useRef, useState } from 'react'
import { FileText, Paperclip, X } from 'lucide-react'
import { appendClip, clipsFor, textFor, type Board } from './flow.ts'
import { extractClip, lineRange, readSource, sameClip, validName, type Clip } from './sourceCapture.ts'
import css from './sourceCapture.css'

type T = (zh: string, en: string) => string
type Props = {
  board: Board
  t: T
  save: (next: Board) => void | boolean
  focus: (id: string) => void
  close: () => void
  initial?: string
}

export function ClipList({ clips, t }: { clips?: Clip[]; t: T }) {
  if (!clips?.length) return null
  return (
    <div className="rc-clip-list">
      <style>{css}</style>
      {clips.map((clip) => {
        const { start, end, kind, name, sha256 } = clip
        return (
          <details key={[kind, sha256, start, end].join(':')} className="rc-origin">
            <summary data-ui="clip-source">
              <bdi>{name}</bdi> · L{start}
              {end !== start && '–' + end} · {sha256.slice(0, 8)}
            </summary>
            <blockquote>{clip.text}</blockquote>
            <small>
              {kind === 'file' ? t('文件', 'File') : t('粘贴消息', 'Pasted message')} · SHA-256 {sha256}
            </small>
          </details>
        )
      })}
    </div>
  )
}

export default function SourceCapture(props: Props) {
  return <Picker key={props.board.key} {...props} />
}

type Source = Awaited<ReturnType<typeof readSource>>
function Picker({ board, t, save, close, focus, initial }: Props) {
  const [target, select] = useState(initial ?? '')
  const file = useRef<HTMLInputElement>(null)
  const [input, setInput] = useState<string | File>('')
  const [label, rename] = useState('')
  const [source, setSource] = useState<Source>()
  const [error, report] = useState('')
  const [start, from] = useState('1')
  const [end, to] = useState('')
  const message = typeof input === 'string'
  const defaultLabel = t('粘贴消息', 'Pasted message')
  const invalid = t('仅支持 UTF-8 文本，最大 1 MiB', 'Use UTF-8 text up to 1 MiB')
  const choose = (value: File | string) => {
    setSource(undefined)
    report('')
    from('1')
    to('')
    setInput(value)
  }
  useEffect(() => {
    if (!input) return
    let active = true
    readSource(input, defaultLabel).then(
      (data) => {
        if (!active) return
        setSource(data)
        to(String(data.lines.length))
      },
      () => active && report(invalid),
    )
    return () => {
      active = false
    }
  }, [input, defaultLabel, invalid])

  const name = message ? label.trim() || defaultLabel : input.name
  const range = source && lineRange(source.lines, Number(start), Number(end))
  const node = board.plan.cards.find((card) => card.id === target)
  const draft = node && textFor(board, target)
  const remaining = 12000 - (draft ? draft.length + 2 : 0)
  const existing = node ? clipsFor(board, target) : []
  function validate() {
    if (error || !source) return error
    if (!range) return t('请选择有内容的连续行', 'Select a nonempty range')
    if (!validName(source.kind, name)) return t('请填写有效的来源名', 'Enter a valid source name')
    if (existing.some((clip) => sameClip(clip, { ...source, ...range })))
      return t('此节点已收录这段原文', 'Already captured on this card')
    if (existing.length >= 100) return t('此稿已有 100 条摘录', 'This draft already has 100 excerpts')
    if (range.text.length > remaining)
      return t('草稿最多 12000 字符，请缩小范围', 'Shorten the excerpt to fit the 12,000 character draft')
    return ''
  }
  const issue = validate()
  const edit =
    (update: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      update(e.target.value)
      if (source) report('')
    }
  function apply() {
    if (!source || !node || issue) return
    try {
      const clip = extractClip({ ...source, name }, Number(start), Number(end))
      const next = appendClip(board, target, clip)
      if (save(next) !== false) focus(target)
    } catch {
      report(t('请检查来源名和摘录范围', 'Check the source name and selection'))
    }
  }
  return (
    <section className="rc-form rc-clip-picker" aria-label={t('摘录资料', 'Capture source')}>
      <style>{css}</style>
      {message ? (
        <>
          <textarea
            data-ui="clip-message"
            rows={3}
            value={input}
            aria-label={t('消息', 'Message')}
            placeholder={t('粘贴消息，或选择文件', 'Paste a message or choose a file')}
            onChange={(e) => choose(e.target.value)}
          />
          {input ? (
            <input
              data-ui="clip-name"
              placeholder={t('来源名（可选）', 'Source name (optional)')}
              aria-label={t('来源名', 'Source name')}
              maxLength={255}
              value={label}
              onChange={edit(rename)}
            />
          ) : (
            <div className="rc-actions">
              <button onClick={() => file.current?.click()}>
                <Paperclip size={14} />
                {t('选择文件', 'Choose file')}
              </button>
              <input
                ref={file}
                data-ui="clip-file"
                type="file"
                hidden
                accept=".txt,.md,.csv,.tsv"
                onChange={(e) => e.target.files?.[0] && choose(e.target.files[0])}
              />
              <small>TXT · MD · CSV · TSV</small>
            </div>
          )}
        </>
      ) : (
        <div className="rc-clip-file">
          <FileText size={16} />
          <bdi>{name}</bdi>
          <button onClick={() => choose('')} aria-label={t('移除文件', 'Remove file')}>
            <X size={16} />
          </button>
        </div>
      )}
      {source && (
        <>
          <div className="rc-clip-range">
            <label>
              {t('起始行', 'From line')}
              <input
                data-ui="clip-start"
                type="number"
                min={1}
                max={source.lines.length}
                value={start}
                onChange={edit(from)}
              />
            </label>
            <label>
              {t('结束行', 'Through line')}
              <input
                data-ui="clip-end"
                type="number"
                min={1}
                max={source.lines.length}
                value={end}
                onChange={edit(to)}
              />
            </label>
            <small>{t('共 ' + source.lines.length + ' 行', source.lines.length + ' lines')}</small>
          </div>
          {source.lines.length > 1 && source.lines.length <= 200 && (
            <div
              className="rc-line-list"
              role="group"
              aria-label={t('点击行选择范围（按住 Shift 多选）', 'Click lines to select range (Shift for multi-line)')}
            >
              {source.lines.map((line, i) => {
                const n = i + 1
                const active = !!range && n >= range.start && n <= range.end
                return (
                  <button
                    type="button"
                    key={n}
                    data-ui="clip-line"
                    data-line-number={n}
                    aria-pressed={active}
                    onClick={(e) => {
                      const s = Number(start) || n
                      if (e.shiftKey) {
                        from(String(Math.min(s, n)))
                        to(String(Math.max(s, n)))
                      } else {
                        from(String(n))
                        to(String(n))
                      }
                      report('')
                    }}
                  >
                    <i>{n}</i>
                    <span>{line || ' '}</span>
                  </button>
                )
              })}
            </div>
          )}
          {range && (
            <pre data-ui="clip-preview" tabIndex={0}>
              {range.text
                .slice(0, 12000)
                .split('\n')
                .map((line, i) => (
                  <React.Fragment key={i}>
                    {i ? '\n' : ''}
                    <span data-line={range.start + i}>{line}</span>
                  </React.Fragment>
                ))}
              {range.text.length > 12000 && '…'}
            </pre>
          )}
        </>
      )}
      <select
        aria-label={t('存入节点', 'Destination card')}
        data-ui="clip-target"
        value={target}
        onChange={edit(select)}
      >
        <option value="">{t('选择节点', 'Select card')}</option>
        {board.plan.cards.map((card) => (
          <option key={card.id} value={card.id}>
            {card.title}
          </option>
        ))}
      </select>
      {issue && <small role="status">{issue}</small>}
      <div className="rc-actions">
        <button data-ui="clip-cancel" onClick={close}>
          {t('取消', 'Cancel')}
        </button>
        <button
          data-ui="clip-save"
          className="rc-primary"
          disabled={!node || !range || !!issue}
          onClick={apply}
        >
          {t('存入草稿', 'Add to draft')}
        </button>
      </div>
    </section>
  )
}
