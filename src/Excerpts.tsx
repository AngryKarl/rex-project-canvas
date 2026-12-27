import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Bridge } from './App.tsx'
import type { Origin } from './flow.ts'
import type { Reply } from './replies.ts'

type CollectProps = {
  bridge: Bridge
  session: string
  zh: boolean
  remaining: number
  used?: Origin[]
  highlight?: boolean
  autoOpen?: boolean
  onAutoOpened?: () => void
  onApply: (origin: Origin) => void
}

// Preserve fenced code while making adjacent list items individually selectable.
function splitPassages(text: string) {
  const parts: Origin['segments'] = []
  let lines: string[] = []
  let fence = ''
  function flush() {
    const value = lines.join('\n').trim()
    if (value) parts.push({ number: parts.length + 1, text: value })
    lines = []
  }
  for (const line of text.split(/\r?\n/)) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      lines.push(line)
      if (delimiter?.startsWith(fence) && line.trim() === delimiter) {
        fence = ''
        flush()
      }
    } else if (delimiter) {
      flush()
      fence = delimiter
      lines.push(line)
    } else if (!line.trim()) {
      flush()
    } else {
      if (/^ {0,3}(?:[-*+•]|\d{1,4}[.)、])\s+/.test(line)) flush()
      lines.push(line)
    }
  }
  flush()
  return parts
}

// Discard the entire picker, including in-flight reads, if a new conversation
// takes over this card. Reading is initiated only from an explicit user action.
export function Collect(props: CollectProps) {
  return <Picker key={props.session} {...props} />
}

function Picker({
  bridge,
  session,
  zh,
  remaining,
  used,
  highlight,
  autoOpen,
  onAutoOpened,
  onApply,
}: CollectProps) {
  const [phase, setPhase] = useState<'closed' | 'reading' | 'failed' | 'ready'>('closed')
  const [replies, setReplies] = useState<Reply[]>([])
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<number[]>([])
  const request = useRef(0)
  const trigger = useRef<HTMLButtonElement>(null)
  const group = useId()
  const active = phase !== 'closed'
  const reply = replies[index]
  const paragraphs = useMemo(() => splitPassages(reply?.text ?? ''), [reply])
  const alreadyUsed = useMemo(() => {
    const set = new Set<number>()
    if (!reply || !used?.length) return set
    for (const item of used) {
      if (item.session === session && item.message === reply.id) {
        for (const seg of item.segments) set.add(seg.number)
      }
    }
    return set
  }, [used, session, reply])
  const selectable = useMemo(
    () => paragraphs.filter((part) => !alreadyUsed.has(part.number)),
    [paragraphs, alreadyUsed],
  )
  const segments = paragraphs.filter((part) => chosen.includes(part.number) && !alreadyUsed.has(part.number))
  const size = segments.map((part) => part.text).join('\n\n').length
  const exceeds = size > remaining
  const maxSelectable = Math.min(selectable.length, 100)
  const allSelected = maxSelectable > 0 && segments.length === maxSelectable

  function switchReply(next: number) {
    setIndex(next)
    setChosen([])
  }

  async function read() {
    const ticket = ++request.current
    switchReply(0)
    setReplies([])
    setPhase('reading')
    try {
      const rows = await bridge.replies(session)
      if (request.current !== ticket) return
      setReplies(rows)
      setPhase('ready')
    } catch {
      if (request.current === ticket) setPhase('failed')
    }
  }

  useEffect(() => {
    if (!autoOpen) return
    onAutoOpened?.()
    if (phase === 'closed') void read()
  }, [autoOpen])

  function close() {
    request.current++
    switchReply(0)
    setReplies([])
    setPhase('closed')
    trigger.current?.focus({ preventScroll: true })
  }

  function apply() {
    if (!reply || !segments.length || exceeds) return
    onApply({ session, message: reply.id, segments })
    close()
  }

  function escape(event: React.KeyboardEvent) {
    if (active && event.key === 'Escape') {
      event.stopPropagation()
      close()
    }
  }

  return (
    <>
      <button
        type="button"
        ref={trigger}
        className={highlight ? 'rc-accent-btn' : undefined}
        data-ui="collect"
        aria-expanded={active}
        aria-controls={active ? group : undefined}
        onClick={active ? close : read}
        onKeyDown={escape}
      >
        {zh ? '从对话选取' : 'Select from chat'}
      </button>
      {active && (
        <fieldset className="rc-collect" id={group} onKeyDown={escape}>
          <legend>{zh ? '选择回答段落' : 'Choose passages'}</legend>
          {phase === 'reading' && (
            <small role="status">{zh ? '正在读取当前对话…' : 'Reading this chat…'}</small>
          )}
          {phase === 'failed' && (
            <small role="alert">
              {zh ? '未能读取回答，可重试或手动粘贴。' : 'Cannot read replies. Retry or paste text manually.'}
            </small>
          )}
          {phase === 'ready' && !reply && (
            <small role="status">
              {zh ? '当前对话暂无已完成的文字回答。' : 'No completed text replies in this chat.'}
            </small>
          )}
          {reply && (
            <>
              {replies.length > 1 && (
                <select
                  aria-label={zh ? '选择回答' : 'Choose reply'}
                  data-ui="reply"
                  value={index}
                  onChange={(e) => switchReply(Number(e.target.value))}
                >
                  {replies.map((r, i) => (
                    <option key={r.id} value={i}>
                      {i === 0 ? (zh ? '最新回答' : 'Latest') : zh ? '往前 ' + i + ' 条' : i + ' earlier'} ·{' '}
                      {r.text.slice(0, 40)}
                    </option>
                  ))}
                </select>
              )}
              <div className="rc-segments" key={reply.id}>
                {paragraphs.map((part) => {
                  const picked = alreadyUsed.has(part.number)
                  return (
                    <label key={part.number} data-picked={picked || undefined}>
                      <input
                        type="checkbox"
                        data-ui="excerpt"
                        checked={chosen.includes(part.number)}
                        disabled={picked || (chosen.length >= 100 && !chosen.includes(part.number))}
                        onChange={(e) =>
                          setChosen(
                            e.target.checked
                              ? [...chosen, part.number]
                              : chosen.filter((i) => i !== part.number),
                          )
                        }
                      />
                      <span>
                        {part.text}
                        {picked && <em className="rc-picked-tag">{zh ? '已选' : 'Added'}</em>}
                      </span>
                    </label>
                  )
                })}
              </div>
              <div className="rc-collect-meta">
                <small role="status" className={exceeds ? 'rc-warn' : undefined}>
                  {exceeds
                    ? zh
                      ? '超出字数上限，请减少选择。'
                      : 'Too long. Select less text.'
                    : chosen.length >= 100
                      ? zh
                        ? '每次最多选择 100 段。'
                        : 'Select up to 100 passages.'
                      : selectable.length === 0
                        ? zh
                          ? '本条回答的段落已全部追加到草稿'
                          : 'All passages from this reply are already in the draft'
                        : zh
                          ? '已选 ' + segments.length + ' 段 · 仅追加到草稿'
                          : segments.length + ' selected · Appends to draft only'}
                </small>
                {selectable.length >= 2 && (
                  <button
                    type="button"
                    className="rc-select-all"
                    data-ui="select-all"
                    onClick={() =>
                      setChosen(allSelected ? [] : selectable.slice(0, 100).map((part) => part.number))
                    }
                  >
                    {allSelected ? (zh ? '清空' : 'Clear') : zh ? '全选' : 'Select all'}
                  </button>
                )}
              </div>
            </>
          )}
          <div className="rc-actions">
            <button type="button" onClick={close}>
              {zh ? '取消' : 'Cancel'}
            </button>
            {reply ? (
              <button
                type="button"
                className="rc-primary"
                data-ui="apply-answer"
                disabled={!segments.length || exceeds}
                onClick={apply}
              >
                {zh ? '追加到草稿' : 'Append to draft'}
              </button>
            ) : (
              phase !== 'reading' && (
                <button type="button" onClick={read}>
                  {zh ? '重试' : 'Retry'}
                </button>
              )
            )}
          </div>
        </fieldset>
      )}
    </>
  )
}

export function Source({ bridge, zh, origin }: { bridge?: Bridge; zh: boolean; origin: Origin }) {
  const [failed, setFailed] = useState(false)
  async function open() {
    setFailed(false)
    try {
      await bridge?.open(origin.session)
    } catch {
      setFailed(true)
    }
  }
  return (
    <details className="rc-origin">
      <summary data-ui="origin">
        {origin.whole
          ? zh
            ? '修订原文'
            : 'Revision source'
          : (zh ? '对话摘录' : 'Chat excerpt') + ' · ' + origin.segments.length}
      </summary>
      {origin.segments.map((part) => (
        <blockquote key={part.number}>
          {!origin.whole && (
            <small>{zh ? '原回答第 ' + part.number + ' 段' : 'Original paragraph ' + part.number}</small>
          )}
          <p>{part.text}</p>
        </blockquote>
      ))}
      {bridge && (
        <button type="button" data-ui="origin-chat" onClick={open}>
          {zh ? '打开原对话' : 'Open original chat'}
        </button>
      )}
      {failed && <small role="alert">{zh ? '原对话不可用。' : 'Original chat unavailable.'}</small>}
    </details>
  )
}
