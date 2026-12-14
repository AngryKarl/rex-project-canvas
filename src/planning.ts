import { revisionSessions, type Board } from './flow.ts'

export type Planning = { goal: string; session: string }

// A pending plan has no project yet. Never resolve it through a card or review binding.
export function readPlanning(raw: unknown, boards: Board[]): Planning | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== 2) return
  const { goal, session } = raw as Planning
  if (
    typeof goal !== 'string' ||
    !goal.trim() ||
    goal.length > 2000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(goal) ||
    typeof session !== 'string' ||
    session !== session.trim() ||
    !session ||
    session.length >= 256
  )
    return
  for (const b of boards) {
    if (
      revisionSessions(b).includes(session) ||
      b.lead?.session === session ||
      b.leadChat?.session === session ||
      Object.values(b.sessions).includes(session)
    )
      return
    if (Object.values(b.origins).some((rows) => rows.some((r) => r.session === session))) return
    if (Object.values(b.log).some((rows) => rows.some((r) => r.origins?.some((o) => o.session === session))))
      return
  }
  return { goal: goal.trim(), session }
}
