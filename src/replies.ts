import { assertPreset, type AgentMode, type SessionProjection } from './preset.ts'
export type Reply = { id: string; text: string }

type Session = {
  sessionId: string
  session: SessionProjection & {
    sessionId: string
    rename?: (title: string) => Promise<unknown>
    getSnapshot(): { sessionId: string; openState: string; removed: boolean }
  }
}
type Turn = {
  status: string
  end?: { type: string; data: { reason: { kind: string } } }
  steps: readonly { status: string; step: number }[]
}
type Chat = {
  order: readonly string[]
  nodes: { get(key: string): unknown }
  timeline: { turns: ReadonlyMap<number, Turn> }
}
export type ReplySource = {
  sessions: {
    using<T>(
      id: string,
      options: { source: 'controllerOperation'; facets?: { conversation?: boolean } },
      read: (ref: { ready: Promise<Session> }) => Promise<T>,
    ): Promise<T>
  }
  uiConversation: {
    binding(session: Session): {
      activate(target: 'chat'): void
      target(name: 'chat'): { getSnapshot(): Chat | undefined }
    }
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

// Only the last successful assistant step qualifies. Earlier steps can contain
// provisional model commentary even after their individual message settles.
function answer(row: unknown, chat: Chat, requiredTurn?: number): Reply | undefined {
  if (!object(row) || row.target !== 'chat' || row.visibility !== 'visible' || row.kind !== 'assistant-step')
    return
  if (!object(row.data) || row.data.status !== 'settled') return
  const message = row.data.finalNode
  if (!object(message) || message.kind !== 'assistant' || message.interrupted) return
  const { messageId, turn, step, blocks } = message
  if (
    typeof messageId !== 'string' ||
    !messageId.trim() ||
    typeof turn !== 'number' ||
    (requiredTurn !== undefined && turn !== requiredTurn) ||
    !Array.isArray(blocks)
  )
    return
  const round = chat.timeline.turns.get(turn)
  const last = round?.steps.at(-1)
  if (
    round?.status !== 'closed' ||
    round.end?.type !== 'turn/end' ||
    round.end.data.reason.kind !== 'completed' ||
    last?.status !== 'closed' ||
    last.step !== step
  )
    return

  const visible: string[] = []
  for (const block of blocks) {
    if (!object(block) || block.kind === 'tool-call') return
    if (block.kind === 'text' && typeof block.text === 'string' && block.text.trim()) visible.push(block.text)
  }
  if (visible.length) return { id: messageId, text: visible.join('\n\n') }
}

// Called only by the explicit import action. The native Chat view controls
// visibility. Do not page through earlier history or retain the view itself.
export async function readReplies(
  host: ReplySource,
  id: string,
  latestOnly = false,
  mode?: AgentMode | boolean,
): Promise<Reply[]> {
  if (!id.trim()) throw Error('Missing session')
  return host.sessions.using(
    id,
    { source: 'controllerOperation', facets: { conversation: true } },
    async (ref) => {
    const binding = await ref.ready
    if (binding.sessionId !== id || binding.session.sessionId !== id) throw Error('Session changed')
    if (mode !== undefined) assertPreset(binding.session, mode)
    const state = binding.session.getSnapshot()
    if (state.sessionId !== id || state.openState !== 'open' || state.removed)
      throw Error('Session unavailable')
    const view = host.uiConversation.binding(binding)
    view.activate('chat')
    const chat = view.target('chat').getSnapshot()
    if (!chat) throw Error('Chat unavailable')
    // A review consumes the last turn only. An interrupted or empty turn must
    // never silently revive a previous recommendation. The excerpt picker can browse history.
    let turn: number | undefined
    if (latestOnly) {
      for (const key of chat.timeline.turns.keys()) if (turn === undefined || key > turn) turn = key
      if (turn === undefined) return []
    }
    const results: Reply[] = []
    for (let i = chat.order.length - 1; i >= 0 && results.length < (latestOnly ? 1 : 20); i--) {
      const item = answer(chat.nodes.get(chat.order[i]), chat, turn)
      if (item && !results.some((r) => r.id === item.id)) results.push(item)
    }
    return results
  })
}
