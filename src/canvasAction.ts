import { assigned, chatOutdated, count, recordNeedsReview, statuses, type Board } from './flow.ts'
import { pendingRevision } from './revision.ts'
import type { LiveSessionState } from './sessionLink.ts'

export type NodeAction = {
  kind:
    | 'evidence'
    | 'upstream'
    | 'revision'
    | 'open-chat'
    | 'collect'
    | 'prepare'
    | 'review'
    | 'stale'
    | 'downstream'
    | 'downstream-evidence'
    | 'parallel'
    | 'export'
    | 'inspect'
  label: string
  tone?: 'accent' | 'warn'
  target?: string
  session?: string
  notes?: string[]
}

export function inputSummary(board: Board, id: string, zh: boolean) {
  const card = board.plan.cards.find((c) => c.id === id)
  if (!card) return { count: 0, text: '' }
  const briefId = board.plan.cards.find((c) => c.kind === 'brief')!.id
  const cap = board.capabilities?.[id]
  const upstream = card.depends.filter((k) => {
    if (!count(board, k)) return false
    if (!cap) return true
    return k === briefId ? cap.goal : cap.inputs.includes(k)
  })
  const notes = assigned(board, id).length
  const parts = upstream.map((k) => {
    const source = board.plan.cards.find((c) => c.id === k)!
    return `${source.title} v${count(board, k)}`
  })
  if (notes > 0) parts.push(zh ? `${notes} 条记录` : notes === 1 ? '1 note' : `${notes} notes`)
  return { count: upstream.length + notes, text: parts.join(' · ') }
}

export function nodeAction(
  board: Board,
  states: Record<string, 'ready' | 'blocked' | 'draft' | 'approved' | 'stale'>,
  id: string,
  hasBridge: boolean,
  zh: boolean,
  liveState?: LiveSessionState,
): NodeAction | undefined {
  const card = board.plan.cards.find((c) => c.id === id)
  if (!card) return undefined
  const status = states[id] ?? 'blocked'
  const notes = assigned(board, id)
  const paused = notes.filter((item) => recordNeedsReview(board, item, states))
  const waiting = card.depends.filter((k) => states[k] !== 'approved')

  if (paused.length > 0) {
    return {
      kind: 'evidence',
      label: zh ? '复核暂停依据' : 'Review evidence',
      tone: 'warn',
      notes: paused.map((item) => item.id),
    }
  }
  if (waiting.length > 0) {
    const first = board.plan.cards.find((c) => c.id === waiting[0])!
    return {
      kind: 'upstream',
      label: (zh ? '先处理 · ' : 'First · ') + first.title,
      target: first.id,
    }
  }
  const rev = pendingRevision(board, id)
  const hasCurrentChat = hasBridge && !!board.sessions[id] && !chatOutdated(board, id)
  const activeSession = rev?.session ?? (hasCurrentChat ? board.sessions[id] : undefined)
  if (hasBridge && activeSession && status !== 'approved') {
    if (liveState === 'waiting-user') {
      return {
        kind: 'open-chat',
        label: zh ? '前往对话确认' : 'Respond in chat',
        tone: 'warn',
        target: id,
        session: activeSession,
      }
    }
    if (liveState === 'running') {
      return {
        kind: 'open-chat',
        label: zh ? '查看运行中对话' : 'View running chat',
        target: id,
        session: activeSession,
      }
    }
    if (liveState === 'failed') {
      return {
        kind: 'open-chat',
        label: zh ? '查看异常对话' : 'Inspect failed chat',
        tone: 'warn',
        target: id,
        session: activeSession,
      }
    }
  }
  if (rev) {
    return {
      kind: 'revision',
      label: liveState === 'unread' ? (zh ? '查看新修订稿' : 'Review new revision') : zh ? '查看修订稿' : 'Review revision',
      tone: 'accent',
      target: id,
    }
  }
  if (status === 'draft') {
    return {
      kind: 'review',
      label: zh ? '审阅并确认草稿' : 'Review & approve',
      tone: 'accent',
      target: id,
    }
  }
  if (hasCurrentChat && status !== 'approved') {
    return {
      kind: 'collect',
      label: liveState === 'unread' ? (zh ? '收取新回复' : 'Collect new reply') : zh ? '从对话选取成果' : 'Select from chat',
      tone: 'accent',
      target: id,
    }
  }
  if (status === 'stale') {
    return {
      kind: 'stale',
      label: zh ? '按新输入复核' : 'Review changes',
      tone: 'warn',
      target: id,
    }
  }
  if (status === 'ready') {
    const { count: n } = inputSummary(board, id, zh)
    const suffix = n > 0 ? (zh ? ` · ${n} 项输入` : ` · ${n} ${n === 1 ? 'input' : 'inputs'}`) : ''
    return {
      kind: 'prepare',
      label: (zh ? '准备本轮任务' : 'Prepare brief') + suffix,
      tone: 'accent',
      target: id,
    }
  }

  // Approved card: guide directly to the next actionable downstream step when unambiguous.
  const direct = board.plan.cards.filter((c) => c.depends.includes(id))
  const eligible = direct.filter(
    (c) => c.depends.every((k) => states[k] === 'approved') && states[c.id] !== 'approved',
  )
  const evidenceDown = eligible.filter((c) =>
    assigned(board, c.id).some((item) => recordNeedsReview(board, item, states)),
  )
  const readyDown = eligible.filter(
    (c) => !assigned(board, c.id).some((item) => recordNeedsReview(board, item, states)),
  )
  if (evidenceDown.length === 1 && readyDown.length === 0) {
    const target = evidenceDown[0]
    return {
      kind: 'downstream-evidence',
      label: (zh ? '复核下游依据 · ' : 'Check ') + target.title,
      tone: 'warn',
      target: target.id,
      notes: assigned(board, target.id)
        .filter((item) => recordNeedsReview(board, item, states))
        .map((item) => item.id),
    }
  }
  if (readyDown.length === 1) {
    return {
      kind: 'downstream',
      label: (zh ? '进入下游 · ' : 'Next · ') + readyDown[0].title,
      tone: 'accent',
      target: readyDown[0].id,
    }
  }
  if (readyDown.length > 1) {
    return {
      kind: 'parallel',
      label: zh ? `选择并行分支 (${readyDown.length})` : `Choose branch (${readyDown.length})`,
      tone: 'accent',
    }
  }
  if (board.plan.cards.every((c) => states[c.id] === 'approved')) {
    return {
      kind: 'export',
      label: zh ? '导出 Markdown' : 'Export Markdown',
      tone: 'accent',
    }
  }
  return {
    kind: 'inspect',
    label: (zh ? '查看已确认 v' : 'View v') + count(board, id),
    target: id,
  }
}

export function afterApproval(board: Board, approvedId: string): string | undefined {
  const states = statuses(board)
  const eligible = board.plan.cards.filter(
    (c) =>
      c.depends.includes(approvedId) &&
      c.depends.every((k) => states[k] === 'approved') &&
      states[c.id] !== 'approved',
  )
  return eligible.length === 1 ? eligible[0].id : undefined
}
