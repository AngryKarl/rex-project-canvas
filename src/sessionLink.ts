import { loadBoards, type Board } from './flow.ts'
import { readPlanning, type Planning } from './planning.ts'

export type LiveSessionState = 'running' | 'waiting-user' | 'unread' | 'failed'

export type RawSessionStatus = {
  readonly running?: boolean
  readonly pendingInteraction?: unknown
  readonly completionUnread?: boolean
  readonly completionFailed?: boolean
}

export function classifySessionStatus(status?: RawSessionStatus): LiveSessionState | undefined {
  if (!status) return undefined
  if (status.pendingInteraction !== undefined && status.pendingInteraction !== null) return 'waiting-user'
  if (status.running === true) return 'running'
  if (status.completionFailed === true) return 'failed'
  if (status.completionUnread === true) return 'unread'
  return undefined
}

export type LinkedSessionInfo = {
  projectKey: string
  projectTitle: string
  role: 'card' | 'revision' | 'lead-chat' | 'lead-review' | 'planning'
  cardId?: string
  cardTitle?: string
  deliverable?: string
  check?: string
  zh: boolean
}

export function findLinkedSession(
  boards: readonly Board[],
  planning: Planning | undefined,
  zh: boolean,
  sessionId: string,
): LinkedSessionInfo | undefined {
  if (!sessionId) return undefined
  if (planning?.session === sessionId) {
    return {
      projectKey: boards[0]?.key ?? '',
      projectTitle: planning.goal,
      role: 'planning',
      zh,
    }
  }
  for (const board of boards) {
    for (const card of board.plan.cards) {
      if (board.sessions[card.id] === sessionId) {
        return {
          projectKey: board.key,
          projectTitle: board.plan.title,
          role: 'card',
          cardId: card.id,
          cardTitle: card.title,
          deliverable: card.deliverable,
          check: card.check,
          zh,
        }
      }
      if (board.revisions?.[card.id]?.session === sessionId) {
        return {
          projectKey: board.key,
          projectTitle: board.plan.title,
          role: 'revision',
          cardId: card.id,
          cardTitle: card.title,
          deliverable: card.deliverable,
          check: card.check,
          zh,
        }
      }
    }
    if (board.leadChat?.session === sessionId) {
      return {
        projectKey: board.key,
        projectTitle: board.plan.title,
        role: 'lead-chat',
        zh,
      }
    }
    if (board.lead?.session === sessionId) {
      return {
        projectKey: board.key,
        projectTitle: board.plan.title,
        role: 'lead-review',
        zh,
      }
    }
  }
  return undefined
}

const STORAGE_KEY = 'rex-project-canvas-v2'
const LEGACY_KEY = 'rex-project-canvas-v1'

export function readLinkedSessionFromStorage(sessionId: string): LinkedSessionInfo | undefined {
  if (!sessionId || typeof localStorage === 'undefined') return undefined
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_KEY)
    if (!raw) return undefined
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed?.boards) || !parsed.boards.length) return undefined
    const boards = loadBoards(parsed.boards)
    const planning = readPlanning(parsed.planning, boards)
    return findLinkedSession(boards, planning, !!parsed.zh, sessionId)
  } catch {
    return undefined
  }
}
